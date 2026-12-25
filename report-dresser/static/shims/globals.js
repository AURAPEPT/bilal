// Version test (navigateur) : équivalents des objets globaux de Node utilisés par le serveur.
import { Buffer as B } from 'buffer';

// le polyfill ne connaît pas l'encodage « base64url » de Node
const toB64 = (s) => s.replace(/-/g, '+').replace(/_/g, '/');
const toB64url = (s) => s.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const baseToString = B.prototype.toString;
B.prototype.toString = function toString(enc, ...rest) {
  if (enc === 'base64url') return toB64url(baseToString.call(this, 'base64', ...rest));
  return baseToString.call(this, enc, ...rest);
};
const baseFrom = B.from;
B.from = function from(v, enc, ...rest) {
  if (enc === 'base64url' && typeof v === 'string') return baseFrom.call(B, toB64(v), 'base64');
  return baseFrom.call(B, v, enc, ...rest);
};

export const Buffer = B;
export const process = {
  // version test : pas de mail, le code « mot de passe oublié » est affiché à l'écran
  env: { REPORT_DRESSER_VERSION_TEST: '1' },
  platform: 'browser',
  versions: {},
  argv: [],
  cwd: () => '/',
  on() {},
  exit() {},
  nextTick: (fn, ...a) => queueMicrotask(() => fn(...a)),
};
