// Authentification : mots de passe scrypt, sessions en base, cookie HttpOnly,
// jeton CSRF (en-tête X-CSRF-Token) et limitation des tentatives de connexion.
import crypto from 'node:crypto';

const SESSION_DAYS = 7;
// Déconnexion automatique après une période sans activité (heures)
const IDLE_HOURS = Number(process.env.SESSION_IDLE_HOURS || 12);
export const COOKIE = 'rd_session';

export function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}
export function verifyPassword(pw, stored) {
  const [alg, s, h] = String(stored).split('$');
  if (alg !== 'scrypt') return false;
  const expected = Buffer.from(h, 'base64');
  const got = crypto.scryptSync(pw, Buffer.from(s, 'base64'), expected.length, { N: 16384, r: 8, p: 1 });
  return crypto.timingSafeEqual(expected, got);
}
// compte créé par un administrateur, en attente : l'utilisateur crée son mot de passe
// avec un code reçu par mail (« Mot de passe oublié ? »)
export const NO_PASSWORD = '!';
export const hasPassword = (u) => String(u?.password_hash || '').startsWith('scrypt$');
export function passwordProblem(pw) {
  if (typeof pw !== 'string' || pw.length < 10) return 'Le mot de passe doit contenir au moins 10 caractères.';
  if (!/[a-zA-Z]/.test(pw) || !/\d/.test(pw)) return 'Le mot de passe doit contenir des lettres et des chiffres.';
  return null;
}

export function createSession(db, userId, method = 'password') {
  const token = crypto.randomBytes(32).toString('base64url');
  const csrf = crypto.randomBytes(24).toString('base64url');
  const expires = new Date(Date.now() + SESSION_DAYS * 86400000).toISOString();
  db.prepare('INSERT INTO sessions(token, user_id, csrf, expires_at, last_seen, method) VALUES (?, ?, ?, ?, ?, ?)').run(hashToken(token), userId, csrf, expires, new Date().toISOString(), method);
  db.prepare("DELETE FROM sessions WHERE expires_at < ?").run(new Date().toISOString());
  return { token, csrf, expires };
}
const hashToken = (t) => crypto.createHash('sha256').update(t).digest('base64url');

export function destroySession(db, token) {
  if (token) db.prepare('DELETE FROM sessions WHERE token = ?').run(hashToken(token));
}

function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i <= 0) continue;
    try { out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim()); } catch { /* cookie mal formé : ignoré */ }
  }
  return out;
}

export function sessionMiddleware(db) {
  return (req, res, next) => {
    const token = parseCookies(req.headers.cookie)[COOKIE];
    req.user = null;
    if (token) {
      const h = hashToken(token);
      const row = db.prepare(`SELECT s.csrf, s.expires_at, s.last_seen, s.method session_method, u.* FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token = ?`).get(h);
      const now = Date.now();
      const idle = row && row.last_seen && now - Date.parse(row.last_seen) > IDLE_HOURS * 3600000;
      if (row && idle) db.prepare('DELETE FROM sessions WHERE token = ?').run(h);
      else if (row && row.expires_at > new Date(now).toISOString() && row.active) {
        req.user = row;
        req.sessionToken = token;
        req.csrf = row.csrf;
        // mise à jour de l'activité au plus une fois par minute
        if (!row.last_seen || now - Date.parse(row.last_seen) > 60000) {
          db.prepare('UPDATE sessions SET last_seen = ? WHERE token = ?').run(new Date(now).toISOString(), h);
        }
      }
    }
    next();
  };
}

export function setSessionCookie(req, res, token, expires) {
  const secure = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.setHeader('Set-Cookie', `${COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Strict; Expires=${new Date(expires).toUTCString()}${secure ? '; Secure' : ''}`);
}
export function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`);
}

export const requireAuth = (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: 'Session expirée, veuillez vous reconnecter.' });
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    const t = req.get('X-CSRF-Token');
    if (!t || t.length !== req.csrf.length || !crypto.timingSafeEqual(Buffer.from(t), Buffer.from(req.csrf))) {
      return res.status(403).json({ error: 'Jeton de sécurité invalide. Rechargez la page.' });
    }
  }
  next();
};
const RANK = { technicien: 1, responsable: 2, admin: 3 };
export const requireRole = (role) => (req, res, next) => {
  if (!req.user || RANK[req.user.role] < RANK[role]) return res.status(403).json({ error: 'Droits insuffisants.' });
  next();
};
export const hasRole = (user, role) => !!user && RANK[user.role] >= RANK[role];

// Limitation simple des tentatives de connexion (mémoire)
const attempts = new Map();
// Limite aussi le nombre total d'échecs par adresse IP (essais sur plusieurs comptes)
const ipFails = new Map();
const ipKey = (key) => key.split('|')[0];
export function loginThrottle(key) {
  const now = Date.now();
  const ip = ipFails.get(ipKey(key));
  if (ip && now - ip.first < 15 * 60000 && ip.n >= 30) return Math.ceil((ip.first + 15 * 60000 - now) / 1000);
  const a = attempts.get(key) || { n: 0, until: 0, first: now };
  if (a.until > now) return Math.ceil((a.until - now) / 1000);
  return 0;
}
export function loginFailed(key) {
  const now = Date.now();
  const a = attempts.get(key) || { n: 0, until: 0, first: now };
  if (now - a.first > 15 * 60000) { a.n = 0; a.first = now; }
  a.n++;
  if (a.n >= 5) a.until = now + Math.min(15 * 60000, 30000 * 2 ** (a.n - 5));
  attempts.set(key, a);
  const k = ipKey(key);
  let ip = ipFails.get(k);
  if (!ip || now - ip.first > 15 * 60000) ip = { n: 0, first: now };
  ip.n++;
  ipFails.set(k, ip);
  if (attempts.size > 10000) for (const [x, v] of attempts) if (now - v.first > 15 * 60000 && v.until < now) attempts.delete(x);
  if (ipFails.size > 10000) for (const [x, v] of ipFails) if (now - v.first > 15 * 60000) ipFails.delete(x);
}
export function loginSucceeded(key) { attempts.delete(key); }

export function publicUser(u) {
  if (!u) return null;
  return {
    id: u.id, username: u.username, fullName: u.full_name, code: u.code, title: u.title, phone: u.phone, email: u.email,
    role: u.role, active: !!u.active, mustChangePassword: !!u.must_change_password, hasSignature: !!u.signature, totpEnabled: !!u.totp_enabled, hasPassword: hasPassword(u),
    lastLogin: u.last_login, createdAt: u.created_at,
  };
}
