#!/usr/bin/env node
// =============================================================================
// Émulateur du sous-ensemble de l'API Supabase Storage utilisé par
// @supabase/storage-js (pile locale sans Docker). Sans dépendance.
//
// Comme le vrai serveur (supabase/storage) :
//   * le JWT (Authorization: Bearer) est vérifié avec le secret partagé ;
//   * chaque lecture/écriture de storage.objects est exécutée EN TANT QUE
//     l'appelant (`set_config('role', <role du JWT>)` + `request.jwt.claims`),
//     donc les politiques RLS des migrations s'appliquent réellement ;
//   * file_size_limit et allowed_mime_types du bucket sont appliqués sur le type
//     MIME DÉCLARÉ (le vrai serveur ne lit pas le contenu du fichier) ;
//   * erreurs au format « historique » : HTTP 400 (500 pour les erreurs internes)
//     et corps { statusCode: "<code sémantique>", error, message }.
// Les fichiers sont stockés sur disque : <STORAGE_DIR>/<bucket>/<chemin>.
//
// Routes (sans le préfixe /storage/v1 retiré par la passerelle) :
//   POST|PUT /object/{bucket}/{path}           envoi (x-upsert, content-type, multipart)
//   POST     /object/sign/{bucket}/{path}      createSignedUrl
//   POST     /object/sign/{bucket}             createSignedUrls
//   GET|HEAD /object/sign/{bucket}/{path}?token=
//   GET|HEAD /object/public/{bucket}/{path}    buckets publics uniquement
//   GET|HEAD /object/authenticated/{bucket}/{path}, GET|HEAD /object/{bucket}/{path}
//   GET      /object/info/{bucket}/{path}
//   DELETE   /object/{bucket}  { prefixes: [...] } ; DELETE /object/{bucket}/{path}
//   POST     /object/list/{bucket}
//   POST     /object/upload/sign/{bucket}/{path} ; PUT /object/upload/sign/{bucket}/{path}?token=
//   GET      /bucket, /bucket/{id}
// Non émulé (501) : move/copy, transformations d'images (/render), gestion des
// buckets (ils sont créés par les migrations), TUS/S3.
// =============================================================================
import http from 'node:http';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, writeFile, rm, stat, open } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import path from 'node:path';
import { Pool, PgError } from './pg-wire.mjs';
import { signJwt, verifyJwt } from './jwt.mjs';

const PORT = Number(process.env.STORAGE_PORT || 54326);
const HOST = process.env.STORAGE_HOST || '127.0.0.1';
const JWT_SECRET = process.env.JWT_SECRET;
const STORAGE_DIR = process.env.STORAGE_DIR;
const GLOBAL_FILE_SIZE_LIMIT = Number(process.env.STORAGE_FILE_SIZE_LIMIT || 50 * 1024 * 1024);
const SIGNED_UPLOAD_EXPIRY = 2 * 60 * 60; // 2 h, comme le vrai serveur

if (!JWT_SECRET || !STORAGE_DIR) {
  console.error('JWT_SECRET et STORAGE_DIR sont obligatoires');
  process.exit(1);
}

const pool = new Pool(
  {
    host: process.env.PG_HOST || '127.0.0.1',
    port: Number(process.env.PG_PORT || 54322),
    user: process.env.PG_USER || 'supabase_storage_admin',
    database: process.env.PG_DATABASE || 'postgres',
    applicationName: 'storage-emulator',
  },
  Number(process.env.PG_POOL_SIZE || 8),
);

