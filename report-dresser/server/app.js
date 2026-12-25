// Report-dresser — application Express (API + fichiers statiques)
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { openDb, getSetting, setSetting, audit, tx } from './db.js';
import { createFeatures } from './features.js';
import { registerTours, tourLinkOf, tourVisibleTo, updateTourStop, nextIntervention, localDay, stopsBySerial } from './tours.js';
import {
  hashPassword, verifyPassword, passwordProblem, createSession, destroySession, sessionMiddleware, setSessionCookie,
  clearSessionCookie, requireAuth, requireRole, hasRole, loginThrottle, loginFailed, loginSucceeded, publicUser, NO_PASSWORD,
} from './auth.js';
import { isEmail } from './mailer.js';
import { importTemplate, exportReport, exportDatabase } from './template.js';
import { computeReport, sanitizeInputs, summaryOf, validationProblems, nextVersionLabel } from './reports.js';
import { COPY_KEYS } from '../shared/schema.js';
import { dueStop } from '../shared/progress.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function createApp({ dataDir = path.join(ROOT, 'data'), dbFile, log = console } = {}) {
  fs.mkdirSync(dataDir, { recursive: true });
  const db = openDb(dbFile || path.join(dataDir, 'report-dresser.db'));
  const templatePath = path.join(dataDir, 'template.xlsm');
  // Modèle de référence : copie du classeur déposée sur le serveur (jamais dans le dépôt de code).
  // Il est importé automatiquement tant qu'aucun modèle ne l'a été, et reste remplaçable.
  const referencePath = path.join(dataDir, 'modele-reference.xlsm');
  const assetsDir = path.join(dataDir, 'assets');
  fs.mkdirSync(assetsDir, { recursive: true });

  // Jeton d'installation : seul celui qui a accès à la console du serveur peut
  // créer le premier compte administrateur.
  const setupToken = crypto.randomBytes(9).toString('base64url');
  const needsSetup = () => db.prepare('SELECT COUNT(*) n FROM users').get().n === 0;
  if (needsSetup()) log.info?.(`\n  Première installation : code d'installation = ${setupToken}\n`);

  const app = express();
  app.disable('x-powered-by');
  // derrière un reverse-proxy (Caddy, nginx…) dans Docker : TRUST_PROXY=loopback,uniquelocal
  app.set('trust proxy', process.env.TRUST_PROXY || 'loopback');
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data: blob: https://data.geopf.fr; style-src 'self' 'unsafe-inline'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; connect-src 'self' https://data.geopf.fr; font-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'");
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self), payment=(), usb=(), interest-cohort=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    if (req.secure || req.headers['x-forwarded-proto'] === 'https') res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    // les réponses de l'API et les logos contiennent des données internes : jamais en cache partagé
    if (req.path.startsWith('/api/') || req.path.startsWith('/assets/')) res.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.use(sessionMiddleware(db));

  const api = express.Router();
  api.use(express.json({ limit: '2mb' }));

  // ---------- helpers ----------
  const config = () => ({
    lists: getSetting(db, 'lists', null),
    refs: getSetting(db, 'refs', null),
    options: { techniciansSeeAll: true, ...getSetting(db, 'options', {}) },
    template: getSetting(db, 'templateMeta', null),
  });
  const parseReport = (r) => r && {
    ...r,
    inputs: JSON.parse(r.inputs), computed: r.computed ? JSON.parse(r.computed) : null, refs: JSON.parse(r.refs), extra: JSON.parse(r.extra || '{}'),
  };
  const canView = (user, r) => hasRole(user, 'responsable') || r.technician_id === user.id || r.created_by === user.id || config().options.techniciansSeeAll;
  const canEdit = (user, r) => r.status === 'brouillon' && (hasRole(user, 'responsable') || r.technician_id === user.id || r.created_by === user.id);
  const userById = (id) => (id ? db.prepare('SELECT * FROM users WHERE id = ?').get(id) : null);
  const visibilityClause = (user) => (hasRole(user, 'responsable') || config().options.techniciansSeeAll ? { sql: '1=1', args: [] }
    : { sql: '(r.technician_id = ? OR r.created_by = ?)', args: [user.id, user.id] });
  // liste des clients proposés à la saisie (« Nom du demandeur ») : GRDF par défaut
  const clientDirectory = () => getSetting(db, 'clientDirectory', null) ?? [{ name: 'GRDF', address: '', departement: '' }];
  const fail = (res, status, error, extra = {}) => res.status(status).json({ error, ...extra });
  // adresse déjà utilisée par un autre compte (comme adresse ou comme identifiant)
  const emailTaken = (email, exceptId = 0) => !!db.prepare('SELECT id FROM users WHERE (lower(email) = ? OR username = ?) AND id <> ?').get(email, email, exceptId);
  const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
  const features = createFeatures({
    db, app, api, dataDir, templatePath, log, fail, wrap, config, userById, canView, canEdit, parseReport, visibilityClause,
    equipmentRows: (...a) => equipmentRows(...a), openSession: (...a) => openSession(...a), userJson: (...a) => userJson(...a),
  });

  // ---------- installation / session ----------
  api.get('/setup', (req, res) => res.json({ needsSetup: needsSetup() }));
  api.post('/setup', (req, res) => {
    if (!needsSetup()) return fail(res, 409, 'Installation déjà effectuée.');
    const { token, password, fullName, code } = req.body || {};
    const email = normEmail(req.body?.email);
    if (!safeEqual(token, setupToken)) return fail(res, 403, "Code d'installation invalide (il est affiché dans la console du serveur).");
    const p = passwordProblem(password);
    if (p) return fail(res, 400, p);
    if (!fullName || !code) return fail(res, 400, 'Nom complet et nom imprimé sont obligatoires.');
    if (!isEmail(email)) return fail(res, 400, 'Adresse mail invalide.');
    // l'adresse mail sert d'identifiant de connexion
    const info = db.prepare('INSERT INTO users(username, password_hash, full_name, code, email, role) VALUES (?, ?, ?, ?, ?, ?)')
      .run(email, hashPassword(password), String(fullName).trim(), String(code).trim(), email, 'admin');
    audit(db, Number(info.lastInsertRowid), 'setup');
    res.json({ ok: true });
  });

  api.post('/login', (req, res) => {
    const { username, password } = req.body || {};
    const key = `${req.ip}|${String(username || '').toLowerCase()}`;
    const wait = loginThrottle(key);
    if (wait) return fail(res, 429, `Trop de tentatives. Réessayez dans ${wait} s.`);
    // adresse mail, ou identifiant des comptes créés avant le passage à l'adresse mail
    const ident = String(username || '').trim();
    const u = db.prepare('SELECT * FROM users WHERE username = ?').get(ident)
      || (ident.includes('@') ? db.prepare('SELECT * FROM users WHERE lower(email) = ?').get(ident.toLowerCase()) : null);
    if (!u || !u.active || !verifyPassword(String(password || ''), u.password_hash)) {
      loginFailed(key);
      audit(db, u?.id ?? null, 'login.fail', null, { username: String(username || '').slice(0, 80), ip: req.ip });
      return fail(res, 401, 'Adresse mail ou mot de passe incorrect.');
    }
    loginSucceeded(key);
    // double authentification : le mot de passe seul ne suffit pas
    if (u.totp_enabled) return res.json({ mfaRequired: true, mfaToken: features.startMfa(u.id) });
    openSession(req, res, u, 'password');
  });
  function openSession(req, res, u, method) {
    const s = createSession(db, u.id, method);
    db.prepare("UPDATE users SET last_login = datetime('now') WHERE id = ?").run(u.id);
    setSessionCookie(req, res, s.token, s.expires);
    audit(db, u.id, 'login');
    if (res.redirectAfterLogin) return res.redirect(303, res.redirectAfterLogin);
    res.json({ user: userJson(u, method), csrf: s.csrf });
  }
  // la double authentification est-elle exigée pour ce compte ?
  const RANK2 = { technicien: 1, responsable: 2, admin: 3 };
  function needs2fa(u, method) {
    // « interne » : session éphémère du navigateur qui fabrique un PDF pour un utilisateur déjà autorisé
    if (method === 'interne' || u.totp_enabled) return false;
    const pol = config().options.require2fa || 'aucun';
    return pol === 'tous' || (pol === 'responsables' && RANK2[u.role] >= 2);
  }
  const userJson = (u, method) => ({ ...publicUser(u), needs2fa: needs2fa(u, method) });
  api.post('/logout', (req, res) => {
    destroySession(db, req.sessionToken);
    clearSessionCookie(res);
    res.json({ ok: true });
  });
  api.get('/me', (req, res) => {
    if (!req.user) return res.json({ user: null, needsSetup: needsSetup() });
    res.json({ user: userJson(req.user, req.user.session_method), csrf: req.csrf });
  });

  features.registerPublic(api);

  // ---------- à partir d'ici : connecté ----------
  api.use(requireAuth);
  // mot de passe provisoire : seul le changement de mot de passe est autorisé
  const PW_ALLOWED = new Set(['GET /config', 'GET /me', 'GET /me/signature', 'PUT /me', 'POST /me/password', 'POST /logout',
    'GET /me/2fa/setup', 'POST /me/2fa/enable']);
  api.use((req, res, next) => {
    const free = PW_ALLOWED.has(`${req.method} ${req.path}`);
    if (req.user.must_change_password && req.user.session_method !== 'interne' && !free) {
      return fail(res, 403, 'Changez votre mot de passe provisoire avant de continuer (Mon profil).', { mustChangePassword: true });
    }
    if (needs2fa(req.user, req.user.session_method) && !free) {
      return fail(res, 403, 'Activez la double authentification avant de continuer (Mon profil).', { needs2fa: true });
    }
    next();
  });

  features.registerAuthed(api);
  registerTours(api, { db, fail, wrap });

  api.get('/config', (req, res) => {
    const c = config();
    res.json({
      ...c,
      capabilities: features.capabilities(),
      hasTemplate: fs.existsSync(templatePath),
      hasReference: fs.existsSync(referencePath),
      assets: { logo: fs.existsSync(path.join(assetsDir, 'logo')), cofrac: fs.existsSync(path.join(assetsDir, 'cofrac')) },
      clients: clientDirectory(),
    });
  });

  // l'adresse mail (identifiant de connexion et envoi des codes) n'est modifiable que par un administrateur
  api.put('/me', (req, res) => {
    const { phone, title } = req.body || {};
    db.prepare('UPDATE users SET phone = ?, title = ? WHERE id = ?').run(phone ?? null, title ?? null, req.user.id);
    res.json({ user: publicUser(userById(req.user.id)) });
  });
  api.post('/me/password', (req, res) => {
    const { current, next: pw } = req.body || {};
    if (!verifyPassword(String(current || ''), req.user.password_hash)) return fail(res, 400, 'Mot de passe actuel incorrect.');
    const p = passwordProblem(pw);
    if (p) return fail(res, 400, p);
    db.prepare('UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?').run(hashPassword(pw), req.user.id);
    db.prepare('DELETE FROM sessions WHERE user_id = ? AND token <> ?').run(req.user.id, crypto.createHash('sha256').update(req.sessionToken).digest('base64url'));
    audit(db, req.user.id, 'password.change');
    res.json({ ok: true });
  });
  api.put('/me/signature', (req, res) => {
    const { signature } = req.body || {};
    if (signature !== null && !/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(String(signature || ''))) return fail(res, 400, 'Image de signature invalide.');
    if (signature && signature.length > 600000) return fail(res, 400, 'Image trop lourde (max. 400 Ko).');
    db.prepare('UPDATE users SET signature = ? WHERE id = ?').run(signature, req.user.id);
    audit(db, req.user.id, 'signature.update');
    res.json({ user: publicUser(userById(req.user.id)) });
  });
  api.get('/me/signature', (req, res) => res.json({ signature: userById(req.user.id).signature }));

  api.get('/users/technicians', (req, res) => {
    res.json(db.prepare('SELECT id, full_name, code, role FROM users WHERE active = 1 ORDER BY full_name').all());
  });

  // ---------- rapports ----------
  function currentRefs() {
    const c = config();
    if (!c.refs) return null;
    return { ...c.refs, plagesTempAmb: c.lists?.plagesTempAmb || [] };
  }

  api.get('/reports', (req, res) => {
    const v = visibilityClause(req.user);
    const where = [v.sql];
    const args = [...v.args];
    const { q, type, sanction, status, tech, from, to, serial } = req.query;
    if (q) {
      where.push(`(r.doc_number LIKE ? OR r.demandeur LIKE ? OR r.detenteur LIKE ? OR r.site LIKE ? OR r.dcvg_serial LIKE ?
        OR r.compteur_serial LIKE ? OR r.pdc LIKE ? OR r.dcvg_ident LIKE ? OR r.inputs LIKE ?)`);
      const like = `%${String(q).trim()}%`;
      args.push(like, like, like, like, like, like, like, like, like);
    }
    if (serial) { where.push('(r.dcvg_serial = ? OR r.compteur_serial = ?)'); args.push(serial, serial); }
    if (type) { where.push('r.type_code = ?'); args.push(type); }
    if (sanction === 'conforme') where.push("r.sanction = 'RECONNU CONFORME'");
    if (sanction === 'refuse') where.push("r.sanction = 'REFUSE'");
    if (status) { where.push('r.status = ?'); args.push(status); } else where.push("r.status <> 'annule'");
    if (tech) { where.push('r.technician_id = ?'); args.push(+tech); }
    if (from) { where.push('r.verif_date >= ?'); args.push(from); }
    if (to) { where.push('r.verif_date <= ?'); args.push(to); }
    const limit = Math.min(+req.query.limit || 50, 500);
    const offset = Math.max(+req.query.offset || 0, 0);
    const sql = `FROM reports r LEFT JOIN users u ON u.id = r.technician_id WHERE ${where.join(' AND ')}`;
    const total = db.prepare(`SELECT COUNT(*) n ${sql}`).get(...args).n;
    const rows = db.prepare(`SELECT r.id, r.doc_number, r.status, r.type_code, r.verif_date, r.demandeur, r.detenteur, r.site, r.departement,
      r.pdc, r.dcvg_serial, r.dcvg_ident, r.compteur_serial, r.sanction, r.error, r.uncertainty, r.version, r.updated_at,
      r.superseded_by_id, u.full_name technician ${sql} ORDER BY COALESCE(r.verif_date, r.created_at) DESC, r.id DESC LIMIT ? OFFSET ?`)
      .all(...args, limit, offset);
    res.json({ total, rows });
  });

  api.get('/reports/:id', (req, res) => {
    const r = parseReport(db.prepare('SELECT * FROM reports WHERE id = ?').get(+req.params.id));
    if (!r || !canView(req.user, r)) return fail(res, 404, 'Rapport introuvable.');
    const tech = userById(r.technician_id);
    const val = userById(r.validated_by);
    const sup = r.supersedes_id ? db.prepare('SELECT id, doc_number FROM reports WHERE id = ?').get(r.supersedes_id) : null;
    const supBy = r.superseded_by_id ? db.prepare('SELECT id, doc_number, status FROM reports WHERE id = ?').get(r.superseded_by_id) : null;
    res.json({
      ...r,
      technician: tech ? { id: tech.id, fullName: tech.full_name, code: tech.code, title: tech.title, phone: tech.phone } : null,
      validator: val ? { id: val.id, fullName: val.full_name } : null,
      supersedes: sup, supersededBy: supBy,
      canEdit: canEdit(req.user, r),
      canValidate: r.status === 'brouillon' && canEdit(req.user, r),
    });
  });

  function saveReport(req, res, existing) {
    const refs = existing ? existing.refs : currentRefs();
    if (!refs) return fail(res, 409, "L'application n'est pas encore paramétrée : un administrateur doit importer le classeur modèle.");
    const inputs = sanitizeInputs(req.body?.inputs || {});
    const extra = cleanExtra(typeof req.body?.extra === 'object' && req.body.extra ? req.body.extra : (existing?.extra || {}), existing);
    // rapport commencé depuis une tournée : seulement une tournée que l'utilisateur peut voir
    let link = tourLinkOf(extra);
    if (link && !existing && !tourVisibleTo(db, req.user, link.id)) { delete extra.tour; link = null; }
    let technicianId = existing ? existing.technician_id : req.user.id;
    if (req.body?.technicianId && hasRole(req.user, 'responsable')) {
      const t = userById(+req.body.technicianId);
      if (t && t.active) technicianId = t.id;
    }
    // les documents de référence suivent le paramétrage figé dans le rapport
    const computed = computeReport(inputs, refs);
    const sum = summaryOf(inputs, computed);
    const fields = { ...sum, inputs: JSON.stringify(inputs), computed: JSON.stringify(computed), extra: JSON.stringify(extra).slice(0, 200000), technician_id: technicianId };
    if (existing) {
      const sets = Object.keys(fields).map((k) => `${k} = ?`).join(', ');
      db.prepare(`UPDATE reports SET ${sets}, updated_at = datetime('now') WHERE id = ?`).run(...Object.values(fields), existing.id);
      audit(db, req.user.id, 'report.update', existing.id);
      updateTourStop(db, link, (s) => { if (s.report?.id !== existing.id || s.report.doc === (sum.doc_number || '')) return false; s.report.doc = sum.doc_number || ''; });
      return existing.id;
    }
    const cols = Object.keys(fields);
    const info = db.prepare(`INSERT INTO reports(${cols.join(', ')}, refs, created_by, supersedes_id) VALUES (${cols.map(() => '?').join(', ')}, ?, ?, ?)`)
      .run(...Object.values(fields), JSON.stringify(refs), req.user.id, req.body?.supersedesId ?? null);
    const id = Number(info.lastInsertRowid);
    audit(db, req.user.id, 'report.create', id);
    updateTourStop(db, link, (s) => {
      if (s.report && s.report.status !== 'annule' && s.report.id !== req.body?.supersedesId) return false; // un autre rapport est déjà rattaché
      s.report = { id, status: 'brouillon', doc: sum.doc_number || '' };
    });
    return id;
  }

  // données complémentaires du rapport : signature du client contrôlée, taille bornée
  function cleanExtra(x, existing) {
    const e = { ...x };
    const sig = e.clientSign;
    if (sig !== undefined) {
      const ok = sig && typeof sig === 'object' && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(String(sig.img || '')) && sig.img.length <= 150000;
      if (ok) e.clientSign = { img: sig.img, name: String(sig.name || '').replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, 80), at: String(sig.at || '').slice(0, 30) };
      else delete e.clientSign;
    }
    // « client absent pendant l'intervention » : pas de signature du client
    if (e.clientAbsent === true) delete e.clientSign;
    else delete e.clientAbsent;
    if (e.tour !== undefined) {
      const l = tourLinkOf(e);
      if (!l) delete e.tour;
      else e.tour = { id: l.id, stop: l.stop, gi: String(e.tour.gi || '').slice(0, 40), name: String(e.tour.name || '').slice(0, 120), site: String(e.tour.site || '').slice(0, 160) };
      // le rattachement d'un rapport existant ne change pas
      if (existing && JSON.stringify(tourLinkOf(existing.extra)) !== JSON.stringify(tourLinkOf(e))) { if (existing.extra?.tour) e.tour = existing.extra.tour; else delete e.tour; }
    } else if (existing?.extra?.tour) e.tour = existing.extra.tour;
    if (JSON.stringify(e).length > 200000) throw Object.assign(new Error('Données du rapport trop volumineuses (signature trop lourde ?).'), { status: 413 });
    return e;
  }

  api.post('/reports', (req, res) => {
    req.body = { ...req.body, supersedesId: null };
    let id;
    try { id = saveReport(req, res, null); } catch (e) { if (e.status) return fail(res, e.status, e.message); throw e; }
    if (typeof id === 'number') res.json({ id });
  });
  api.put('/reports/:id', (req, res) => {
    const r = parseReport(db.prepare('SELECT * FROM reports WHERE id = ?').get(+req.params.id));
    if (!r || !canView(req.user, r)) return fail(res, 404, 'Rapport introuvable.');
    if (!canEdit(req.user, r)) return fail(res, 403, "Ce rapport n'est plus modifiable (validé) : créez une nouvelle version.");
    let id;
    try { id = saveReport(req, res, r); } catch (e) { if (e.status) return fail(res, e.status, e.message); throw e; }
    if (typeof id === 'number') res.json({ id });
  });
  api.delete('/reports/:id', (req, res) => {
    const r = parseReport(db.prepare('SELECT * FROM reports WHERE id = ?').get(+req.params.id));
    if (!r || !canView(req.user, r)) return fail(res, 404, 'Rapport introuvable.');
    if (r.status !== 'brouillon' || !canEdit(req.user, r)) return fail(res, 403, 'Seul un brouillon peut être supprimé.');
    db.prepare('DELETE FROM reports WHERE id = ?').run(r.id);
    audit(db, req.user.id, 'report.delete', r.id, { doc: r.doc_number });
    updateTourStop(db, tourLinkOf(r.extra), (s) => { if (s.report?.id !== r.id) return false; delete s.report; });
    res.json({ ok: true });
  });

  api.post('/reports/:id/validate', (req, res) => {
    const r = parseReport(db.prepare('SELECT * FROM reports WHERE id = ?').get(+req.params.id));
    if (!r || !canView(req.user, r)) return fail(res, 404, 'Rapport introuvable.');
    if (r.status !== 'brouillon' || !canEdit(req.user, r)) return fail(res, 403, 'Ce rapport ne peut pas être validé.');
    const computed = computeReport(r.inputs, r.refs);
    const problems = validationProblems(r.inputs, computed, r.refs);
    const sum = summaryOf(r.inputs, computed);
    if (sum.doc_number) {
      const dup = db.prepare("SELECT id FROM reports WHERE doc_number = ? AND status = 'valide' AND id <> ?").get(sum.doc_number, r.id);
      if (dup) problems.push({ field: 'C10', message: "L'enregistrement existe déjà : un rapport validé porte ce numéro. Utilisez « Nouvelle version »." });
    }
    if (problems.length) return fail(res, 422, 'Le rapport ne peut pas être validé.', { problems });
    const tech = userById(r.technician_id);
    const signature = req.body?.sign !== false && tech?.signature && (tech.id === req.user.id || hasRole(req.user, 'responsable')) ? tech.signature : null;
    const today = new Date().toISOString().slice(0, 10);
    tx(db, () => {
      db.prepare(`UPDATE reports SET status = 'valide', computed = ?, doc_number = ?, sanction = ?, error = ?, uncertainty = ?, validated_by = ?,
        validated_at = datetime('now'), emission_date = ?, signature = ?, updated_at = datetime('now') WHERE id = ?`)
        .run(JSON.stringify(computed), sum.doc_number, sum.sanction, sum.error, sum.uncertainty, req.user.id, today, signature, r.id);
      if (r.supersedes_id) db.prepare('UPDATE reports SET superseded_by_id = ? WHERE id = ?').run(r.id, r.supersedes_id);
    });
    audit(db, req.user.id, 'report.validate', r.id, { doc: sum.doc_number, signed: !!signature });
    // intervention de la tournée : marquée faite, avec le n° du rapport
    updateTourStop(db, tourLinkOf(r.extra), (s) => {
      if (s.report && s.report.id !== r.id && s.report.id !== r.supersedes_id && s.report.status !== 'annule') return false;
      s.report = { id: r.id, status: 'valide', doc: sum.doc_number || '' };
      if (!s.done) { s.done = true; s.doneAt = sum.verif_date || today; }
    });
    res.json({ ok: true, signed: !!signature });
  });

  api.post('/reports/:id/new-version', (req, res) => {
    const r = parseReport(db.prepare('SELECT * FROM reports WHERE id = ?').get(+req.params.id));
    if (!r || !canView(req.user, r)) return fail(res, 404, 'Rapport introuvable.');
    if (r.status !== 'valide') return fail(res, 400, 'Seul un rapport validé peut être remplacé par une nouvelle version.');
    if (r.superseded_by_id) return fail(res, 409, 'Une nouvelle version existe déjà pour ce rapport.', { id: r.superseded_by_id });
    const pending = db.prepare("SELECT id FROM reports WHERE supersedes_id = ? AND status = 'brouillon'").get(r.id);
    if (pending) return fail(res, 409, 'Une nouvelle version est déjà en cours de rédaction.', { id: pending.id });
    const inputs = { ...r.inputs, C10: nextVersionLabel(config().lists?.versions, r.inputs.C10) };
    const refs = currentRefs() || r.refs;
    const computed = computeReport(inputs, refs);
    const sum = summaryOf(inputs, computed);
    const cols = Object.keys(sum);
    const info = db.prepare(`INSERT INTO reports(${cols.join(', ')}, inputs, computed, refs, extra, technician_id, created_by, supersedes_id)
      VALUES (${cols.map(() => '?').join(', ')}, ?, ?, ?, ?, ?, ?, ?)`)
      .run(...Object.values(sum), JSON.stringify(inputs), JSON.stringify(computed), JSON.stringify(refs), JSON.stringify({ ...r.extra, clientSign: undefined }), req.user.id, req.user.id, r.id);
    const id = Number(info.lastInsertRowid);
    audit(db, req.user.id, 'report.newVersion', id, { from: r.id });
    res.json({ id });
  });

  api.post('/reports/:id/cancel', requireRole('responsable'), (req, res) => {
    const r = db.prepare('SELECT * FROM reports WHERE id = ?').get(+req.params.id);
    if (!r) return fail(res, 404, 'Rapport introuvable.');
    if (r.status !== 'valide') return fail(res, 400, 'Seul un rapport validé peut être annulé.');
    const reason = String(req.body?.reason || '').trim();
    if (!reason) return fail(res, 400, "Indiquez le motif de l'annulation.");
    db.prepare("UPDATE reports SET status = 'annule', updated_at = datetime('now') WHERE id = ?").run(r.id);
    audit(db, req.user.id, 'report.cancel', r.id, { reason });
    let ex = {};
    try { ex = JSON.parse(r.extra || '{}'); } catch { /* ancien rapport */ }
    updateTourStop(db, tourLinkOf(ex), (s) => { if (s.report?.id !== r.id) return false; s.report.status = 'annule'; });
    res.json({ ok: true });
  });

  api.get('/reports/:id/excel', wrap(async (req, res) => {
    const r = parseReport(db.prepare('SELECT * FROM reports WHERE id = ?').get(+req.params.id));
    if (!r || !canView(req.user, r)) return fail(res, 404, 'Rapport introuvable.');
    if (!fs.existsSync(templatePath)) return fail(res, 409, "Le classeur modèle n'a pas été importé (Administration › Modèle Excel).");
    const tech = userById(r.technician_id);
    const computed = r.computed || computeReport(r.inputs, r.refs);
    const buf = await exportReport(fs.readFileSync(templatePath), { inputs: r.inputs, computed, refs: r.refs, extra: r.extra, technicianCode: tech?.code });
    audit(db, req.user.id, 'report.excel', r.id);
    const name = `R ${(r.doc_number || 'brouillon-' + r.id)}`.replace(/[\\/:*?"<>|]+/g, '_');
    res.setHeader('Content-Type', 'application/vnd.ms-excel.sheet.macroEnabled.12');
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(name)}.xlsm"; filename*=UTF-8''${encodeURIComponent(name)}.xlsm`);
    res.send(buf);
  }));

  api.get('/export/base.xlsm', requireRole('responsable'), wrap(async (req, res) => {
    if (!fs.existsSync(templatePath)) return fail(res, 409, "Le classeur modèle n'a pas été importé.");
    const rows = db.prepare("SELECT r.*, u.code tech_code FROM reports r LEFT JOIN users u ON u.id = r.technician_id WHERE r.status = 'valide'").all();
    const reps = rows.map((x) => { const p = parseReport(x); return { inputs: p.inputs, computed: p.computed, refs: p.refs, extra: p.extra, technicianCode: x.tech_code }; });
    const buf = await exportDatabase(fs.readFileSync(templatePath), reps, currentRefs());
    audit(db, req.user.id, 'export.base', null, { count: reps.length });
    res.setHeader('Content-Type', 'application/vnd.ms-excel.sheet.macroEnabled.12');
    res.setHeader('Content-Disposition', `attachment; filename="Base Report-dresser ${new Date().toISOString().slice(0, 10)}.xlsm"`);
    res.send(buf);
  }));

  // Pré-remplissage depuis un rapport existant (équivalent de la ListBox + Copie_colle)
  api.get('/reports/:id/prefill', (req, res) => {
    const r = parseReport(db.prepare('SELECT * FROM reports WHERE id = ?').get(+req.params.id));
    if (!r || !canView(req.user, r)) return fail(res, 404, 'Rapport introuvable.');
    const inputs = {};
    for (const k of COPY_KEYS) if (r.inputs[k] !== undefined) inputs[k] = r.inputs[k];
    inputs.C10 = 'V1';
    res.json({ inputs, from: { id: r.id, doc_number: r.doc_number } });
  });

  // ---------- GMAO : appareils, clients, recherche, tableau de bord ----------
  function equipmentRows(user, kind, q) {
    const v = visibilityClause(user);
    const serialCol = kind === 'compteur' ? 'compteur_serial' : 'dcvg_serial';
    const args = [...v.args];
    let filter = '';
    if (q) {
      const like = `%${String(q).trim()}%`;
      filter = 'AND (r.dcvg_serial LIKE ? OR r.compteur_serial LIKE ? OR r.demandeur LIKE ? OR r.detenteur LIKE ? OR r.site LIKE ? OR r.doc_number LIKE ? OR r.pdc LIKE ? OR r.dcvg_ident LIKE ?)';
      args.push(like, like, like, like, like, like, like, like);
    }
    const rows = db.prepare(`SELECT r.* FROM reports r WHERE ${v.sql} AND r.status <> 'annule' AND r.${serialCol} IS NOT NULL AND r.${serialCol} <> '' ${filter}
      ORDER BY r.${serialCol}, COALESCE(r.verif_date,'') DESC, r.id DESC`).all(...args);
    const map = new Map();
    for (const row of rows) {
      const key = row[serialCol];
      const inputs = JSON.parse(row.inputs);
      let e = map.get(key);
      if (!e) {
        e = {
          kind, serial: key, count: 0, lastReportId: row.id, lastDoc: row.doc_number, lastDate: row.verif_date, lastSanction: row.sanction,
          lastStatus: row.status, client: row.demandeur, detenteur: row.detenteur, site: row.site, pdc: row.pdc,
          ident: kind === 'compteur' ? inputs.C57 : inputs.C30, fabricant: kind === 'compteur' ? inputs.C58 : inputs.C31,
          conversion: inputs.C29, calibre: inputs.C61, linked: kind === 'compteur' ? inputs.C32 : inputs.C59,
          nextCompteurVP: inputs.C15 || null, lastTiers: inputs.C14 || null,
        };
        map.set(key, e);
      }
      e.count++;
    }
    const today = new Date().toISOString().slice(0, 10);
    for (const e of map.values()) {
      if (e.lastDate) e.nextVPE = addMonths(e.lastDate, 12);
      e.dueSoon = [e.nextVPE, e.nextCompteurVP].filter(Boolean).some((d) => d <= addDays(today, 60));
      e.overdue = [e.nextVPE, e.nextCompteurVP].filter(Boolean).some((d) => d < today);
    }
    return [...map.values()];
  }

  api.get('/equipment', (req, res) => {
    const kind = req.query.kind === 'compteur' ? 'compteur' : 'dcvg';
    let rows = equipmentRows(req.user, kind, req.query.q);
    if (req.query.due === '1') rows = rows.filter((e) => e.dueSoon);
    rows.sort((a, b) => String(b.lastDate || '').localeCompare(String(a.lastDate || '')));
    res.json({ rows: rows.slice(0, 500), total: rows.length });
  });

  // échéances jusqu'à une date, prêtes à devenir une tournée
  api.get('/equipment-due', (req, res) => {
    const today = localDay(req.query.today);
    const until = /^\d{4}-\d{2}-\d{2}$/.test(req.query.until || '') ? req.query.until : addDays(today, 60);
    const { known, open } = stopsBySerial(db, req.user);
    const rows = [];
    for (const e of equipmentRows(req.user, 'dcvg', null)) {
      const stop = dueStop(e, until, known.get(e.serial));
      if (stop) rows.push({ stop, ident: e.ident || '', sanction: e.lastSanction, late: stop.due < today, inTour: open.get(e.serial) || null });
    }
    rows.sort((a, b) => !!a.inTour - !!b.inTour || a.stop.due.localeCompare(b.stop.due)); // celles déjà en tournée à la fin
    res.json({ until, rows: rows.slice(0, 500), total: rows.length });
  });

  api.get('/equipment/:kind/:serial', (req, res) => {
    const kind = req.params.kind === 'compteur' ? 'compteur' : 'dcvg';
    const col = kind === 'compteur' ? 'compteur_serial' : 'dcvg_serial';
    const v = visibilityClause(req.user);
    const rows = db.prepare(`SELECT r.*, u.full_name technician FROM reports r LEFT JOIN users u ON u.id = r.technician_id
      WHERE ${v.sql} AND r.${col} = ? ORDER BY COALESCE(r.verif_date,'') DESC, r.id DESC`).all(...v.args, req.params.serial);
    if (!rows.length) return fail(res, 404, 'Appareil introuvable.');
    const latest = JSON.parse(rows.find((r) => r.status !== 'annule')?.inputs || rows[0].inputs);
    const history = rows.map((r) => {
      const c = r.computed ? JSON.parse(r.computed) : null;
      return {
        id: r.id, doc_number: r.doc_number, status: r.status, type_code: r.type_code, verif_date: r.verif_date, sanction: r.sanction,
        error: r.error, uncertainty: r.uncertainty, technician: r.technician, version: r.version, superseded_by_id: r.superseded_by_id,
        tolerance: c?.S?.C110 ?? null, site: r.site,
      };
    });
    const eq = equipmentRows(req.user, kind, null).find((e) => e.serial === req.params.serial) || null;
    res.json({ kind, serial: req.params.serial, latest, summary: eq, history });
  });

  api.get('/clients', (req, res) => {
    const v = visibilityClause(req.user);
    const rows = db.prepare(`SELECT r.demandeur, r.departement, r.detenteur, r.site, r.dcvg_serial, r.verif_date, r.inputs FROM reports r
      WHERE ${v.sql} AND r.status <> 'annule' AND r.demandeur IS NOT NULL ORDER BY COALESCE(r.verif_date,'') DESC`).all(...v.args);
    const map = new Map();
    for (const r of rows) {
      const key = r.demandeur.trim().toUpperCase();
      let c = map.get(key);
      if (!c) { c = { name: r.demandeur, address: JSON.parse(r.inputs).C4 || '', departement: r.departement, reports: 0, sites: new Set(), equipment: new Set(), detenteurs: new Set(), lastDate: r.verif_date }; map.set(key, c); }
      c.reports++;
      if (r.site) c.sites.add(r.site);
      if (r.dcvg_serial) c.equipment.add(r.dcvg_serial);
      if (r.detenteur) c.detenteurs.add(r.detenteur);
    }
    // annuaire importé par un administrateur : clients sans rapport et adresses manquantes
    for (const d of clientDirectory()) {
      const key = d.name.trim().toUpperCase();
      const c = map.get(key);
      if (c) { if (!c.address) c.address = d.address; if (!c.departement) c.departement = d.departement; continue; }
      map.set(key, { name: d.name, address: d.address, departement: d.departement, reports: 0, sites: new Set(), equipment: new Set(), detenteurs: new Set(), lastDate: null, directory: true });
    }
    const q = String(req.query.q || '').toLowerCase();
    const out = [...map.values()].map((c) => ({ ...c, sites: [...c.sites], equipment: [...c.equipment], detenteurs: [...c.detenteurs] }))
      .filter((c) => !q || [c.name, c.address, ...c.sites, ...c.equipment, ...c.detenteurs].some((x) => String(x).toLowerCase().includes(q)));
    res.json({ rows: out });
  });

  api.get('/search', (req, res) => {
    const q = String(req.query.q || '').trim();
    if (q.length < 2) return res.json({ reports: [], equipment: [] });
    const v = visibilityClause(req.user);
    const like = `%${q}%`;
    const reports = db.prepare(`SELECT id, doc_number, verif_date, demandeur, site, dcvg_serial, sanction, status FROM reports r
      WHERE ${v.sql} AND (doc_number LIKE ? OR demandeur LIKE ? OR detenteur LIKE ? OR site LIKE ? OR dcvg_serial LIKE ? OR compteur_serial LIKE ? OR pdc LIKE ?)
      ORDER BY COALESCE(verif_date,'') DESC LIMIT 8`).all(...v.args, like, like, like, like, like, like, like);
    const equipment = [
      ...equipmentRows(req.user, 'dcvg', q).slice(0, 5),
      ...equipmentRows(req.user, 'compteur', q).slice(0, 3),
    ];
    res.json({ reports, equipment });
  });

  api.get('/dashboard', (req, res) => {
    const v = visibilityClause(req.user);
    const base = `FROM reports r WHERE ${v.sql}`;
    const today = new Date();
    const ym = (d) => d.toISOString().slice(0, 7);
    const months = [];
    for (let i = 11; i >= 0; i--) { const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - i, 1)); months.push(ym(d)); }
    const byMonth = db.prepare(`SELECT substr(verif_date,1,7) m, SUM(sanction = 'RECONNU CONFORME') ok, SUM(sanction = 'REFUSE') ko, COUNT(*) n
      ${base} AND r.status = 'valide' AND verif_date >= ? GROUP BY m`).all(...v.args, months[0] + '-01');
    const bm = Object.fromEntries(byMonth.map((x) => [x.m, x]));
    const year = db.prepare(`SELECT COUNT(*) n, SUM(sanction = 'RECONNU CONFORME') ok, SUM(sanction = 'REFUSE') ko ${base} AND r.status = 'valide' AND verif_date >= ?`)
      .get(...v.args, months[0] + '-01');
    const thisMonth = bm[months[11]] || { n: 0, ok: 0, ko: 0 };
    const drafts = db.prepare(`SELECT COUNT(*) n FROM reports r WHERE r.status = 'brouillon' AND (r.technician_id = ? OR r.created_by = ?)`).get(req.user.id, req.user.id).n;
    const byType = db.prepare(`SELECT type_code, COUNT(*) n ${base} AND r.status = 'valide' AND verif_date >= ? GROUP BY type_code`).all(...v.args, months[0] + '-01');
    const recent = db.prepare(`SELECT r.id, r.doc_number, r.verif_date, r.demandeur, r.site, r.dcvg_serial, r.sanction, r.status, r.type_code, u.full_name technician
      FROM reports r LEFT JOIN users u ON u.id = r.technician_id WHERE ${v.sql} AND r.status <> 'annule'
      ORDER BY r.updated_at DESC LIMIT 8`).all(...v.args);
    const equipment = equipmentRows(req.user, 'dcvg', null);
    const due = equipment.filter((e) => e.dueSoon).sort((a, b) => String(minDate(a)).localeCompare(String(minDate(b)))).slice(0, 10);
    res.json({
      months: months.map((m) => ({ month: m, ok: bm[m]?.ok || 0, ko: bm[m]?.ko || 0, n: bm[m]?.n || 0 })),
      year, thisMonth, drafts, byType, recent, due, equipmentCount: equipment.length,
      refs: { dateFinValidite: config().refs?.dateFinValidite || null },
      certificates: features.certAlerts(),
      tour: nextIntervention(db, req.user.id, localDay(req.query.today)),
    });
  });

  // ---------- administration ----------
  const admin = express.Router();
  admin.use(requireRole('admin'));

  admin.get('/users', (req, res) => res.json(db.prepare('SELECT * FROM users ORDER BY active DESC, full_name').all().map(publicUser)));
  // Création à partir de l'adresse mail, sans mot de passe : la personne crée le sien
  // avec un code reçu par mail (« Mot de passe oublié ? » sur la page de connexion).
  admin.post('/users', (req, res) => {
    const { fullName, code, title, phone, role } = req.body || {};
    const email = normEmail(req.body?.email);
    if (!fullName?.trim() || !code?.trim()) return fail(res, 400, 'Nom complet et nom imprimé sont obligatoires.');
    if (!isEmail(email)) return fail(res, 400, 'Adresse mail invalide.');
    if (!['technicien', 'responsable', 'admin'].includes(role)) return fail(res, 400, 'Rôle invalide.');
    if (emailTaken(email)) return fail(res, 409, 'Un compte existe déjà avec cette adresse mail.');
    const info = db.prepare(`INSERT INTO users(username, password_hash, full_name, code, title, phone, email, role)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(email, NO_PASSWORD, fullName.trim(), code.trim(), title || null, phone || null, email, role);
    audit(db, req.user.id, 'user.create', null, { email });
    res.json({ id: Number(info.lastInsertRowid) });
  });
  admin.put('/users/:id', (req, res) => {
    const u = userById(+req.params.id);
    if (!u) return fail(res, 404, 'Utilisateur introuvable.');
    const { fullName, code, title, phone, email: email0, role, active, password } = req.body || {};
    if (role && !['technicien', 'responsable', 'admin'].includes(role)) return fail(res, 400, 'Rôle invalide.');
    if (u.id === req.user.id && (role && role !== 'admin' || active === false)) return fail(res, 400, 'Vous ne pouvez pas retirer vos propres droits administrateur.');
    const email = email0 === undefined ? u.email : normEmail(email0);
    if (email !== u.email) {
      if (!email) return fail(res, 400, "L'adresse mail est obligatoire : elle sert à se connecter et à recevoir les codes.");
      if (!isEmail(email)) return fail(res, 400, 'Adresse mail invalide.');
      if (emailTaken(email, u.id)) return fail(res, 409, 'Un compte existe déjà avec cette adresse mail.');
    }
    const pwProblem = password ? passwordProblem(password) : null;
    if (pwProblem) return fail(res, 400, pwProblem);
    // l'identifiant suit l'adresse mail (comptes créés à partir de l'adresse)
    const username = u.username.toLowerCase() === String(u.email || '').toLowerCase() ? email : u.username;
    db.prepare('UPDATE users SET username = ?, full_name = ?, code = ?, title = ?, phone = ?, email = ?, role = ?, active = ? WHERE id = ?')
      .run(username, fullName ?? u.full_name, code ?? u.code, title ?? u.title, phone ?? u.phone, email, role ?? u.role, active === undefined ? u.active : active ? 1 : 0, u.id);
    // nouvelle adresse : les codes envoyés à l'ancienne ne valent plus
    if (email !== u.email) db.prepare('UPDATE password_resets SET used = 1 WHERE user_id = ?').run(u.id);
    // dépannage (envoi de mails en panne) : mot de passe provisoire, à changer à la connexion
    if (password) {
      db.prepare('UPDATE users SET password_hash = ?, must_change_password = 1 WHERE id = ?').run(hashPassword(password), u.id);
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(u.id);
    }
    if (active === false) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(u.id);
    audit(db, req.user.id, 'user.update', null, { id: u.id, role, active, passwordReset: !!password });
    res.json({ ok: true });
  });

  // annuaire des clients (copier-coller depuis Excel)
  admin.get('/client-directory', (req, res) => res.json({ rows: clientDirectory() }));
  admin.put('/client-directory', (req, res) => {
    const rows = req.body?.rows;
    if (!Array.isArray(rows) || rows.length > 5000) return fail(res, 400, 'Liste invalide (5000 clients au maximum).');
    const clean = (v, n) => String(v ?? '').replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, n);
    const out = new Map(req.body.mode === 'merge' ? clientDirectory().map((d) => [d.name.toUpperCase(), d]) : []);
    for (const r of rows) {
      const name = clean(r?.name, 200);
      if (!name) continue;
      const dep = clean(r.departement, 10).toUpperCase().replace(/^(\d)$/, '0$1');
      out.set(name.toUpperCase(), { name, address: clean(r.address, 300), departement: /^(0[1-9]|[1-8]\d|9[0-5]|2A|2B|97[1-6])$/.test(dep) ? dep : '' });
    }
    const list = [...out.values()].sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    setSetting(db, 'clientDirectory', list, req.user.id);
    audit(db, req.user.id, 'clients.import', null, { count: list.length, mode: req.body.mode === 'merge' ? 'merge' : 'replace' });
    res.json({ count: list.length });
  });

  admin.put('/refs', (req, res) => {
    const refs = req.body;
    if (!refs || !refs.mano || !refs.baro || !refs.temp) return fail(res, 400, 'Paramètres incomplets.');
    for (const k of ['mano', 'baro', 'temp']) {
      if (!Array.isArray(refs[k].table) || refs[k].table.length !== 30) return fail(res, 400, `Table d'étalonnage « ${k} » invalide (30 lignes attendues).`);
      refs[k].table = refs[k].table.map((r, i) => [0, 1, 2].map((j) => (r[j] === '' || r[j] === null || r[j] === undefined ? null : Number(r[j]))).concat([i + 1]));
      refs[k].resolution = Number(refs[k].resolution);
      refs[k].derive = Number(refs[k].derive);
    }
    setSetting(db, 'refs', refs, req.user.id);
    audit(db, req.user.id, 'refs.update');
    res.json({ ok: true });
  });
  admin.put('/lists/:key', (req, res) => {
    const lists = getSetting(db, 'lists', {});
    if (!(req.params.key in lists)) return fail(res, 404, 'Liste inconnue.');
    const items = req.body?.items;
    if (!Array.isArray(items)) return fail(res, 400, 'Liste invalide.');
    lists[req.params.key] = items;
    setSetting(db, 'lists', lists, req.user.id);
    audit(db, req.user.id, 'lists.update', null, { key: req.params.key });
    res.json({ ok: true });
  });
  admin.put('/options', (req, res) => {
    const b = req.body || {};
    const o = { ...getSetting(db, 'options', {}) };
    if ('techniciansSeeAll' in b) o.techniciansSeeAll = !!b.techniciansSeeAll;
    if ('require2fa' in b) o.require2fa = ['aucun', 'responsables', 'tous'].includes(b.require2fa) ? b.require2fa : 'aucun';
    if ('remindersEnabled' in b) o.remindersEnabled = !!b.remindersEnabled;
    if ('reminderToTechnicians' in b) o.reminderToTechnicians = !!b.reminderToTechnicians;
    if ('reminderDays' in b) o.reminderDays = Math.max(7, Math.min(180, Math.round(Number(b.reminderDays) || 60)));
    if ('reminderRecipients' in b) o.reminderRecipients = String(b.reminderRecipients || '').slice(0, 1000);
    audit(db, req.user.id, 'options.update', null, o);
    setSetting(db, 'options', o, req.user.id);
    res.json(o);
  });
  admin.post('/template', express.raw({ type: () => true, limit: '30mb' }), wrap(async (req, res) => {
    const buf = req.body;
    if (!Buffer.isBuffer(buf) || buf.length < 100) return fail(res, 400, 'Fichier vide.');
    const mode = String(req.query.mode || 'all');
    let r;
    try { r = await applyTemplate(buf, { mode, userId: req.user.id, by: req.user.full_name, name: safeDecode(req.get('X-File-Name') || 'modele.xlsm') }); }
    catch (e) { if (e.status === 400) return fail(res, 400, e.message); throw e; }
    audit(db, req.user.id, 'template.import', null, { mode, size: buf.length });
    res.json({ ok: true, ...r });
  }));
  // revenir au modèle de référence déposé sur le serveur
  admin.post('/template/reference', wrap(async (req, res) => {
    if (!fs.existsSync(referencePath)) return fail(res, 404, "Aucun modèle de référence n'est installé sur ce serveur.");
    const mode = String(req.query.mode || 'all');
    let r;
    try { r = await applyTemplate(fs.readFileSync(referencePath), { mode, userId: req.user.id, by: req.user.full_name, name: 'Modèle de référence' }); }
    catch (e) { if (e.status === 400) return fail(res, 400, `Modèle de référence illisible : ${e.message}`); throw e; }
    audit(db, req.user.id, 'template.reference', null, { mode });
    res.json({ ok: true, ...r });
  }));
  admin.get('/template', (req, res) => {
    if (!fs.existsSync(templatePath)) return fail(res, 404, 'Aucun modèle.');
    res.setHeader('Content-Type', 'application/vnd.ms-excel.sheet.macroEnabled.12');
    res.setHeader('Content-Disposition', 'attachment; filename="modele.xlsm"');
    res.send(fs.readFileSync(templatePath));
  });
  admin.get('/audit', (req, res) => {
    res.json(db.prepare(`SELECT a.*, u.full_name FROM audit a LEFT JOIN users u ON u.id = a.user_id ORDER BY a.id DESC LIMIT 300`).all());
  });

  features.registerAdmin(admin);
  api.use('/admin', admin);

  app.use('/api', api);
  app.use('/api', (req, res) => fail(res, 404, 'Route inconnue.'));

  // Logos importés du modèle (accès connecté)
  app.get('/assets/:name', (req, res) => {
    if (!req.user) return res.status(401).end();
    const name = req.params.name;
    if (!['logo', 'cofrac'].includes(name)) return res.status(404).end();
    const f = path.join(assetsDir, name);
    if (!fs.existsSync(f)) return res.status(404).end();
    res.setHeader('Content-Type', fs.readFileSync(f + '.type', 'utf8'));
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.send(fs.readFileSync(f));
  });

  app.use('/shared', express.static(path.join(ROOT, 'shared'), { maxAge: 0 }));
  // lecture de texte sur photo (scan des plaques signalétiques) : fichiers des modules Tesseract.js
  const NM = path.join(ROOT, 'node_modules');
  const ocr = { maxAge: '7d' };
  app.use('/vendor/ocr/core', express.static(path.join(NM, 'tesseract.js-core'), ocr));
  app.use('/vendor/ocr/lang', express.static(path.join(NM, '@tesseract.js-data', 'eng', '4.0.0_best_int'), ocr));
  app.use('/vendor/ocr', express.static(path.join(NM, 'tesseract.js', 'dist'), ocr));
  app.use('/vendor/leaflet', express.static(path.join(NM, 'leaflet', 'dist'), ocr));
  app.use('/vendor', (req, res) => res.status(404).end());
  app.use(express.static(path.join(ROOT, 'public'), { maxAge: 0, index: 'index.html' }));
  app.get(/^\/(?!api|assets|shared|vendor).*/, (req, res) => res.sendFile(path.join(ROOT, 'public', 'index.html')));

  app.use((err, req, res, next) => {
    log.error?.(err);
    if (res.headersSent) return next(err);
    res.status(500).json({ error: 'Erreur interne du serveur.' });
  });

  // Applique un classeur modèle : gabarit d'export, listes, paramètres et logos
  async function applyTemplate(buf, { mode = 'all', userId = null, by, name }) {
    let imported;
    try { imported = await importTemplate(buf); }
    catch (e) { throw Object.assign(new Error(e.message || 'Classeur illisible.'), { status: 400 }); }
    fs.writeFileSync(templatePath, buf);
    if (mode === 'all' || !getSetting(db, 'lists')) setSetting(db, 'lists', imported.lists, userId);
    if (mode === 'all' || !getSetting(db, 'refs')) setSetting(db, 'refs', imported.refs, userId);
    for (const [n, a] of Object.entries(imported.assets)) {
      fs.writeFileSync(path.join(assetsDir, n), a.data);
      fs.writeFileSync(path.join(assetsDir, n + '.type'), a.ext === 'png' ? 'image/png' : 'image/jpeg');
    }
    const meta = { uploadedAt: new Date().toISOString(), size: buf.length, by, name: String(name).slice(0, 200) };
    setSetting(db, 'templateMeta', meta, userId);
    return { meta, counts: Object.fromEntries(Object.entries(imported.lists).map(([k, v]) => [k, v.length])) };
  }

  // au premier démarrage, le modèle de référence est importé s'il est présent
  const templateReady = !fs.existsSync(templatePath) && fs.existsSync(referencePath)
    ? applyTemplate(fs.readFileSync(referencePath), { by: 'Installation', name: 'Modèle de référence' })
      .then(() => { audit(db, null, 'template.reference', null, { auto: true }); log.info?.('  Modèle de référence importé automatiquement.'); })
      .catch((e) => log.error?.(`  Modèle de référence non importé : ${e.message}`))
    : Promise.resolve();

  return { app, db, setupToken, jobs: features.jobs, templateReady };
}

function addMonths(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10);
}
function addDays(iso, n) { return new Date(Date.parse(iso) + n * 86400000).toISOString().slice(0, 10); }
function minDate(e) { return [e.nextVPE, e.nextCompteurVP].filter(Boolean).sort()[0] || ''; }

function safeDecode(s) { try { return decodeURIComponent(s); } catch { return s; } }
const normEmail = (v) => String(v ?? '').trim().toLowerCase();
function safeEqual(a, b) {
  const x = Buffer.from(String(a ?? '')), y = Buffer.from(String(b ?? ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
