// node:crypto (version test) : empreintes, HMAC et scrypt en JavaScript pur
// (@noble/hashes), aléa du navigateur. Le chiffrement AES (secrets de double
// authentification) et la vérification de signatures ne sont pas fournis.
import { Buffer } from 'buffer';
import { sha256, sha512 } from '@noble/hashes/sha2.js';
import { sha1 } from '@noble/hashes/legacy.js';
import { hmac } from '@noble/hashes/hmac.js';
import { scrypt } from '@noble/hashes/scrypt.js';

const ALGS = { sha256, sha512, sha1 };
const alg = (name) => {
  const f = ALGS[String(name).toLowerCase()];
  if (!f) throw new Error(`Algorithme non disponible dans la version test : ${name}`);
  return f;
};
const u8 = (b) => new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
const bytes = (d, enc) => u8(typeof d === 'string' ? Buffer.from(d, enc || 'utf8') : Buffer.from(d));

function hasher(finish) {
  const chunks = [];
  const h = {
    update(d, enc) { chunks.push(bytes(d, enc)); return h; },
    digest(enc) {
      const out = Buffer.from(finish(u8(Buffer.concat(chunks))));
      return enc ? out.toString(enc) : out;
    },
  };
  return h;
}

export const createHash = (name) => { const f = alg(name); return hasher((d) => f(d)); };
export const createHmac = (name, key) => { const f = alg(name); const k = bytes(key); return hasher((d) => hmac(f, k, d)); };
export function randomBytes(n) {
  const b = Buffer.alloc(n);
  globalThis.crypto.getRandomValues(b);
  return b;
}
export const randomUUID = () => globalThis.crypto.randomUUID();
// entier aléatoire dans [min, max[ (tirage sans biais)
export function randomInt(min, max) {
  if (max === undefined) { max = min; min = 0; }
  const range = max - min;
  const limit = Math.floor(0x100000000 / range) * range;
  const v = new Uint32Array(1);
  do globalThis.crypto.getRandomValues(v); while (v[0] >= limit);
  return min + (v[0] % range);
}
export function scryptSync(pw, salt, keylen, o = {}) {
  return Buffer.from(scrypt(bytes(pw), bytes(salt), {
    N: o.N ?? o.cost ?? 16384, r: o.r ?? o.blockSize ?? 8, p: o.p ?? o.parallelization ?? 1, dkLen: keylen,
  }));
}
export function timingSafeEqual(a, b) {
  if (a.length !== b.length) throw new RangeError('Input buffers must have the same byte length');
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}
const unavailable = (what) => () => { throw new Error(`${what} : fonction indisponible dans la version test.`); };
export const createCipheriv = unavailable('Chiffrement');
export const createDecipheriv = unavailable('Déchiffrement');
export const createPublicKey = unavailable('Clé publique');
export const verify = unavailable('Vérification de signature');

export default {
  createHash, createHmac, randomBytes, randomUUID, randomInt, scryptSync, timingSafeEqual, createCipheriv, createDecipheriv, createPublicKey, verify,
};
