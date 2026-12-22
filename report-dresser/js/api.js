// Client HTTP de l'API (cookie de session + jeton CSRF)
import { STATIC } from './env.js';

let csrf = null;
export const setCsrf = (t) => { csrf = t; };

export class ApiError extends Error {
  constructor(message, status, data) { super(message); this.status = status; this.data = data; }
}

let onUnauthorized = () => {};
export const setUnauthorizedHandler = (fn) => { onUnauthorized = fn; };

// Un fichier choisi est lu tout de suite : sur téléphone (surtout Android), un fichier
// ouvert depuis Gmail, Drive ou WhatsApp peut ne plus être lisible quelques secondes plus tard.
export const UNREADABLE_FILE = "L'appareil n'a pas pu lire ce fichier. Enregistrez-le d'abord sur l'appareil (dossier « Téléchargements »), puis choisissez-le à nouveau depuis ce dossier.";
export async function readFile(f) {
  try { return await f.arrayBuffer(); }
  catch { throw new ApiError(UNREADABLE_FILE, 0, { unreadable: true }); }
}

export async function api(path, { method = 'GET', body, raw = false, headers = {} } = {}) {
  if (body instanceof Blob) body = await readFile(body);
  const opts = { method, headers: { ...headers }, credentials: 'same-origin' };
  if (method !== 'GET' && csrf) opts.headers['X-CSRF-Token'] = csrf;
  if (body instanceof Blob || body instanceof ArrayBuffer) { opts.body = body; opts.headers['Content-Type'] = 'application/octet-stream'; }
  else if (body !== undefined) { opts.body = JSON.stringify(body); opts.headers['Content-Type'] = 'application/json'; }
  let res;
  if (STATIC) {
    try { res = await (await localServer()).handle('/api' + path, opts); }
    catch (e) { throw new ApiError(`Version test : ${e.message || e}`, 0, { local: true }); }
  } else {
    try { res = await fetch('/api' + path, opts); }
    catch { throw new ApiError('Pas de connexion au serveur (hors ligne).', 0, { offline: true }); }
  }
  if (raw && res.ok) return res;
  let data = null;
  const ct = res.headers.get('Content-Type') || '';
  if (ct.includes('application/json')) data = await res.json();
  if (!res.ok) {
    if (res.status === 401 && path !== '/login') onUnauthorized();
    throw new ApiError(data?.error || `Erreur ${res.status}`, res.status, data);
  }
  return data;
}
export const get = (p) => api(p);
export const post = (p, body) => api(p, { method: 'POST', body: body ?? {} });
export const put = (p, body) => api(p, { method: 'PUT', body: body ?? {} });
export const del = (p) => api(p, { method: 'DELETE' });

// Version test statique : le serveur tourne dans la page (voir static/entry.js)
let local = null;
export function localServer() {
  return (local ||= import('../local/server.js').then(async (m) => {
    await m.start({ wasmUrl: new URL('../local/sql-wasm.wasm', import.meta.url).href });
    return m;
  }).catch((e) => { local = null; throw e; }));
}
// fichier servi par l'API (photo, logo, certificat) lu dans la version test
export async function localFile(url) {
  const res = await (await localServer()).handle(url);
  if (!res.ok) throw new ApiError(`Fichier introuvable (${res.status})`, res.status);
  return res;
}
