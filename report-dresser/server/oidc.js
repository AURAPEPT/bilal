// Connexion avec les comptes Microsoft de l'entreprise (Microsoft Entra ID /
// Microsoft 365) — protocole OpenID Connect standard, flux « authorization code »
// avec PKCE. Fonctionne avec tout fournisseur OIDC (Google Workspace, Okta…).
//
// Variables d'environnement :
//   OIDC_ISSUER        ex. https://login.microsoftonline.com/<id-du-tenant>/v2.0
//   OIDC_CLIENT_ID     identifiant de l'application enregistrée
//   OIDC_CLIENT_SECRET secret de l'application
//   PUBLIC_URL         adresse publique du site, ex. https://report.dresser.fr
//   OIDC_LABEL         texte du bouton (défaut : « Se connecter avec Microsoft »)
import crypto from 'node:crypto';

export function oidcConfig() {
  const { OIDC_ISSUER, OIDC_CLIENT_ID, OIDC_CLIENT_SECRET, PUBLIC_URL } = process.env;
  if (!OIDC_ISSUER || !OIDC_CLIENT_ID || !OIDC_CLIENT_SECRET || !PUBLIC_URL) return null;
  return {
    issuer: OIDC_ISSUER.replace(/\/+$/, ''),
    clientId: OIDC_CLIENT_ID,
    clientSecret: OIDC_CLIENT_SECRET,
    redirectUri: PUBLIC_URL.replace(/\/+$/, '') + '/api/auth/oidc/callback',
    label: process.env.OIDC_LABEL || 'Se connecter avec Microsoft',
  };
}

const b64url = (b) => Buffer.from(b).toString('base64url');
let discoveryCache = null;
async function discovery(cfg) {
  if (discoveryCache && discoveryCache.issuer === cfg.issuer && discoveryCache.at > Date.now() - 3600000) return discoveryCache.doc;
  const r = await fetch(cfg.issuer + '/.well-known/openid-configuration');
  if (!r.ok) throw new Error('Fournisseur d\'identité injoignable');
  const doc = await r.json();
  discoveryCache = { issuer: cfg.issuer, at: Date.now(), doc };
  return doc;
}
let jwksCache = null;
async function jwks(uri, force = false) {
  if (!force && jwksCache && jwksCache.uri === uri && jwksCache.at > Date.now() - 3600000) return jwksCache.keys;
  const r = await fetch(uri);
  if (!r.ok) throw new Error('Clés du fournisseur d\'identité injoignables');
  const keys = (await r.json()).keys || [];
  jwksCache = { uri, at: Date.now(), keys };
  return keys;
}

// États en attente (10 min) : state -> { verifier, nonce, next }
const pending = new Map();

export async function startLogin(cfg, next = '/') {
  const d = await discovery(cfg);
  const state = b64url(crypto.randomBytes(24));
  const nonce = b64url(crypto.randomBytes(24));
  const verifier = b64url(crypto.randomBytes(48));
  const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
  for (const [k, v] of pending) if (v.at < Date.now() - 600000) pending.delete(k);
  pending.set(state, { verifier, nonce, next, at: Date.now() });
  const u = new URL(d.authorization_endpoint);
  u.search = new URLSearchParams({
    client_id: cfg.clientId, response_type: 'code', redirect_uri: cfg.redirectUri, response_mode: 'query',
    scope: 'openid profile email', state, nonce, code_challenge: challenge, code_challenge_method: 'S256', prompt: 'select_account',
  }).toString();
  return u.toString();
}

export async function finishLogin(cfg, { code, state }) {
  const p = pending.get(String(state || ''));
  pending.delete(String(state || ''));
  if (!p || p.at < Date.now() - 600000) throw new Error('Demande de connexion expirée, recommencez.');
  const d = await discovery(cfg);
  const r = await fetch(d.token_endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code', code: String(code || ''), redirect_uri: cfg.redirectUri,
      client_id: cfg.clientId, client_secret: cfg.clientSecret, code_verifier: p.verifier,
    }),
  });
  const tok = await r.json().catch(() => ({}));
  if (!r.ok || !tok.id_token) throw new Error('Le fournisseur d\'identité a refusé la connexion.');
  const claims = await verifyIdToken(tok.id_token, d, cfg, p.nonce);
  return { claims, next: p.next };
}

export async function verifyIdToken(jwt, d, cfg, nonce) {
  const [h64, p64, s64] = String(jwt).split('.');
  if (!s64) throw new Error('Jeton invalide');
  const header = JSON.parse(Buffer.from(h64, 'base64url'));
  const payload = JSON.parse(Buffer.from(p64, 'base64url'));
  if (header.alg !== 'RS256') throw new Error('Algorithme de signature non accepté');
  let keys = await jwks(d.jwks_uri);
  let jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) { keys = await jwks(d.jwks_uri, true); jwk = keys.find((k) => k.kid === header.kid); }
  if (!jwk) throw new Error('Clé de signature inconnue');
  const key = crypto.createPublicKey({ key: { kty: jwk.kty, n: jwk.n, e: jwk.e }, format: 'jwk' });
  const ok = crypto.verify('RSA-SHA256', Buffer.from(`${h64}.${p64}`), key, Buffer.from(s64, 'base64url'));
  if (!ok) throw new Error('Signature du jeton invalide');
  const now = Math.floor(Date.now() / 1000);
  // Microsoft « common/organizations » : l'émetteur contient l'id du tenant
  const iss = String(d.issuer || '').replace('{tenantid}', payload.tid || '');
  if (payload.iss !== iss) throw new Error('Émetteur du jeton inattendu');
  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!aud.includes(cfg.clientId)) throw new Error('Jeton destiné à une autre application');
  if (typeof payload.exp !== 'number' || payload.exp < now - 60) throw new Error('Jeton expiré');
  if (payload.nbf && payload.nbf > now + 60) throw new Error('Jeton pas encore valide');
  if (payload.nonce !== nonce) throw new Error('Jeton rejoué');
  return payload;
}

export const claimEmail = (c) => String(c.email || c.preferred_username || c.upn || '').trim().toLowerCase();