// -----------------------------------------------------------------------------
// Erreurs au format storage-api
// -----------------------------------------------------------------------------
class StorageError extends Error {
  constructor(statusCode, error, message, httpStatus) {
    super(message);
    this.statusCode = String(statusCode);
    this.error = error;
    this.httpStatus = httpStatus ?? (String(statusCode) === '500' ? 500 : 400);
  }
}
const E = {
  accessDenied: (msg) => new StorageError(403, 'Unauthorized', msg),
  rls: () => new StorageError(403, 'Unauthorized', 'new row violates row-level security policy'),
  notFound: () => new StorageError(404, 'not_found', 'Object not found'),
  bucketNotFound: () => new StorageError(404, 'Bucket not found', 'Bucket not found'),
  duplicate: () => new StorageError(409, 'Duplicate', 'The resource already exists'),
  tooLarge: () => new StorageError(413, 'Payload too large', 'The object exceeded the maximum allowed size'),
  mime: (m) => new StorageError(415, 'invalid_mime_type', `mime type ${m} is not supported`),
  invalidKey: (k) => new StorageError(400, 'InvalidKey', `Invalid key: ${k}`),
  invalid: (msg) => new StorageError(400, 'InvalidRequest', msg),
  signature: (msg) => new StorageError(400, 'InvalidSignature', msg),
  jwt: (msg) => new StorageError(400, 'InvalidJWT', msg),
  notImplemented: (what) =>
    new StorageError(501, 'NotImplemented', `${what} n'est pas émulé par la pile locale (voir docs/TESTING.md)`, 501),
};

function mapPgError(err) {
  if (err instanceof PgError) {
    if (err.code === '42501') return E.rls();
    if (err.code === '23505') return E.duplicate();
    if (err.code === '23503') return E.bucketNotFound();
    console.error(`[storage] erreur SQL ${err.code} : ${err.message}`);
    return new StorageError(500, 'DatabaseError', err.message);
  }
  return err;
}

// -----------------------------------------------------------------------------
// Utilitaires HTTP
// -----------------------------------------------------------------------------
function sendJson(res, status, body) {
  const data = Buffer.from(JSON.stringify(body));
  const write = () => {
    if (res.headersSent || res.destroyed) return;
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': data.length });
    res.end(data);
  };
  // Réponse anticipée (ex. 413 sur Content-Length, refus avant lecture) : on lit
  // d'abord le reste du corps, sinon le client (encore en train d'envoyer) peut
  // recevoir une erreur de socket au lieu de la réponse, ou réutiliser une
  // connexion à moitié lue.
  const req = res.req;
  if (req && !req.complete && !req.readableEnded && !req.destroyed) {
    req.once('end', write);
    req.once('error', () => res.destroy());
    req.resume();
    return;
  }
  write();
}

function sendError(res, err) {
  const e = err instanceof StorageError ? err : mapPgError(err);
  if (!(e instanceof StorageError)) {
    console.error('[storage] erreur interne', err);
    return sendJson(res, 500, { statusCode: '500', error: 'internal', message: 'Internal Server Error' });
  }
  return sendJson(res, e.httpStatus, { statusCode: e.statusCode, error: e.error, message: e.message });
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let tooLarge = false;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        tooLarge = true;
        return;
      }
      if (!tooLarge) chunks.push(chunk);
    });
    req.on('end', () => (tooLarge ? reject(E.tooLarge()) : resolve(Buffer.concat(chunks))));
    req.on('error', reject);
  });
}

async function readJson(req) {
  const body = await readBody(req, 1024 * 1024);
  if (body.length === 0) return {};
  try {
    return JSON.parse(body.toString('utf8'));
  } catch {
    throw E.invalid('Body is not valid JSON');
  }
}

/** Analyse un corps multipart/form-data (premier fichier + champs texte). */
function parseMultipart(body, contentType) {
  const m = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType);
  if (!m) throw E.invalid('Missing multipart boundary');
  const boundary = Buffer.from(`--${m[1] || m[2]}`);
  const fields = {};
  let file = null;
  let pos = body.indexOf(boundary);
  while (pos !== -1) {
    const start = pos + boundary.length;
    if (body.subarray(start, start + 2).toString() === '--') break;
    const headerEnd = body.indexOf('\r\n\r\n', start);
    if (headerEnd === -1) break;
    const headerText = body.subarray(start + 2, headerEnd).toString('utf8');
    const next = body.indexOf(boundary, headerEnd + 4);
    if (next === -1) break;
    const content = body.subarray(headerEnd + 4, next - 2); // retire le \r\n final
    const headers = {};
    for (const line of headerText.split('\r\n')) {
      const i = line.indexOf(':');
      if (i > 0) headers[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim();
    }
    const disposition = headers['content-disposition'] || '';
    const name = /name="([^"]*)"/i.exec(disposition)?.[1] ?? '';
    const filename = /filename="([^"]*)"/i.exec(disposition)?.[1];
    if (filename !== undefined || headers['content-type']) {
      if (!file) file = { content, contentType: headers['content-type'] || 'application/octet-stream', name, filename };
    } else {
      fields[name] = content.toString('utf8');
    }
    pos = next;
  }
  if (!file) throw E.invalid('No file found in multipart body');
  return { file, fields };
}

