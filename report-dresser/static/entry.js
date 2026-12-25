// Version test de Report-dresser (site statique, ex. GitHub Pages) : le code du
// serveur (server/app.js) tourne dans la page. La base SQLite et les fichiers
// (modèle Excel, logos) sont enregistrés dans le navigateur (IndexedDB) : rien
// n'est envoyé sur internet, chaque navigateur a ses propres données.
import initSqlJs from 'sql.js/dist/sql-wasm-browser.js';
import JSZip from 'jszip';
import { setEngine, preload, databases, state as dbState } from './shims/sqlite.js';
import * as vfs from './shims/fs.js';
import { makeRequest, Response as Res } from './shims/express.js';
import { createApp } from '../server/app.js';

const DATA_DIR = '/data';
const DB_FILE = '/data/report-dresser.db';
// la démo (__RD_DEMO__, fixé à la fabrication) a son propre stockage : elle ne touche pas la version test
const IDB_NAME = __RD_DEMO__ ? 'report-dresser-demo' : 'report-dresser-test';
const KP = __RD_DEMO__ ? 'rdd.' : 'rd.';
const STORE = 'kv';
const GEN_KEY = KP + 'test.generation';
const COOKIE_KEY = KP + 'test.cookies';

// ---------- IndexedDB ----------
function idb() {
  return new Promise((ok, ko) => {
    const r = indexedDB.open(IDB_NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error || new Error('Stockage du navigateur indisponible.'));
    r.onblocked = () => ko(new Error('Stockage du navigateur bloqué : fermez les autres onglets de la version test.'));
  });
}
let dbp = null;
const store = (mode) => (dbp ||= idb()).then((d) => d.transaction(STORE, mode).objectStore(STORE));
const done = (req) => new Promise((ok, ko) => { req.onsuccess = () => ok(req.result); req.onerror = () => ko(req.error); });
async function loadAll() {
  const s = await store('readonly');
  const [keys, values] = await Promise.all([done(s.getAllKeys()), done(s.getAll())]);
  return new Map(keys.map((k, i) => [k, values[i]]));
}
async function writeAll(puts, dels) {
  const d = await (dbp ||= idb());
  await new Promise((ok, ko) => {
    const t = d.transaction(STORE, 'readwrite');
    const s = t.objectStore(STORE);
    for (const [k, v] of puts) s.put(v, k);
    for (const k of dels) s.delete(k);
    t.oncomplete = ok;
    t.onerror = () => ko(t.error);
    t.onabort = () => ko(t.error || new Error('Enregistrement interrompu (espace de stockage plein ?).'));
  });
}

// ---------- état ----------
let app = null;
let setupToken = null;
let generation = null;
let started = null;
let saving = Promise.resolve();

export const start = (opts) => (started ||= boot(opts));

async function boot({ wasmUrl }) {
  if (!('indexedDB' in globalThis)) throw new Error('Ce navigateur ne permet pas de stocker les données de la version test.');
  const [SQL, saved] = await Promise.all([initSqlJs({ locateFile: () => wasmUrl }), loadAll()]);
  setEngine(SQL);
  restore(saved);
  const silent = { info() {}, warn: console.warn, error: console.error };
  let db;
  ({ app, setupToken, db } = createApp({ dataDir: DATA_DIR, dbFile: DB_FILE, log: silent }));
  if (__RD_DEMO__) (await import('./demo-data.js')).seedDemo(db);
  generation = localStorage.getItem(GEN_KEY);
  await persist(); // migrations et clé locale
}

function restore(saved) {
  preload(DB_FILE, saved.get('db'));
  const files = [];
  for (const [k, v] of saved) if (k.startsWith('file:')) files.push([k.slice(5), v]);
  vfs.load(files);
  vfs.changed.clear();
}

// un autre onglet a modifié les données : on recharge avant de répondre
async function syncFromOtherTabs() {
  const g = localStorage.getItem(GEN_KEY);
  if (g === generation) return;
  const saved = await loadAll();
  restore(saved);
  const db = databases.get(DB_FILE);
  if (db && saved.get('db')) db.replace(saved.get('db'));
  generation = g;
}

function persist() {
  saving = saving.then(async () => {
    const puts = [];
    const dels = [];
    if (dbState.dirty) {
      dbState.dirty = false;
      puts.push(['db', databases.get(DB_FILE).export()]);
    }
    for (const p of vfs.changed) {
      const data = vfs.snapshot(p);
      if (data) puts.push(['file:' + p, data]); else dels.push('file:' + p);
    }
    vfs.changed.clear();
    if (!puts.length && !dels.length) return;
    await writeAll(puts, dels);
    generation = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    localStorage.setItem(GEN_KEY, generation);
  });
  return saving;
}

