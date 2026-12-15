// Double authentification par code à 6 chiffres (TOTP, RFC 6238 — compatible
// Microsoft Authenticator, Google Authenticator, FreeOTP…). Les secrets sont
// chiffrés en base (AES-256-GCM) avec une clé conservée hors de la base.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function base32Encode(buf) {
  let bits = 0, value = 0, out = '';
  for (const b of buf) {
    value = (value << 8) | b; bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}
export function base32Decode(s) {
  const clean = String(s).toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0, value = 0;
  const out = [];
  for (const c of clean) {
    value = (value << 5) | B32.indexOf(c); bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}

export const newSecret = () => base32Encode(crypto.randomBytes(20));

export function totpAt(secret, step) {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(step));
  const h = crypto.createHmac('sha1', base32Decode(secret)).update(msg).digest();
  const o = h[h.length - 1] & 15;
  const n = (h.readUInt32BE(o) & 0x7fffffff) % 1_000_000;
  return String(n).padStart(6, '0');
}
export const currentStep = (now = Date.now()) => Math.floor(now / 30000);

// Renvoie le pas de temps accepté (±30 s de tolérance) ou null. Un même code
// ne peut pas servir deux fois (lastStep).
export function verifyTotp(secret, code, lastStep = null, now = Date.now()) {
  const c = String(code || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(c)) return null;
  const s0 = currentStep(now);
  for (const s of [s0, s0 - 1, s0 + 1]) {
    if (lastStep !== null && s <= lastStep) continue;
    const exp = totpAt(secret, s);
    if (crypto.timingSafeEqual(Buffer.from(exp), Buffer.from(c))) return s;
  }
  return null;
}

export function otpauthUrl(secret, account, issuer = 'Report-dresser') {
  return `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

// Codes de secours (usage unique) : seuls leurs hachés sont conservés
export function newRecoveryCodes(n = 8) {
  const codes = Array.from({ length: n }, () => {
    const r = crypto.randomBytes(5).toString('hex').toUpperCase();
    return `${r.slice(0, 5)}-${r.slice(5)}`;
  });
  return { codes, hashes: codes.map(hashRecovery) };
}
export const hashRecovery = (c) => crypto.createHash('sha256').update(String(c).toUpperCase().replace(/[^A-F0-9]/g, '')).digest('hex');

// ---- chiffrement des secrets ----
export function loadKey(dataDir) {
  if (process.env.APP_SECRET_KEY) return crypto.createHash('sha256').update(process.env.APP_SECRET_KEY).digest();
  const f = path.join(dataDir, 'secret.key');
  if (!fs.existsSync(f)) fs.writeFileSync(f, crypto.randomBytes(32).toString('base64'), { mode: 0o600 });
  return Buffer.from(fs.readFileSync(f, 'utf8').trim(), 'base64');
}
export function seal(key, text) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return `v1.${iv.toString('base64')}.${c.getAuthTag().toString('base64')}.${enc.toString('base64')}`;
}
export function unseal(key, sealed) {
  const [v, iv, tag, enc] = String(sealed).split('.');
  if (v !== 'v1') throw new Error('Format de secret inconnu');
  const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'));
  d.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([d.update(Buffer.from(enc, 'base64')), d.final()]).toString('utf8');
}