// Clés autorisées par le vrai serveur (src/storage/limits.ts : isValidKey).
function validateKey(key) {
  if (!key || key.length > 1024 || /(^|\/)\.\.?(\/|$)/.test(key) || !/^(\w|\/|!|-|\.|\*|'|\(|\)| |&|\$|@|=|;|:|\+|,|\?)*$/.test(key)) {
    throw E.invalidKey(key);
  }
}

function validateMime(declared, allowed) {
  if (!allowed || allowed.length === 0) return;
  const mime = String(declared || '').split(';')[0].trim().toLowerCase();
  const [type, sub] = mime.split('/');
  if (!type || !sub) throw E.mime(declared);
  for (const a of allowed) {
    const [at, as] = String(a).toLowerCase().split('/');
    if (at === type && (as === '*' || as === sub)) return;
  }
  throw E.mime(mime);
}

function filePath(bucket, name) {
  const root = path.resolve(STORAGE_DIR, bucket);
  const full = path.resolve(root, name);
  if (!full.startsWith(root + path.sep)) throw E.invalidKey(name);
  return full;
}

// -----------------------------------------------------------------------------
// Authentification et exécution SQL « en tant que » l'appelant
// -----------------------------------------------------------------------------
function authenticate(req) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  try {
    const claims = verifyJwt(token, JWT_SECRET);
    const role = typeof claims.role === 'string' && /^[a-z_]+$/.test(claims.role) ? claims.role : 'anon';
    return { claims, role, sub: claims.sub ?? null, token };
  } catch (err) {
    throw E.accessDenied(err.message);
  }
}

const SUPERUSER = { claims: { role: 'service_role' }, role: 'service_role', sub: null };

async function asUser(auth, req, operation, fn) {
  try {
    return await pool.transaction(async (db) => {
      await db.query(
        `select set_config('role', $1, true),
                set_config('request.jwt.claim.role', $1, true),
                set_config('request.jwt.claims', $2, true),
                set_config('request.jwt.claim.sub', $3, true),
                set_config('request.jwt', $4, true),
                set_config('request.method', $5, true),
                set_config('request.path', $6, true),
                set_config('storage.operation', $7, true)`,
        [auth.role, JSON.stringify(auth.claims), auth.sub ?? '', auth.token ?? '', req.method, req.url.split('?')[0], operation],
      );
      return fn(db);
    });
  } catch (err) {
    throw mapPgError(err);
  }
}

async function findBucket(bucketId, req) {
  const { rows } = await asUser(SUPERUSER, req, 'storage.bucket.find', (db) =>
    db.query('select id, public, file_size_limit, allowed_mime_types from storage.buckets where id = $1', [bucketId]),
  );
  if (rows.length === 0) throw E.bucketNotFound();
  const allowed = rows[0].allowed_mime_types;
  return {
    ...rows[0],
    allowed_mime_types: typeof allowed === 'string' ? parsePgTextArray(allowed) : allowed,
  };
}

function parsePgTextArray(text) {
  if (!text || text === '{}') return [];
  return text
    .slice(1, -1)
    .match(/("([^"\\]|\\.)*"|[^,]+)/g)
    .map((v) => (v.startsWith('"') ? v.slice(1, -1).replace(/\\(.)/g, '$1') : v));
}

