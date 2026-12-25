// node:fs (version test) : fichiers gardés en mémoire puis enregistrés dans le
// stockage du navigateur (IndexedDB) par le module d'entrée.
import { Buffer } from 'buffer';
import { dirname, normalize } from './path.js';

const files = new Map(); // chemin -> Uint8Array
const dirs = new Set(['/']);
export const changed = new Set(); // chemins modifiés ou supprimés depuis le dernier enregistrement

const P = (p) => normalize(String(p));
const enoent = (p) => Object.assign(new Error(`ENOENT: no such file or directory, '${p}'`), { code: 'ENOENT' });
const mkdirs = (d) => { for (let x = d; x !== '/' && !dirs.has(x); x = dirname(x)) dirs.add(x); };
const encOf = (o) => (typeof o === 'string' ? o : o?.encoding);

export function load(entries) {
  files.clear();
  for (const [p, data] of entries) { files.set(p, data); mkdirs(dirname(p)); }
}
export const snapshot = (p) => files.get(p);

export function existsSync(p) { p = P(p); return files.has(p) || dirs.has(p); }
export function readFileSync(p, o) {
  p = P(p);
  if (!files.has(p)) throw enoent(p);
  const b = Buffer.from(files.get(p));
  const enc = encOf(o);
  return enc ? b.toString(enc) : b;
}
export function writeFileSync(p, data, o) {
  p = P(p);
  mkdirs(dirname(p));
  const b = typeof data === 'string' ? Buffer.from(data, encOf(o) || 'utf8') : Buffer.from(data);
  files.set(p, new Uint8Array(b));
  changed.add(p);
}
export function mkdirSync(p) { mkdirs(P(p)); }
export function readdirSync(p) {
  p = P(p);
  if (!dirs.has(p)) throw enoent(p);
  const pre = p === '/' ? '/' : p + '/';
  const names = new Set();
  for (const k of [...files.keys(), ...dirs]) if (k.startsWith(pre) && k !== p) names.add(k.slice(pre.length).split('/')[0]);
  return [...names].sort();
}
export function statSync(p) {
  p = P(p);
  if (files.has(p)) return { size: files.get(p).length, isFile: () => true, isDirectory: () => false, mtime: new Date(), mtimeMs: Date.now() };
  if (dirs.has(p)) return { size: 0, isFile: () => false, isDirectory: () => true, mtime: new Date(), mtimeMs: Date.now() };
  throw enoent(p);
}
export function unlinkSync(p) { p = P(p); if (!files.delete(p)) throw enoent(p); changed.add(p); }
export function rmSync(p, o = {}) {
  p = P(p);
  if (files.delete(p)) { changed.add(p); return; }
  if (!dirs.has(p)) { if (o.force) return; throw enoent(p); }
  for (const k of [...files.keys()]) if (k.startsWith(p + '/')) { files.delete(k); changed.add(k); }
  for (const d of [...dirs]) if (d === p || d.startsWith(p + '/')) dirs.delete(d);
}
export function copyFileSync(a, b) { writeFileSync(b, readFileSync(a)); }
export function renameSync(a, b) { writeFileSync(b, readFileSync(a)); unlinkSync(a); }
export function chmodSync() {}
export function cpSync() { throw new Error('Copie de dossier indisponible dans la version test.'); }

export default {
  existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync, statSync, unlinkSync, rmSync, copyFileSync, renameSync, chmodSync, cpSync,
};
