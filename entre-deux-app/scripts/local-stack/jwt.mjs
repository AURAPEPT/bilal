// =============================================================================
// JWT HS256 (signature / vérification) sans dépendance, pour la pile locale.
// =============================================================================
import { createHmac, timingSafeEqual } from 'node:crypto';

const b64url = (input) => Buffer.from(input).toString('base64url');

export function signJwt(payload, secret) {
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = b64url(JSON.stringify(payload));
  const signature = createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${signature}`;
}

export class JwtError extends Error {
  constructor(message) {
    super(message);
    this.name = 'JwtError';
  }
}

/** Vérifie un JWT HS256 (signature + exp + nbf) et renvoie sa charge utile. */
export function verifyJwt(token, secret, { now = Math.floor(Date.now() / 1000) } = {}) {
  if (typeof token !== 'string' || token.length === 0) throw new JwtError('jwt must be provided');
  const parts = token.split('.');
  if (parts.length !== 3) throw new JwtError('jwt malformed');
  let header;
  let payload;
  try {
    header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  } catch {
    throw new JwtError('jwt malformed');
  }
  if (!header || header.alg !== 'HS256') throw new JwtError('invalid algorithm');
  const expected = createHmac('sha256', secret).update(`${parts[0]}.${parts[1]}`).digest();
  const given = Buffer.from(parts[2], 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    throw new JwtError('invalid signature');
  }
  if (typeof payload !== 'object' || payload === null) throw new JwtError('jwt malformed');
  if (typeof payload.exp === 'number' && now >= payload.exp) throw new JwtError('jwt expired');
  if (typeof payload.nbf === 'number' && now < payload.nbf) throw new JwtError('jwt not active');
  return payload;
}