// -----------------------------------------------------------------------------
// Opérations
// -----------------------------------------------------------------------------
async function upload(req, res, bucketId, name, { upsert, auth, ownerOverride }) {
  validateKey(name);
  const bucket = await findBucket(bucketId, req);
  const limit = Math.min(GLOBAL_FILE_SIZE_LIMIT, bucket.file_size_limit ? Number(bucket.file_size_limit) : Infinity);
  const declaredLength = Number(req.headers['content-length']);
  const contentType = req.headers['content-type'] || 'application/octet-stream';
  const isMultipart = /^multipart\/form-data/i.test(contentType);
  if (!isMultipart && Number.isFinite(declaredLength) && declaredLength > limit) throw E.tooLarge();

  const raw = await readBody(req, isMultipart ? limit + 64 * 1024 : limit);
  let content = raw;
  let mimetype = contentType;
  let cacheControl = req.headers['cache-control'] || 'no-cache';
  let userMetadata = null;
  if (isMultipart) {
    const { file, fields } = parseMultipart(raw, contentType);
    content = file.content;
    mimetype = file.contentType;
    if (fields.cacheControl) cacheControl = `max-age=${fields.cacheControl}`;
    if (fields.metadata) {
      try {
        userMetadata = JSON.parse(fields.metadata);
      } catch {
        throw E.invalid('Invalid metadata');
      }
    }
  } else if (req.headers['x-metadata']) {
    try {
      userMetadata = JSON.parse(Buffer.from(String(req.headers['x-metadata']), 'base64').toString('utf8'));
    } catch {
      throw E.invalid('Invalid metadata');
    }
  }
  if (content.length > limit) throw E.tooLarge();
  validateMime(mimetype, bucket.allowed_mime_types);

  const id = randomUUID();
  const version = randomUUID();
  const now = new Date();
  const metadata = {
    eTag: `"${createHash('md5').update(content).digest('hex')}"`,
    size: content.length,
    mimetype: String(mimetype).split(';')[0].trim(),
    cacheControl,
    lastModified: now.toUTCString(),
    contentLength: content.length,
    httpStatusCode: 200,
  };
  const owner = ownerOverride !== undefined ? ownerOverride : auth.sub;
  const target = filePath(bucketId, name);

  const objectId = await asUser(auth, req, upsert ? 'storage.object.upload_upsert' : 'storage.object.upload', async (db) => {
    let rowId = id;
    if (upsert) {
      // Comme le vrai serveur : en cas de conflit, il faut aussi les droits SELECT/UPDATE.
      const { rows } = await db.query(
        `insert into storage.objects (id, bucket_id, name, owner, owner_id, metadata, user_metadata, version)
         values ($1, $2, $3, $4::uuid, $5, $6::jsonb, $7::jsonb, $8)
         on conflict (bucket_id, name) do update
           set owner = excluded.owner, owner_id = excluded.owner_id, metadata = excluded.metadata,
               user_metadata = excluded.user_metadata, version = excluded.version,
               updated_at = now(), last_accessed_at = now()
         returning id`,
        [id, bucketId, name, owner, owner, metadata, userMetadata, version],
      );
      rowId = rows[0]?.id ?? id;
    } else {
      // Pas de RETURNING : un envoi simple ne requiert que la politique INSERT.
      await db.query(
        `insert into storage.objects (id, bucket_id, name, owner, owner_id, metadata, user_metadata, version)
         values ($1, $2, $3, $4::uuid, $5, $6::jsonb, $7::jsonb, $8)`,
        [id, bucketId, name, owner, owner, metadata, userMetadata, version],
      );
    }
    // Écriture du fichier AVANT le COMMIT : en cas d'échec, la ligne est annulée.
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, content);
    return rowId;
  });

  return sendJson(res, 200, { Id: objectId, Key: `${bucketId}/${name}` });
}