// ---------- cookies (session) ----------
function jar() { try { return JSON.parse(localStorage.getItem(COOKIE_KEY) || '{}'); } catch { return {}; } }
function cookieHeader() {
  const now = Date.now();
  return Object.entries(jar()).filter(([, c]) => !c.expires || c.expires > now).map(([k, c]) => `${k}=${c.value}`).join('; ');
}
function storeCookie(setCookie) {
  if (!setCookie) return;
  const j = jar();
  for (const line of [].concat(setCookie)) {
    const [pair, ...attrs] = String(line).split(';');
    const i = pair.indexOf('=');
    const name = pair.slice(0, i).trim();
    const value = pair.slice(i + 1).trim();
    let expires = null;
    for (const a of attrs) {
      const [k, v] = a.split('=').map((x) => x && x.trim());
      if (/^max-age$/i.test(k)) expires = Date.now() + Number(v) * 1000;
      else if (/^expires$/i.test(k) && expires === null) expires = Date.parse(v);
    }
    if (!value || (expires !== null && expires <= Date.now())) delete j[name];
    else j[name] = { value, expires };
  }
  localStorage.setItem(COOKIE_KEY, JSON.stringify(j));
}

// ---------- requêtes ----------
let queue = Promise.resolve();
// traite une requête comme le ferait le serveur et renvoie une Response du navigateur
export function handle(url, { method = 'GET', headers = {}, body } = {}) {
  const run = async () => {
    await started;
    await syncFromOtherTabs();
    let raw = null;
    if (body instanceof Blob) raw = new Uint8Array(await body.arrayBuffer());
    else if (body instanceof ArrayBuffer) raw = new Uint8Array(body);
    else if (typeof body === 'string') raw = new TextEncoder().encode(body);
    // installation : le code affiché dans la console du serveur n'a pas de sens ici
    if (method === 'POST' && url.split('?')[0] === '/api/setup' && raw) {
      const b = JSON.parse(new TextDecoder().decode(raw) || '{}');
      raw = new TextEncoder().encode(JSON.stringify({ ...b, token: setupToken }));
    }
    const req = makeRequest({ method, url, headers: { ...headers, cookie: cookieHeader() }, body: raw });
    const res = await new Promise((resolve) => {
      const r = new Res(resolve);
      app.handle(req, r, (err) => {
        if (r.headersSent) return;
        if (err) { console.error(err); r.status(err.status || 500).json({ error: err.status ? err.message : 'Erreur interne.' }); }
        else r.status(404).json({ error: 'Route inconnue.' });
      });
    });
    storeCookie(res.headers['set-cookie']);
    delete res.headers['set-cookie'];
    await persist();
    const noBody = [204, 304].includes(res.statusCode) || method === 'HEAD';
    return new Response(noBody ? null : res.body, { status: res.statusCode, headers: res.headers });
  };
  // une requête à la fois : même ordre d'exécution que sur le serveur
  const p = queue.then(run, run);
  queue = p.catch(() => {});
  return p;
}

// ---------- outils de la version test ----------
const MANIFEST = 'report-dresser-test.json';
// copie complète des données de ce navigateur (base + fichiers) dans un .zip
export async function exportAll() {
  await started;
  await (queue = queue.then(() => persist()));
  const saved = await loadAll();
  const zip = new JSZip();
  zip.file(MANIFEST, JSON.stringify({ app: 'report-dresser', kind: 'test-data', version: 1, exportedAt: new Date().toISOString() }, null, 2));
  for (const [k, v] of saved) {
    if (k === 'db') zip.file('report-dresser.db', v);
    else if (k.startsWith('file:')) zip.file('fichiers' + k.slice(5), v);
  }
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}
// remplace les données de ce navigateur par un export
export async function importAll(file) {
  let zip;
  try { zip = await JSZip.loadAsync(file instanceof Blob ? await file.arrayBuffer() : file); } catch { throw new Error('Fichier illisible : choisissez un export de la version test (.zip).'); }
  const m = zip.file(MANIFEST);
  const meta = m && JSON.parse(await m.async('string'));
  if (meta?.kind !== 'test-data' || !zip.file('report-dresser.db')) throw new Error("Ce fichier n'est pas un export de la version test de Report-dresser.");
  const puts = [['db', await zip.file('report-dresser.db').async('uint8array')]];
  for (const f of Object.values(zip.files)) {
    if (!f.dir && f.name.startsWith('fichiers/')) puts.push(['file:/' + f.name.slice('fichiers/'.length), await f.async('uint8array')]);
  }
  await resetAll();
  await writeAll(puts, []);
}
export async function resetAll() {
  try { (await dbp)?.close(); } catch { /* déjà fermée */ }
  dbp = null;
  await new Promise((ok) => { const r = indexedDB.deleteDatabase(IDB_NAME); r.onsuccess = r.onerror = r.onblocked = () => ok(); });
  for (const k of Object.keys(localStorage)) if (k.startsWith(KP)) localStorage.removeItem(k);
}
