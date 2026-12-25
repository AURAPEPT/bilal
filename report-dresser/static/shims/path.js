// node:path (version test) : chemins POSIX
function normalize(p) {
  const abs = p.startsWith('/');
  const out = [];
  for (const part of p.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') { if (out.length && out[out.length - 1] !== '..') out.pop(); else if (!abs) out.push('..'); continue; }
    out.push(part);
  }
  return (abs ? '/' : '') + out.join('/') || (abs ? '/' : '.');
}
export const sep = '/';
export const join = (...a) => normalize(a.filter((x) => x !== '').join('/'));
export function resolve(...a) {
  let p = '';
  for (let i = a.length - 1; i >= 0 && !p.startsWith('/'); i--) p = a[i] + (p ? '/' + p : '');
  return normalize(p.startsWith('/') ? p : '/' + p);
}
export function dirname(p) {
  const n = normalize(p);
  const i = n.lastIndexOf('/');
  return i < 0 ? '.' : i === 0 ? '/' : n.slice(0, i);
}
export function basename(p, ext) {
  const b = normalize(p).split('/').pop();
  return ext && b.endsWith(ext) ? b.slice(0, -ext.length) : b;
}
export function extname(p) {
  const b = basename(p);
  const i = b.lastIndexOf('.');
  return i > 0 ? b.slice(i) : '';
}
export { normalize };
export default { sep, join, resolve, dirname, basename, extname, normalize };