async function serveObject(req, res, bucketId, name, auth, { download } = {}) {
  validateKey(name);
  const { rows } = await asUser(auth, req, 'storage.object.get', (db) =>
    db.query('select id, metadata, updated_at from storage.objects where bucket_id = $1 and name = $2', [bucketId, name]),
  );
  if (rows.length === 0) throw E.notFound();
  const meta = rows[0].metadata || {};
  const full = filePath(bucketId, name);
  let info;
  try {
    info = await stat(full);
  } catch {
    throw E.notFound();
  }
  const headers = {
    'content-type': meta.mimetype || 'application/octet-stream',
    'cache-control': meta.cacheControl || 'no-cache',
    etag: meta.eTag || '',
    'last-modified': meta.lastModified || new Date(info.mtimeMs).toUTCString(),
    'accept-ranges': 'bytes',
  };
  if (download !== undefined && download !== null) {
    const fname = download || path.basename(name);
    headers['content-disposition'] = `attachment; filename=${encodeURIComponent(fname)}`;
  }
  if (req.headers['if-none-match'] && req.headers['if-none-match'] === meta.eTag) {
    res.writeHead(304, headers);
    return res.end();
  }
  let start = 0;
  let end = info.size - 1;
  let status = 200;
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (range && info.size > 0) {
    if (range[1] === '') {
      start = Math.max(0, info.size - Number(range[2]));
    } else {
      start = Number(range[1]);
      if (range[2] !== '') end = Math.min(Number(range[2]), info.size - 1);
    }
    if (start > end || start >= info.size) {
      res.writeHead(416, { 'content-range': `bytes */${info.size}` });
      return res.end();
    }
    status = 206;
    headers['content-range'] = `bytes ${start}-${end}/${info.size}`;
  }
  headers['content-length'] = info.size === 0 ? 0 : end - start + 1;
  res.writeHead(status, headers);
  if (req.method === 'HEAD' || info.size === 0) return res.end();
  createReadStream(full, { start, end }).pipe(res);
}

function signedUrlToken(bucketId, name, expiresIn, extra = {}) {
  const iat = Math.floor(Date.now() / 1000);
  return signJwt({ url: `${bucketId}/${name}`, iat, exp: iat + expiresIn, ...extra }, JWT_SECRET);
}

function parseExpiresIn(value) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1) throw E.invalid('body/expiresIn must be >= 1');
  return n;
}

async function createSignedUrl(req, res, bucketId, name, auth) {
  validateKey(name);
  const body = await readJson(req);
  const expiresIn = parseExpiresIn(body.expiresIn);
  const { rows } = await asUser(auth, req, 'storage.object.sign', (db) =>
    db.query('select id from storage.objects where bucket_id = $1 and name = $2', [bucketId, name]),
  );
  if (rows.length === 0) throw E.notFound();
  const token = signedUrlToken(bucketId, name, expiresIn);
  return sendJson(res, 200, { signedURL: `/object/sign/${bucketId}/${name}?token=${token}` });
}

async function createSignedUrls(req, res, bucketId, auth) {
  const body = await readJson(req);
  const expiresIn = parseExpiresIn(body.expiresIn);
  if (!Array.isArray(body.paths) || body.paths.length === 0) throw E.invalid('body/paths must NOT have fewer than 1 items');
  const paths = body.paths.map(String);
  const { rows } = await asUser(auth, req, 'storage.object.sign_many', (db) =>
    db.query('select name from storage.objects where bucket_id = $1 and name = any($2::text[])', [
      bucketId,
      `{${paths.map((p) => `"${p.replace(/["\\]/g, '\\$&')}"`).join(',')}}`,
    ]),
  );
  const found = new Set(rows.map((r) => r.name));
  return sendJson(
    res,
    200,
    paths.map((p) =>
      found.has(p)
        ? { error: null, path: p, signedURL: `/object/sign/${bucketId}/${p}?token=${signedUrlToken(bucketId, p, expiresIn)}` }
        : { error: 'Either the object does not exist or you do not have access to it', path: p, signedURL: null },
    ),
  );
}

async function getSignedObject(req, res, bucketId, name, query) {
  const token = query.get('token');
  if (!token) throw E.invalid("querystring must have required property 'token'");
  let payload;
  try {
    payload = verifyJwt(token, JWT_SECRET);
  } catch (err) {
    throw E.jwt(err.message);
  }
  if (payload.url !== `${bucketId}/${name}`) throw E.signature('The url do not match the signature');
  return serveObject(req, res, bucketId, name, SUPERUSER, { download: query.has('download') ? query.get('download') : undefined });
}

