// express (version test) : routeur minimal compatible avec ce qu'utilise le
// serveur (Router, use/get/post/put/delete, paramètres :id, json, raw,
// gestion d'erreurs à 4 arguments). Les requêtes viennent de handle().
import { Buffer } from 'buffer';

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function compile(path, end) {
  if (path instanceof RegExp) return { re: path, keys: [] };
  const keys = [];
  const src = escapeRe(path === '/' ? '' : path).replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+?)'; });
  return { re: new RegExp('^' + src + (end ? '\\/?$' : '(?=\\/|$)'), 'i'), keys };
}
const decode = (s) => { try { return decodeURIComponent(s); } catch { return s; } };

function call(fn, args, next) {
  try {
    const r = fn(...args);
    if (r && typeof r.catch === 'function') r.catch(next);
  } catch (e) { next(e); }
}

export function Router() {
  const stack = [];
  const router = (req, res, next) => router.handle(req, res, next);
  router.use = (path, ...fns) => {
    if (typeof path === 'function') { fns.unshift(path); path = '/'; }
    for (const fn of fns.flat()) stack.push({ ...compile(path, false), fn, mount: true });
    return router;
  };
  for (const m of ['get', 'post', 'put', 'delete']) {
    router[m] = (path, ...fns) => { stack.push({ ...compile(path, true), fns: fns.flat(), method: m.toUpperCase() }); return router; };
  }
  router.handle = (req, res, done) => {
    const path = req.path;
    const baseUrl = req.baseUrl || '';
    let i = 0;
    const next = (err) => {
      req.path = path;
      req.baseUrl = baseUrl;
      if (res.headersSent) return;
      while (i < stack.length) {
        const layer = stack[i++];
        if (layer.method && layer.method !== req.method && !(layer.method === 'GET' && req.method === 'HEAD')) continue;
        const m = layer.re.exec(path);
        if (!m) continue;
        if (layer.mount) {
          const isErr = layer.fn.length === 4;
          if (!!err !== isErr) continue;
          req.path = path.slice(m[0].length) || '/';
          req.baseUrl = baseUrl + m[0];
          return call(layer.fn, err ? [err, req, res, next] : [req, res, next], next);
        }
        if (err) continue;
        req.params = Object.fromEntries(layer.keys.map((k, j) => [k, decode(m[j + 1])]));
        let k = 0;
        const step = (e) => {
          if (e) return next(e);
          const fn = layer.fns[k++];
          if (!fn) return next();
          call(fn, [req, res, step], step);
        };
        return step();
      }
      done(err);
    };
    next();
  };
  return router;
}

function readBody(req, type, limit) {
  if (req._body || !req.rawBody || !req.rawBody.length) return { skip: true };
  if (type && !type(req)) return { skip: true };
  if (limit && req.rawBody.length > limit) return { error: Object.assign(new Error('request entity too large'), { status: 413, statusCode: 413, type: 'entity.too.large' }) };
  req._body = true;
  return {};
}
const sizeOf = (v) => {
  if (typeof v === 'number') return v;
  const m = /^(\d+(?:\.\d+)?)\s*(kb|mb)?$/i.exec(String(v || ''));
  return m ? Number(m[1]) * ({ kb: 1024, mb: 1048576 }[String(m[2]).toLowerCase()] || 1) : 0;
};

function json(opts = {}) {
  const limit = sizeOf(opts.limit || '100kb');
  return (req, res, next) => {
    req.body = req.body || {};
    const isJson = (r) => /json/i.test(r.headers['content-type'] || '');
    const b = readBody(req, isJson, limit);
    if (b.skip) return next();
    if (b.error) return next(b.error);
    try { req.body = JSON.parse(Buffer.from(req.rawBody).toString('utf8') || '{}'); }
    catch { return next(Object.assign(new Error('JSON invalide'), { status: 400, statusCode: 400 })); }
    next();
  };
}
function raw(opts = {}) {
  const limit = sizeOf(opts.limit || '100kb');
  const type = typeof opts.type === 'function' ? opts.type : () => true;
  return (req, res, next) => {
    req.body = req.body || {};
    const b = readBody(req, type, limit);
    if (b.skip) return next();
    if (b.error) return next(b.error);
    req.body = Buffer.from(req.rawBody);
    next();
  };
}
const serveStatic = () => (req, res, next) => next();

export class Response {
  constructor(resolve) {
    this.statusCode = 200;
    this.headers = {};
    this.headersSent = false;
    this.locals = {};
    this.body = null;
    this.done = resolve;
  }
  status(c) { this.statusCode = c; return this; }
  setHeader(k, v) { this.headers[k.toLowerCase()] = v; return this; }
  set(k, v) { return this.setHeader(k, v); }
  getHeader(k) { return this.headers[k.toLowerCase()]; }
  removeHeader(k) { delete this.headers[k.toLowerCase()]; }
  type(t) { return this.setHeader('Content-Type', t); }
  json(o) {
    if (!this.getHeader('content-type')) this.setHeader('Content-Type', 'application/json; charset=utf-8');
    return this.end(JSON.stringify(o));
  }
  send(b) {
    if (b !== null && typeof b === 'object' && !(b instanceof Uint8Array)) return this.json(b);
    if (!this.getHeader('content-type')) this.setHeader('Content-Type', typeof b === 'string' ? 'text/html; charset=utf-8' : 'application/octet-stream');
    return this.end(b);
  }
  end(b) {
    if (this.headersSent) return this;
    this.headersSent = true;
    this.body = b ?? null;
    this.done(this);
    return this;
  }
  redirect(code, url) {
    if (typeof code === 'string') { url = code; code = 302; }
    return this.status(code).setHeader('Location', url).end();
  }
  sendFile() { return this.status(404).end(); }
}

export function makeRequest({ method, url, headers, body }) {
  const u = new URL(url, 'http://local');
  const h = {};
  for (const [k, v] of Object.entries(headers || {})) h[k.toLowerCase()] = String(v);
  const query = {};
  for (const [k, v] of u.searchParams) query[k] = v;
  const req = {
    method: method.toUpperCase(), url: u.pathname + u.search, originalUrl: u.pathname + u.search, path: u.pathname, baseUrl: '',
    query, params: {}, headers: h, rawBody: body ? Buffer.from(body) : null, ip: '127.0.0.1', ips: [], protocol: 'https', secure: true,
    hostname: 'localhost',
    get: (name) => h[String(name).toLowerCase()],
  };
  req.header = req.get;
  return req;
}

function express() {
  const app = Router();
  const settings = {};
  app.locals = {};
  app.set = (k, v) => { settings[k] = v; return app; };
  app.get = ((get) => (path, ...fns) => (fns.length ? get(path, ...fns) : settings[path]))(app.get);
  app.disable = (k) => { settings[k] = false; return app; };
  app.enable = (k) => { settings[k] = true; return app; };
  return app;
}
express.Router = Router;
express.json = json;
express.raw = raw;
express.static = serveStatic;
export default express;
