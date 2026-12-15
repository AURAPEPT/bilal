// Authentification : mots de passe scrypt, sessions en base, cookie HttpOnly,
// jeton CSRF (en-tête X-CSRF-Token) et limitation des tentatives de connexion.
import crypto from 'node:crypto';

const SESSION_DAYS = 7;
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
export function passwordProblem(pw) {
  if (typeof pw !== 'string' || pw.length < 10) return 'Le mot de passe doit contenir au moins 10 caractères.';
  if (!/[a-zA-Z]/.test(pw) || !/\d/.test(pw)) return 'Le mot de passe doit contenir des lettres et des chiffres.';
  return null;
}

export function createSession(db, userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const csrf = crypto.randomBytes(24).toString('base64url');
  const expires = new Date(Date.now() + SESSION_DAYS * 86400000).toISOString();
  db.prepare('INSERT INTO sessions(token, user_id, csrf, expires_at) VALUES (?, ?, ?, ?)').run(hashToken(token), userId, csrf, expires);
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
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function sessionMiddleware(db) {
  return (req, res, next) => {
    const token = parseCookies(req.headers.cookie)[COOKIE];
    req.user = null;
    if (token) {
      const row = db.prepare(`SELECT s.csrf, s.expires_at, u.* FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token = ?`).get(hashToken(token));
      if (row && row.expires_at > new Date().toISOString() && row.active) {
        req.user = row;
        req.sessionToken = token;
        req.csrf = row.csrf;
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
export function loginThrottle(key) {
  const now = Date.now();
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
}
export function loginSucceeded(key) { attempts.delete(key); }

export function publicUser(u) {
  if (!u) return null;
  return {
    id: u.id, username: u.username, fullName: u.full_name, code: u.code, title: u.title, phone: u.phone, email: u.email,
    role: u.role, active: !!u.active, mustChangePassword: !!u.must_change_password, hasSignature: !!u.signature,
    lastLogin: u.last_login, createdAt: u.created_at,
  };
}