async function getPublicObject(req, res, bucketId, name, query) {
  const bucket = await findBucket(bucketId, req);
  if (!bucket.public) throw E.bucketNotFound();
  return serveObject(req, res, bucketId, name, SUPERUSER, { download: query.has('download') ? query.get('download') : undefined });
}

async function objectInfo(req, res, bucketId, name, auth) {
  validateKey(name);
  const { rows } = await asUser(auth, req, 'storage.object.info', (db) =>
    db.query(
      `select id, name, version, metadata, user_metadata, created_at, updated_at, last_accessed_at, bucket_id
       from storage.objects where bucket_id = $1 and name = $2`,
      [bucketId, name],
    ),
  );
  if (rows.length === 0) throw E.notFound();
  const o = rows[0];
  const meta = o.metadata || {};
  return sendJson(res, 200, {
    id: o.id,
    name: o.name,
    version: o.version,
    bucket_id: o.bucket_id,
    size: meta.size,
    content_type: meta.mimetype,
    cache_control: meta.cacheControl,
    etag: meta.eTag,
    metadata: o.user_metadata,
    last_modified: o.updated_at,
    created_at: o.created_at,
  });
}

async function deleteObjects(req, res, bucketId, auth) {
  const body = await readJson(req);
  if (!Array.isArray(body.prefixes) || body.prefixes.length === 0) throw E.invalid('body/prefixes must NOT have fewer than 1 items');
  const prefixes = body.prefixes.map(String);
  const { rows } = await asUser(auth, req, 'storage.object.delete_many', (db) =>
    db.query(
      `delete from storage.objects where bucket_id = $1 and name = any($2::text[])
       returning id, bucket_id, name, owner, owner_id, metadata, user_metadata, version, created_at, updated_at, last_accessed_at`,
      [bucketId, `{${prefixes.map((p) => `"${p.replace(/["\\]/g, '\\$&')}"`).join(',')}}`],
    ),
  );
  for (const r of rows) await rm(filePath(bucketId, r.name), { force: true });
  return sendJson(res, 200, rows);
}

async function deleteObject(req, res, bucketId, name, auth) {
  validateKey(name);
  const { rows } = await asUser(auth, req, 'storage.object.delete', (db) =>
    db.query('delete from storage.objects where bucket_id = $1 and name = $2 returning name', [bucketId, name]),
  );
  if (rows.length === 0) throw E.notFound();
  await rm(filePath(bucketId, name), { force: true });
  return sendJson(res, 200, { message: 'Successfully deleted' });
}

async function listObjects(req, res, bucketId, auth) {
  const body = await readJson(req);
  const prefix = String(body.prefix ?? '').replace(/^\/+|\/+$/g, '');
  const limit = Math.max(1, Math.min(Number(body.limit ?? 100), 1000));
  const offset = Math.max(0, Number(body.offset ?? 0));
  const search = String(body.search ?? '');
  const column = ['name', 'updated_at', 'created_at', 'last_accessed_at'].includes(body.sortBy?.column) ? body.sortBy.column : 'name';
  const desc = String(body.sortBy?.order ?? 'asc').toLowerCase() === 'desc';
  const like = prefix ? `${prefix.replace(/[\\%_]/g, '\\$&')}/%` : '%';
  const { rows } = await asUser(auth, req, 'storage.object.list', (db) =>
    db.query(
      `select id, name, updated_at, created_at, last_accessed_at, metadata from storage.objects
       where bucket_id = $1 and name like $2`,
      [bucketId, like],
    ),
  );
  const entries = new Map();
  for (const r of rows) {
    const rest = prefix ? r.name.slice(prefix.length + 1) : r.name;
    const slash = rest.indexOf('/');
    if (slash === -1) {
      entries.set(rest, { name: rest, id: r.id, updated_at: r.updated_at, created_at: r.created_at, last_accessed_at: r.last_accessed_at, metadata: r.metadata });
    } else {
      const folder = rest.slice(0, slash);
      if (!entries.has(folder)) entries.set(folder, { name: folder, id: null, updated_at: null, created_at: null, last_accessed_at: null, metadata: null });
    }
  }
  let list = [...entries.values()].filter((e) => !search || e.name.toLowerCase().startsWith(search.toLowerCase()));
  list.sort((a, b) => {
    const av = a[column] ?? '';
    const bv = b[column] ?? '';
    return (av < bv ? -1 : av > bv ? 1 : 0) * (desc ? -1 : 1);
  });
  list = list.slice(offset, offset + limit);
  return sendJson(res, 200, list);
}

async function createSignedUploadUrl(req, res, bucketId, name, auth) {
  validateKey(name);
  await findBucket(bucketId, req);
  const upsert = String(req.headers['x-upsert'] || 'false') === 'true';
  // Vérifie le droit d'INSERT (transaction annulée), comme testPermission du vrai serveur.
  try {
    await asUser(auth, req, 'storage.object.upload_sign', async (db) => {
      await db.query(
        `insert into storage.objects (bucket_id, name, owner, owner_id, metadata) values ($1, $2, $3::uuid, $4, '{}'::jsonb)`,
        [bucketId, name, auth.sub, auth.sub],
      );
      throw Object.assign(new Error('rollback'), { rollbackOnly: true });
    });
  } catch (err) {
    if (!err.rollbackOnly) throw err;
  }
  const token = signedUrlToken(bucketId, name, SIGNED_UPLOAD_EXPIRY, { owner: auth.sub, upsert });
  return sendJson(res, 200, { url: `/object/upload/sign/${bucketId}/${name}?token=${token}`, token });
}

async function uploadToSignedUrl(req, res, bucketId, name, query) {
  const token = query.get('token');
  if (!token) throw E.invalid("querystring must have required property 'token'");
  let payload;
  try {
    payload = verifyJwt(token, JWT_SECRET);
  } catch (err) {
    throw E.jwt(err.message);
  }
  if (payload.url !== `${bucketId}/${name}`) throw E.signature('The url do not match the signature');
  return upload(req, res, bucketId, name, { upsert: Boolean(payload.upsert), auth: SUPERUSER, ownerOverride: payload.owner ?? null });
}

async function listBuckets(req, res, auth, id) {
  const { rows } = await asUser(auth, req, id ? 'storage.bucket.get' : 'storage.bucket.list', (db) =>
    id
      ? db.query('select * from storage.buckets where id = $1', [id])
      : db.query('select * from storage.buckets order by name'),
  );
  const shaped = rows.map((b) => ({
    ...b,
    allowed_mime_types: typeof b.allowed_mime_types === 'string' ? parsePgTextArray(b.allowed_mime_types) : b.allowed_mime_types,
  }));
  if (id) {
    if (shaped.length === 0) throw E.bucketNotFound();
    return sendJson(res, 200, shaped[0]);
  }
  return sendJson(res, 200, shaped);
}

// -----------------------------------------------------------------------------
// Routage
// -----------------------------------------------------------------------------
function splitBucketPath(rest) {
  const i = rest.indexOf('/');
  if (i === -1) return [rest, ''];
  return [rest.slice(0, i), rest.slice(i + 1)];
}

function decodePath(p) {
  try {
    return p.split('/').map(decodeURIComponent).join('/').replace(/^\/+|\/+$/g, '').replace(/\/+/g, '/');
  } catch {
    throw E.invalid('Invalid path encoding');
  }
}

async function route(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname.replace(/\/+$/, '') || '/';
  const m = req.method;

  if (p === '/status' || p === '/health') return sendJson(res, 200, { ok: true });

  let match;
  if ((match = /^\/object\/sign\/([^/]+)\/(.+)$/.exec(p))) {
    const bucket = decodeURIComponent(match[1]);
    const name = decodePath(match[2]);
    if (m === 'GET' || m === 'HEAD') return getSignedObject(req, res, bucket, name, url.searchParams);
    if (m === 'POST') return createSignedUrl(req, res, bucket, name, authenticate(req));
  }
  if ((match = /^\/object\/sign\/([^/]+)$/.exec(p)) && m === 'POST') {
    return createSignedUrls(req, res, decodeURIComponent(match[1]), authenticate(req));
  }
  if ((match = /^\/object\/public\/([^/]+)\/(.+)$/.exec(p)) && (m === 'GET' || m === 'HEAD')) {
    return getPublicObject(req, res, decodeURIComponent(match[1]), decodePath(match[2]), url.searchParams);
  }
  if ((match = /^\/object\/authenticated\/([^/]+)\/(.+)$/.exec(p)) && (m === 'GET' || m === 'HEAD')) {
    return serveObject(req, res, decodeURIComponent(match[1]), decodePath(match[2]), authenticate(req), {
      download: url.searchParams.has('download') ? url.searchParams.get('download') : undefined,
    });
  }
  if ((match = /^\/object\/info\/(?:authenticated\/)?([^/]+)\/(.+)$/.exec(p)) && m === 'GET') {
    return objectInfo(req, res, decodeURIComponent(match[1]), decodePath(match[2]), authenticate(req));
  }
  if ((match = /^\/object\/list\/([^/]+)$/.exec(p)) && m === 'POST') {
    return listObjects(req, res, decodeURIComponent(match[1]), authenticate(req));
  }
  if ((match = /^\/object\/upload\/sign\/([^/]+)\/(.+)$/.exec(p))) {
    const bucket = decodeURIComponent(match[1]);
    const name = decodePath(match[2]);
    if (m === 'POST') return createSignedUploadUrl(req, res, bucket, name, authenticate(req));
    if (m === 'PUT') return uploadToSignedUrl(req, res, bucket, name, url.searchParams);
  }
  if (/^\/object\/(move|copy)$/.test(p)) throw E.notImplemented(`POST ${p}`);
  if (p.startsWith('/render/')) throw E.notImplemented('La transformation d\'images');
  if ((match = /^\/object\/([^/]+)$/.exec(p)) && m === 'DELETE') {
    return deleteObjects(req, res, decodeURIComponent(match[1]), authenticate(req));
  }
  if ((match = /^\/object\/(.+)$/.exec(p))) {
    const [bucketRaw, rest] = splitBucketPath(match[1]);
    const bucket = decodeURIComponent(bucketRaw);
    const name = decodePath(rest);
    if (!name) throw E.invalidKey('');
    if (m === 'POST' || m === 'PUT') {
      const upsert = m === 'PUT' || String(req.headers['x-upsert'] || 'false') === 'true';
      return upload(req, res, bucket, name, { upsert, auth: authenticate(req) });
    }
    if (m === 'GET' || m === 'HEAD') {
      return serveObject(req, res, bucket, name, authenticate(req), {
        download: url.searchParams.has('download') ? url.searchParams.get('download') : undefined,
      });
    }
    if (m === 'DELETE') return deleteObject(req, res, bucket, name, authenticate(req));
  }
  if (p === '/bucket' && m === 'GET') return listBuckets(req, res, authenticate(req));
  if ((match = /^\/bucket\/([^/]+)$/.exec(p)) && m === 'GET') {
    return listBuckets(req, res, authenticate(req), decodeURIComponent(match[1]));
  }
  if (p.startsWith('/bucket')) throw E.notImplemented(`${m} ${p} (les buckets sont créés par les migrations)`);
  throw new StorageError(404, 'not_found', `Route ${m}:${p} not found`, 404);
}

const server = http.createServer((req, res) => {
  route(req, res).catch((err) => {
    req.resume();
    if (res.headersSent) {
      res.destroy(err);
      return;
    }
    sendError(res, err);
  });
});

server.listen(PORT, HOST, () => {
  console.log(`[storage] émulateur Storage prêt sur http://${HOST}:${PORT} (fichiers : ${STORAGE_DIR})`);
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    server.close();
    pool.end().finally(() => process.exit(0));
  });
}

// Écrit au démarrage pour vérifier les droits sur le dossier de stockage.
await mkdir(STORAGE_DIR, { recursive: true });
const probe = await open(path.join(STORAGE_DIR, '.write-test'), 'w');
await probe.close();
await rm(path.join(STORAGE_DIR, '.write-test'), { force: true });
