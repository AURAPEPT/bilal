// Fonctions complémentaires : double authentification, mot de passe oublié (code par mail),
// photos et pièces jointes, certificats d'étalonnage, PDF, envoi par mail,
// rappels d'échéances et sauvegardes automatiques.
import crypto from 'node:crypto';
import express from 'express';
import QRCode from 'qrcode';
import { audit, getSetting, setSetting, tx } from './db.js';
import { hasRole, verifyPassword, createSession, destroySession, COOKIE, hashPassword, passwordProblem } from './auth.js';
import { newSecret, verifyTotp, otpauthUrl, newRecoveryCodes, hashRecovery, loadKey, seal, unseal } from './totp.js';
import { mailEnabled, sendMail, parseRecipients, mailLayout, escHtml, isEmail } from './mailer.js';
import { renderReportPdf, pdfEnabled } from './pdf.js';
import { runBackup, listBackups, zipBackup } from './backup.js';

const MAX_FILE = 10 * 1024 * 1024;
const MAX_FILES_PER_REPORT = 40;
const DOC_IDS = ['rapport', 'constat', 'grdf', 'for022', 'for119', 'grt', 'incert'];

// Type réel d'un fichier d'après ses premiers octets (on ne croit pas l'extension)
export function sniff(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  if (buf.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  return null;
}
const cleanName = (s, def) => String(s || def).replace(/[\u0000-\u001f\\/:*?"<>|]+/g, '_').slice(0, 150) || def;
const decodeName = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
const today = () => new Date().toISOString().slice(0, 10);
const addDays = (iso, n) => new Date(Date.parse(iso) + n * 86400000).toISOString().slice(0, 10);

export function createFeatures(ctx) {
  const { db, app, dataDir, log, fail, wrap, config, userById, canView, canEdit, parseReport } = ctx;
  const key = loadKey(dataDir);

  // =================== double authentification ===================
  const mfaPending = new Map(); // jeton -> { userId, at, tries }
  function startMfa(userId) {
    const t = crypto.randomBytes(24).toString('base64url');
    for (const [k, v] of mfaPending) if (v.at < Date.now() - 300000) mfaPending.delete(k);
    mfaPending.set(t, { userId, at: Date.now(), tries: 0 });
    return t;
  }
  // vérifie un code TOTP ou un code de secours ; met à jour l'anti-rejeu
  function checkSecondFactor(u, code) {
    if (!u.totp_secret) return false;
    const secret = unseal(key, u.totp_secret);
    const step = verifyTotp(secret, code, u.totp_last_step ?? null);
    if (step !== null) { db.prepare('UPDATE users SET totp_last_step = ? WHERE id = ?').run(step, u.id); return true; }
    const hashes = JSON.parse(u.totp_recovery || '[]');
    const h = hashRecovery(code);
    if (String(code || '').replace(/[^A-Fa-f0-9]/g, '').length === 10 && hashes.includes(h)) {
      db.prepare('UPDATE users SET totp_recovery = ? WHERE id = ?').run(JSON.stringify(hashes.filter((x) => x !== h)), u.id);
      audit(db, u.id, '2fa.recovery');
      return true;
    }
    return false;
  }

  // =================== mot de passe oublié : code à 6 chiffres envoyé par mail ===================
  // Sert aussi à la première connexion : l'administrateur crée le compte avec l'adresse mail,
  // l'utilisateur choisit lui-même son mot de passe. Seule l'empreinte du code est enregistrée.
  const RESET_MINUTES = 15;
  const RESET_TRIES = 5;
  // version test (site statique, sans mail) : le code est affiché à l'écran au lieu d'être envoyé
  const showCodeOnScreen = () => process.env.REPORT_DRESSER_VERSION_TEST === '1' && !mailEnabled();
  const resetHash = (userId, code) => crypto.createHmac('sha256', key).update(`reset|${userId}|${code}`).digest('base64url');
  const sameHash = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
  const userByEmail = (email) => db.prepare('SELECT * FROM users WHERE lower(email) = ? AND active = 1').get(email);
  const hits = new Map(); // clé -> heures des dernières demandes
  function tooMany(k, max, ms) {
    const now = Date.now();
    const list = (hits.get(k) || []).filter((x) => now - x < ms);
    const over = list.length >= max;
    if (!over) list.push(now);
    hits.set(k, list);
    if (hits.size > 10000) for (const [x, v] of hits) if (!v.some((y) => now - y < 3600000)) hits.delete(x);
    return over;
  }
  async function sendResetMail(u, code) {
    const site = (process.env.PUBLIC_URL || '').replace(/\/+$/, '');
    const subject = 'Report-dresser : votre code pour le mot de passe';
    const text = `Bonjour ${u.full_name},\n\nVotre code pour créer ou changer votre mot de passe Report-dresser : ${code}\n\n`
      + `Il est valable ${RESET_MINUTES} minutes et ne sert qu'une fois. Saisissez-le sur la page « Mot de passe oublié ? »${site ? ` (${site}/login)` : ''}.\n`
      + `Votre identifiant de connexion est votre adresse mail : ${u.email}\n\n`
      + "Si vous n'avez rien demandé, ignorez ce message : votre mot de passe actuel reste valable.";
    const html = mailLayout('Votre code Report-dresser', `<p>Bonjour ${escHtml(u.full_name)},</p>
<p>Voici votre code pour créer ou changer votre mot de passe Report-dresser :</p>
<p style="font-size:28px;font-weight:bold;letter-spacing:6px;font-family:Consolas,monospace;margin:18px 0">${escHtml(code)}</p>
<p>Il est valable <b>${RESET_MINUTES} minutes</b> et ne sert qu'une fois. Saisissez-le sur la page « Mot de passe oublié ? »${site ? ` de <a href="${escHtml(site)}/login">${escHtml(site)}</a>` : ''}.</p>
<p>Votre identifiant de connexion est votre adresse mail : <b>${escHtml(u.email)}</b></p>
<p style="color:#64748b">Si vous n'avez rien demandé, ignorez ce message : votre mot de passe actuel reste valable.</p>`);
    try {
      await sendMail({ to: [u.email], subject, text, html });
      logMail('mot-de-passe', null, [u.email], subject, 'envoye', null, u.id);
    } catch (e) {
      logMail('mot-de-passe', null, [u.email], subject, 'erreur', e.message, u.id);
      log.error?.(e);
    }
  }

  // =================== mails ===================
  function logMail(kind, reportId, to, subject, status, error, by) {
    db.prepare('INSERT INTO emails(kind, report_id, recipients, subject, status, error, sent_by) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(kind, reportId, to.join(', '), subject, status, error ? String(error).slice(0, 500) : null, by ?? null);
  }
  async function reportPdf(user, reportId, docs) {
    const base = process.env.INTERNAL_URL || app.locals.selfUrl;
    if (!base) throw new Error('Adresse interne du serveur inconnue (INTERNAL_URL).');
    // session temporaire de l'utilisateur pour que le navigateur interne voie la même chose que lui
    const s = createSession(db, user.id, 'interne');
    try {
      return await renderReportPdf({ baseUrl: base, cookieName: COOKIE, cookieValue: s.token, reportId, docs });
    } finally { destroySession(db, s.token); }
  }
  const pdfName = (r, docs) => `${docs.length === 1 ? docs[0].toUpperCase() : 'RAPPORT'} ${r.doc_number || 'brouillon-' + r.id}`.replace(/[\\/:*?"<>|]+/g, '_') + '.pdf';

  // =================== rappels d'échéances ===================
  function collectDue() {
    const o = config().options;
    const days = Math.max(7, Math.min(180, Number(o.reminderDays) || 60));
    const limit = addDays(today(), days);
    const adminUser = { role: 'admin', id: 0 };
    const items = [];
    for (const kind of ['dcvg', 'compteur']) {
      for (const e of ctx.equipmentRows(adminUser, kind, null)) {
        const last = db.prepare('SELECT technician_id FROM reports WHERE id = ?').get(e.lastReportId);
        if (kind === 'dcvg' && e.nextVPE && e.nextVPE <= limit) {
          items.push({ key: `vpe|${e.serial}|${e.nextVPE}`, type: 'VPE DCVG', serial: e.serial, label: `${e.fabricant || ''} ${e.ident || ''}`.trim(), client: e.client, site: e.site, due: e.nextVPE, tech: last?.technician_id });
        }
        if (kind === 'dcvg' && e.nextCompteurVP && e.nextCompteurVP <= limit) {
          items.push({ key: `vpc|${e.linked || e.serial}|${e.nextCompteurVP}`, type: 'VPE compteur', serial: e.linked || '', label: `associé au DCVG ${e.serial}`, client: e.client, site: e.site, due: e.nextCompteurVP, tech: last?.technician_id });
        }
      }
    }
    const certs = latestCertificates().filter((c) => c.valid_until <= addDays(today(), 45));
    for (const c of certs) items.push({ key: `cert|${c.id}|${c.valid_until}`, type: 'Étalon', serial: c.instrument, label: `${KIND_LABEL[c.kind] || c.kind} — certificat ${c.number || ''}`.trim(), client: '', site: '', due: c.valid_until });
    const fin = config().refs?.dateFinValidite;
    if (fin && fin <= addDays(today(), 45)) items.push({ key: `moyens|${fin}`, type: 'Moyens de mesure', serial: '', label: 'Date de fin de validité des moyens (Paramètres)', client: '', site: '', due: fin });
    const seen = new Set(db.prepare('SELECT key FROM reminders_sent').all().map((x) => x.key));
    return items.filter((i) => !seen.has(i.key)).sort((a, b) => a.due.localeCompare(b.due));
  }
  function reminderHtml(items) {
    const t = today();
    const rows = items.map((i) => `<tr><td style="padding:6px 8px;border-bottom:1px solid #e2e8f0"><b>${escHtml(i.type)}</b></td>
      <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;font-family:monospace">${escHtml(i.serial)}<br><span style="color:#64748b;font-family:Arial">${escHtml(i.label)}</span></td>
      <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0">${escHtml(i.client)}<br><span style="color:#64748b">${escHtml(i.site)}</span></td>
      <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;white-space:nowrap;color:${i.due < t ? '#c62828' : '#b45309'};font-weight:bold">${escHtml(i.due.split('-').reverse().join('/'))}${i.due < t ? ' (dépassée)' : ''}</td></tr>`).join('');
    const link = process.env.PUBLIC_URL ? `<p><a href="${escHtml(process.env.PUBLIC_URL.replace(/\/+$/, ''))}/appareils?due=1" style="color:#2d60a2">Voir les échéances dans Report-dresser</a></p>` : '';
    return mailLayout('Échéances à venir', `<p>Bonjour,</p><p>Les échéances suivantes arrivent bientôt :</p>
      <table cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;font-size:13px"><tr style="background:#f1f5fb"><th align="left" style="padding:6px 8px">Type</th><th align="left" style="padding:6px 8px">Appareil</th><th align="left" style="padding:6px 8px">Client / site</th><th align="left" style="padding:6px 8px">Échéance</th></tr>${rows}</table>${link}`);
  }
  async function runReminders({ force = false, by = null } = {}) {
    const o = config().options;
    if (!force && !o.remindersEnabled) return { sent: 0, skipped: 'désactivés' };
    if (!mailEnabled()) return { sent: 0, skipped: 'mail non configuré' };
    const items = collectDue();
    if (!items.length) return { sent: 0, items: 0 };
    const managers = db.prepare("SELECT email FROM users WHERE active = 1 AND role IN ('responsable','admin') AND email IS NOT NULL AND email <> ''").all().map((x) => x.email);
    let extra = [];
    try { extra = o.reminderRecipients ? parseRecipients(o.reminderRecipients) : []; } catch { extra = []; }
    const groups = [];
    const main = [...new Set([...managers, ...extra].map((x) => x.toLowerCase()))];
    if (main.length) groups.push({ to: main, items });
    if (o.reminderToTechnicians !== false) {
      const byTech = new Map();
      for (const i of items) if (i.tech) (byTech.get(i.tech) || byTech.set(i.tech, []).get(i.tech)).push(i);
      for (const [id, list] of byTech) {
        const u = userById(id);
        if (u?.active && u.email && !main.includes(u.email.toLowerCase())) groups.push({ to: [u.email.toLowerCase()], items: list });
      }
    }
    if (!groups.length) return { sent: 0, items: items.length, skipped: 'aucun destinataire avec adresse mail' };
    let sent = 0;
    for (const g of groups) {
      const subject = `Report-dresser — ${g.items.length} échéance(s) à venir`;
      try {
        await sendMail({ to: g.to, subject, html: reminderHtml(g.items), text: g.items.map((i) => `${i.due} ${i.type} ${i.serial} ${i.client}`).join('\n') });
        logMail('rappel', null, g.to, subject, 'envoye', null, by);
        sent++;
      } catch (e) { logMail('rappel', null, g.to, subject, 'erreur', e.message, by); log.error?.(e); }
    }
    if (sent) {
      const ins = db.prepare('INSERT OR IGNORE INTO reminders_sent(key) VALUES (?)');
      for (const i of items) ins.run(i.key);
    }
    return { sent, items: items.length };
  }

  // =================== certificats ===================
  const KIND_LABEL = { mano: 'Manomètre', baro: 'Baromètre', temp: 'Thermomètre', autre: 'Autre étalon' };
  function latestCertificates() {
    return db.prepare(`SELECT c.id, c.kind, c.instrument, c.number, c.lab, c.calibrated_on, c.valid_until FROM certificates c
      WHERE c.id = (SELECT c2.id FROM certificates c2 WHERE c2.kind = c.kind AND c2.instrument = c.instrument ORDER BY c2.valid_until DESC, c2.id DESC LIMIT 1)`).all();
  }

  // =================== tâches planifiées ===================
  function startScheduler() {
    const backupHour = Number(process.env.BACKUP_HOUR ?? 2);
    const reminderHour = Number(process.env.REMINDER_HOUR ?? 7);
    const tick = async () => {
      const now = new Date();
      const d = today();
      try {
        if (process.env.BACKUP_DISABLED !== '1' && now.getHours() >= backupHour && getSetting(db, 'lastAutoBackup') !== d) {
          setSetting(db, 'lastAutoBackup', d);
          const m = runBackup(db, dataDir, { reason: 'auto' });
          log.info?.(`Sauvegarde ${m.name} : test de restauration ${m.restoreTest}`);
          if (m.restoreTest !== 'ok') audit(db, null, 'backup.fail', null, m);
        }
        if (now.getHours() >= reminderHour && getSetting(db, 'lastReminderRun') !== d) {
          setSetting(db, 'lastReminderRun', d);
          const r = await runReminders();
          if (r.sent) audit(db, null, 'reminders.sent', null, r);
        }
      } catch (e) { log.error?.(e); }
    };
    const t = setInterval(tick, 10 * 60000);
    t.unref?.();
    setTimeout(tick, 5000).unref?.();
    return () => clearInterval(t);
  }

  // =================== routes publiques ===================
  function registerPublic(api) {
    api.post('/login/mfa', (req, res) => {
      const { mfaToken, code } = req.body || {};
      const p = mfaPending.get(String(mfaToken || ''));
      if (!p || p.at < Date.now() - 300000) { mfaPending.delete(String(mfaToken || '')); return fail(res, 401, 'Délai dépassé : reconnectez-vous.', { restart: true }); }
      const u = userById(p.userId);
      if (!u || !u.active) return fail(res, 401, 'Compte indisponible.', { restart: true });
      if (!checkSecondFactor(u, code)) {
        p.tries++;
        audit(db, u.id, 'login.fail', null, { step: '2fa', ip: req.ip });
        if (p.tries >= 5) { mfaPending.delete(String(mfaToken)); return fail(res, 401, 'Trop de codes erronés : reconnectez-vous.', { restart: true }); }
        return fail(res, 401, 'Code incorrect.');
      }
      mfaPending.delete(String(mfaToken));
      ctx.openSession(req, res, userById(u.id), 'password');
    });

    // 1) demande d'un code : même réponse que l'adresse existe ou non
    api.post('/password/forgot', (req, res) => {
      const email = String(req.body?.email || '').trim().toLowerCase();
      if (!isEmail(email)) return fail(res, 400, 'Adresse mail invalide.');
      if (!mailEnabled() && !showCodeOnScreen()) {
        return fail(res, 503, "L'envoi de mails n'est pas encore configuré sur le serveur : demandez à un administrateur.");
      }
      if (tooMany(`ip|${req.ip}`, 30, 3600000) || tooMany(`mail|${email}`, 5, 3600000)) return fail(res, 429, 'Trop de demandes : réessayez dans une heure.');
      if (tooMany(`mail1|${email}`, 1, 60000)) return fail(res, 429, "Un code vient d'être envoyé : attendez une minute avant d'en demander un autre.");
      const out = { ok: true, minutes: RESET_MINUTES };
      const u = userByEmail(email);
      if (u) {
        const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
        tx(db, () => {
          db.prepare("DELETE FROM password_resets WHERE created_at < datetime('now', '-1 day')").run();
          db.prepare('UPDATE password_resets SET used = 1 WHERE user_id = ? AND used = 0').run(u.id);
          db.prepare('INSERT INTO password_resets(user_id, code_hash, expires_at) VALUES (?, ?, ?)')
            .run(u.id, resetHash(u.id, code), new Date(Date.now() + RESET_MINUTES * 60000).toISOString());
        });
        audit(db, u.id, 'password.forgot', null, { ip: req.ip });
        if (showCodeOnScreen()) out.testCode = code;
        // envoi en arrière-plan : la réponse ne dépend pas de l'existence du compte
        else sendResetMail(u, code).catch((e) => log.error?.(e));
      } else {
        audit(db, null, 'password.forgot', null, { email: email.slice(0, 120), unknown: true, ip: req.ip });
        if (showCodeOnScreen()) out.testUnknown = true;
      }
      res.json(out);
    });
    // 2) code + nouveau mot de passe
    api.post('/password/reset', (req, res) => {
      const email = String(req.body?.email || '').trim().toLowerCase();
      const code = String(req.body?.code || '').replace(/\D/g, '');
      const pw = req.body?.password;
      if (tooMany(`reset|${req.ip}`, 30, 3600000)) return fail(res, 429, 'Trop d’essais : réessayez dans une heure.');
      const problem = passwordProblem(pw);
      if (problem) return fail(res, 400, problem);
      const BAD = 'Code incorrect ou expiré. Vérifiez le dernier mail reçu ou demandez un nouveau code.';
      const u = isEmail(email) ? userByEmail(email) : null;
      const r = u && db.prepare('SELECT * FROM password_resets WHERE user_id = ? AND used = 0 ORDER BY id DESC LIMIT 1').get(u.id);
      if (!r || r.expires_at < new Date().toISOString()) return fail(res, 400, BAD);
      if (code.length !== 6 || !sameHash(resetHash(u.id, code), r.code_hash)) {
        const tries = r.tries + 1;
        // au 5e code faux, le code est annulé : il faut en demander un nouveau
        db.prepare('UPDATE password_resets SET tries = ?, used = ? WHERE id = ?').run(tries, tries >= RESET_TRIES ? 1 : 0, r.id);
        audit(db, u.id, 'password.reset.fail', null, { ip: req.ip });
        return fail(res, 400, BAD);
      }
      tx(db, () => {
        db.prepare('UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?').run(hashPassword(pw), u.id);
        db.prepare('UPDATE password_resets SET used = 1 WHERE user_id = ?').run(u.id);
        // les sessions ouvertes ailleurs sont fermées
        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(u.id);
      });
      audit(db, u.id, 'password.reset', null, { ip: req.ip });
      res.json({ ok: true });
    });
  }

  // =================== routes connectées ===================
  function registerAuthed(api) {
    // ---- double authentification (profil) ----
    api.get('/me/2fa/setup', wrap(async (req, res) => {
      if (req.user.totp_enabled) return fail(res, 409, 'La double authentification est déjà active.');
      const secret = newSecret();
      db.prepare('UPDATE users SET totp_secret = ? WHERE id = ?').run(seal(key, secret), req.user.id);
      const url = otpauthUrl(secret, req.user.username);
      const qr = await QRCode.toDataURL(url, { margin: 1, width: 220, color: { dark: '#0f172a', light: '#ffffff' } });
      res.json({ secret: secret.match(/.{1,4}/g).join(' '), otpauth: url, qr });
    }));
    api.post('/me/2fa/enable', (req, res) => {
      const u = userById(req.user.id);
      if (u.totp_enabled) return fail(res, 409, 'Déjà active.');
      if (!u.totp_secret) return fail(res, 400, 'Recommencez la configuration.');
      const step = verifyTotp(unseal(key, u.totp_secret), req.body?.code, null);
      if (step === null) return fail(res, 400, 'Code incorrect : vérifiez l\'heure du téléphone et réessayez.');
      const { codes, hashes } = newRecoveryCodes();
      db.prepare('UPDATE users SET totp_enabled = 1, totp_last_step = ?, totp_recovery = ? WHERE id = ?').run(step, JSON.stringify(hashes), u.id);
      audit(db, u.id, '2fa.enable');
      res.json({ ok: true, recoveryCodes: codes });
    });
    api.post('/me/2fa/disable', (req, res) => {
      const u = userById(req.user.id);
      const pol = config().options.require2fa || 'aucun';
      if (pol === 'tous' || (pol === 'responsables' && hasRole(u, 'responsable'))) return fail(res, 403, 'La double authentification est obligatoire pour votre compte.');
      if (!verifyPassword(String(req.body?.password || ''), u.password_hash)) return fail(res, 400, 'Mot de passe incorrect.');
      if (u.totp_enabled && !checkSecondFactor(u, req.body?.code)) return fail(res, 400, 'Code incorrect.');
      db.prepare('UPDATE users SET totp_enabled = 0, totp_secret = NULL, totp_recovery = NULL, totp_last_step = NULL WHERE id = ?').run(u.id);
      audit(db, u.id, '2fa.disable');
      res.json({ ok: true });
    });

    // ---- photos et pièces jointes ----
    const loadReport = (req, res) => {
      const r = parseReport(db.prepare('SELECT * FROM reports WHERE id = ?').get(+req.params.id));
      if (!r || !canView(req.user, r)) { fail(res, 404, 'Rapport introuvable.'); return null; }
      return r;
    };
    const canAttach = (u, r) => canEdit(u, r) || (hasRole(u, 'responsable') && r.status !== 'annule');
    api.get('/reports/:id/attachments', (req, res) => {
      const r = loadReport(req, res);
      if (!r) return;
      res.json(db.prepare(`SELECT a.id, a.name, a.mime, a.size, a.caption, a.created_at, u.full_name author FROM attachments a
        LEFT JOIN users u ON u.id = a.created_by WHERE a.report_id = ? ORDER BY a.id`).all(r.id));
    });
    api.post('/reports/:id/attachments', express.raw({ type: () => true, limit: MAX_FILE }), (req, res) => {
      const r = loadReport(req, res);
      if (!r) return;
      if (!canAttach(req.user, r)) return fail(res, 403, 'Ce rapport est validé : seul un responsable peut y ajouter des pièces.');
      const buf = req.body;
      if (!Buffer.isBuffer(buf) || !buf.length) return fail(res, 400, 'Fichier vide.');
      const mime = sniff(buf);
      if (!mime) return fail(res, 415, 'Format non accepté : photos JPEG, PNG, WebP ou documents PDF.');
      const n = db.prepare('SELECT COUNT(*) n FROM attachments WHERE report_id = ?').get(r.id).n;
      if (n >= MAX_FILES_PER_REPORT) return fail(res, 400, `${MAX_FILES_PER_REPORT} pièces jointes au maximum par rapport.`);
      const name = cleanName(decodeName(req.get('X-File-Name') || ''), mime === 'application/pdf' ? 'document.pdf' : 'photo.jpg');
      const caption = String(decodeName(req.get('X-Caption') || '')).slice(0, 300) || null;
      const info = db.prepare('INSERT INTO attachments(report_id, name, mime, size, caption, data, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(r.id, name, mime, buf.length, caption, buf, req.user.id);
      audit(db, req.user.id, 'attachment.add', r.id, { name, size: buf.length });
      res.json({ id: Number(info.lastInsertRowid) });
    });
    const loadAttachment = (req, res) => {
      const a = db.prepare('SELECT * FROM attachments WHERE id = ?').get(+req.params.aid);
      const r = a && parseReport(db.prepare('SELECT * FROM reports WHERE id = ?').get(a.report_id));
      if (!a || !r || !canView(req.user, r)) { fail(res, 404, 'Pièce jointe introuvable.'); return null; }
      return { a, r };
    };
    api.get('/attachments/:aid', (req, res) => {
      const x = loadAttachment(req, res);
      if (!x) return;
      res.setHeader('Content-Type', x.a.mime);
      res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox");
      const disp = req.query.download === '1' || x.a.mime === 'application/pdf' && req.query.inline !== '1' ? 'attachment' : 'inline';
      res.setHeader('Content-Disposition', `${disp}; filename*=UTF-8''${encodeURIComponent(x.a.name)}`);
      res.end(x.a.data);
    });
    api.put('/attachments/:aid', (req, res) => {
      const x = loadAttachment(req, res);
      if (!x) return;
      if (!canAttach(req.user, x.r)) return fail(res, 403, 'Modification non autorisée.');
      db.prepare('UPDATE attachments SET caption = ? WHERE id = ?').run(String(req.body?.caption || '').slice(0, 300) || null, x.a.id);
      res.json({ ok: true });
    });
    api.delete('/attachments/:aid', (req, res) => {
      const x = loadAttachment(req, res);
      if (!x) return;
      if (!canAttach(req.user, x.r)) return fail(res, 403, 'Suppression non autorisée.');
      db.prepare('DELETE FROM attachments WHERE id = ?').run(x.a.id);
      audit(db, req.user.id, 'attachment.delete', x.r.id, { name: x.a.name });
      res.json({ ok: true });
    });

    // ---- PDF et envoi par mail ----
    const parseDocs = (v) => {
      const d = String(v || 'rapport').split(',').map((s) => s.trim()).filter((s) => DOC_IDS.includes(s));
      return d.length ? [...new Set(d)] : ['rapport'];
    };
    api.get('/reports/:id/pdf', wrap(async (req, res) => {
      const r = loadReport(req, res);
      if (!r) return;
      const docs = parseDocs(req.query.docs);
      const buf = await reportPdf(req.user, r.id, docs);
      audit(db, req.user.id, 'report.pdf', r.id, { docs });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(pdfName(r, docs))}`);
      res.send(buf);
    }));
    const clientKey = (r) => String(r.inputs.C3 || '').trim().toUpperCase();
    api.get('/reports/:id/email-defaults', (req, res) => {
      const r = loadReport(req, res);
      if (!r) return;
      const book = getSetting(db, 'clientEmails', {});
      const sent = db.prepare("SELECT recipients, subject, status, sent_at FROM emails WHERE report_id = ? ORDER BY id DESC LIMIT 10").all(r.id);
      res.json({ to: book[clientKey(r)] || [], history: sent, enabled: mailEnabled() && pdfEnabled() });
    });
    api.post('/reports/:id/email', wrap(async (req, res) => {
      const r = loadReport(req, res);
      if (!r) return;
      if (r.status !== 'valide') return fail(res, 400, 'Seul un rapport validé peut être envoyé.');
      if (!mailEnabled()) return fail(res, 409, "L'envoi de mails n'est pas configuré sur le serveur.");
      const recent = db.prepare("SELECT COUNT(*) n FROM emails WHERE sent_by = ? AND kind = 'rapport' AND sent_at > datetime('now', '-1 hour')").get(req.user.id).n;
      if (recent >= 30) return fail(res, 429, "Limite d'envois atteinte (30 par heure). Réessayez plus tard.");
      let to;
      try { to = parseRecipients(req.body?.to); } catch (e) { return fail(res, 400, e.message); }
      const docs = parseDocs((req.body?.docs || []).join?.(',') ?? req.body?.docs);
      const message = String(req.body?.message || '').slice(0, 4000);
      const pdf = await reportPdf(req.user, r.id, docs);
      const sender = userById(req.user.id);
      const subject = `Rapport de vérification ${r.doc_number} — ${r.inputs.C3 || ''}`.trim();
      const html = mailLayout('Rapport de vérification', `<p>Bonjour,</p>
        ${message ? `<p>${escHtml(message).replace(/\n/g, '<br>')}</p>` : '<p>Veuillez trouver ci-joint le rapport de vérification.</p>'}
        <table cellpadding="0" cellspacing="0" style="font-size:13px;margin:12px 0"><tr><td style="color:#64748b;padding:2px 12px 2px 0">N° de rapport</td><td><b>${escHtml(r.doc_number)}</b></td></tr>
        <tr><td style="color:#64748b;padding:2px 12px 2px 0">Lieu</td><td>${escHtml(r.inputs.C6 || '')}</td></tr>
        <tr><td style="color:#64748b;padding:2px 12px 2px 0">Appareil</td><td>${escHtml(`${r.inputs.C31 || ''} ${r.inputs.C30 || ''} n° ${r.inputs.C32 || ''}`)}</td></tr>
        <tr><td style="color:#64748b;padding:2px 12px 2px 0">Date</td><td>${escHtml(String(r.inputs.C7 || '').split('-').reverse().join('/'))}</td></tr>
        <tr><td style="color:#64748b;padding:2px 12px 2px 0">Résultat</td><td><b style="color:${r.sanction === 'RECONNU CONFORME' ? '#0f8a4b' : '#c62828'}">${escHtml(r.sanction || '')}</b></td></tr></table>
        <p>Cordialement,<br>${escHtml(sender.full_name)}${sender.phone ? '<br>' + escHtml(sender.phone) : ''}</p>`);
      try {
        await sendMail({ to, subject, html, text: `${message || 'Veuillez trouver ci-joint le rapport de vérification.'}\n\n${r.doc_number}`, attachments: [{ filename: pdfName(r, docs), content: pdf, contentType: 'application/pdf' }], replyTo: sender.email || undefined });
      } catch (e) {
        logMail('rapport', r.id, to, subject, 'erreur', e.message, req.user.id);
        return fail(res, 502, `Échec de l'envoi : ${e.message}`);
      }
      logMail('rapport', r.id, to, subject, 'envoye', null, req.user.id);
      const book = getSetting(db, 'clientEmails', {});
      if (clientKey(r)) { book[clientKey(r)] = to; setSetting(db, 'clientEmails', book, req.user.id); }
      audit(db, req.user.id, 'report.email', r.id, { to });
      res.json({ ok: true, to });
    }));

    // ---- étalons (lecture) ----
    api.get('/certificates', (req, res) => {
      const rows = db.prepare(`SELECT c.id, c.kind, c.instrument, c.number, c.lab, c.calibrated_on, c.valid_until, c.notes, c.file_name, c.created_at, u.full_name author
        FROM certificates c LEFT JOIN users u ON u.id = c.created_by ORDER BY c.valid_until DESC, c.id DESC`).all();
      const latest = new Set(latestCertificates().map((c) => c.id));
      res.json(rows.map((c) => ({ ...c, current: latest.has(c.id) })));
    });
    api.get('/certificates/:cid/file', (req, res) => {
      const c = db.prepare('SELECT file_name, file_mime, file_data FROM certificates WHERE id = ?').get(+req.params.cid);
      if (!c || !c.file_data) return fail(res, 404, 'Aucun fichier.');
      res.setHeader('Content-Type', c.file_mime);
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
      res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(c.file_name)}`);
      res.end(c.file_data);
    });
  }

  // =================== routes d'administration ===================
  function registerAdmin(admin) {
    admin.post('/users/:id/reset-2fa', (req, res) => {
      const u = userById(+req.params.id);
      if (!u) return fail(res, 404, 'Utilisateur introuvable.');
      db.prepare('UPDATE users SET totp_enabled = 0, totp_secret = NULL, totp_recovery = NULL, totp_last_step = NULL WHERE id = ?').run(u.id);
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(u.id);
      audit(db, req.user.id, '2fa.reset', null, { id: u.id });
      res.json({ ok: true });
    });

    const certBody = (b) => {
      const kind = ['mano', 'baro', 'temp', 'autre'].includes(b?.kind) ? b.kind : null;
      const iso = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : null);
      if (!kind || !String(b.instrument || '').trim() || !iso(b.calibrated_on) || !iso(b.valid_until)) return null;
      return { kind, instrument: String(b.instrument).trim().slice(0, 120), number: String(b.number || '').slice(0, 120) || null, lab: String(b.lab || '').slice(0, 120) || null,
        calibrated_on: iso(b.calibrated_on), valid_until: iso(b.valid_until), notes: String(b.notes || '').slice(0, 2000) || null };
    };
    admin.post('/certificates', (req, res) => {
      const c = certBody(req.body);
      if (!c) return fail(res, 400, 'Type, étalon, date d\'étalonnage et date d\'échéance sont obligatoires.');
      if (c.valid_until < c.calibrated_on) return fail(res, 400, "L'échéance doit suivre la date d'étalonnage.");
      const info = db.prepare(`INSERT INTO certificates(kind, instrument, number, lab, calibrated_on, valid_until, notes, created_by)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(c.kind, c.instrument, c.number, c.lab, c.calibrated_on, c.valid_until, c.notes, req.user.id);
      // mise à jour facultative des références utilisées dans les nouveaux rapports
      if (req.body.updateRefs && c.kind !== 'autre') {
        const refs = config().refs;
        if (refs?.[c.kind]) { refs[c.kind].ref = c.instrument; refs[c.kind].date = c.calibrated_on; setSetting(db, 'refs', refs, req.user.id); }
      }
      audit(db, req.user.id, 'certificate.add', null, { kind: c.kind, instrument: c.instrument });
      res.json({ id: Number(info.lastInsertRowid) });
    });
    admin.put('/certificates/:cid/file', express.raw({ type: () => true, limit: MAX_FILE }), (req, res) => {
      const c = db.prepare('SELECT id FROM certificates WHERE id = ?').get(+req.params.cid);
      if (!c) return fail(res, 404, 'Certificat introuvable.');
      const mime = Buffer.isBuffer(req.body) ? sniff(req.body) : null;
      if (!mime) return fail(res, 415, 'Fichier PDF ou image attendu.');
      const name = cleanName(decodeName(req.get('X-File-Name') || ''), 'certificat.pdf');
      db.prepare('UPDATE certificates SET file_name = ?, file_mime = ?, file_data = ? WHERE id = ?').run(name, mime, req.body, c.id);
      res.json({ ok: true });
    });
    admin.delete('/certificates/:cid', (req, res) => {
      db.prepare('DELETE FROM certificates WHERE id = ?').run(+req.params.cid);
      audit(db, req.user.id, 'certificate.delete', null, { id: +req.params.cid });
      res.json({ ok: true });
    });

    // ---- mails et rappels ----
    admin.get('/mail', (req, res) => {
      res.json({
        enabled: mailEnabled(), pdf: pdfEnabled(), from: process.env.MAIL_FROM || null,
        due: collectDue().slice(0, 100),
        history: db.prepare(`SELECT e.*, u.full_name sender FROM emails e LEFT JOIN users u ON u.id = e.sent_by ORDER BY e.id DESC LIMIT 100`).all(),
      });
    });
    admin.post('/mail/test', wrap(async (req, res) => {
      let to;
      try { to = parseRecipients(req.body?.to); } catch (e) { return fail(res, 400, e.message); }
      try {
        await sendMail({ to, subject: 'Report-dresser — mail de test', html: mailLayout('Mail de test', '<p>La configuration de l\'envoi de mails fonctionne.</p>'), text: 'La configuration fonctionne.' });
      } catch (e) { logMail('test', null, to, 'Mail de test', 'erreur', e.message, req.user.id); return fail(res, 502, e.message); }
      logMail('test', null, to, 'Mail de test', 'envoye', null, req.user.id);
      res.json({ ok: true });
    }));
    admin.post('/reminders/run', wrap(async (req, res) => {
      const r = await runReminders({ force: true, by: req.user.id });
      audit(db, req.user.id, 'reminders.run', null, r);
      res.json(r);
    }));

    // ---- sauvegardes ----
    admin.get('/backups', (req, res) => res.json({ backups: listBackups(dataDir), dir: process.env.BACKUP_DIR ? 'BACKUP_DIR' : 'data/backups', keep: Number(process.env.BACKUP_KEEP || 14), hour: Number(process.env.BACKUP_HOUR ?? 2) }));
    admin.post('/backups', (req, res) => {
      const m = runBackup(db, dataDir, { reason: 'manuel' });
      audit(db, req.user.id, 'backup.run', null, { name: m.name, test: m.restoreTest });
      res.json(m);
    });
    admin.get('/backups/:name', wrap(async (req, res) => {
      let buf;
      try { buf = await zipBackup(dataDir, req.params.name); } catch (e) { return fail(res, 404, e.message); }
      audit(db, req.user.id, 'backup.download', null, { name: req.params.name });
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="report-dresser-${req.params.name}.zip"`);
      res.send(buf);
    }));
  }

  const capabilities = () => ({ mail: mailEnabled(), pdf: pdfEnabled() });
  const certAlerts = () => latestCertificates().filter((c) => c.valid_until <= addDays(today(), 45)).map((c) => ({ ...c, label: KIND_LABEL[c.kind] }));

  return {
    startMfa, registerPublic, registerAuthed, registerAdmin, capabilities, certAlerts,
    jobs: { startScheduler, runReminders, runBackup: () => runBackup(db, dataDir, { reason: 'manuel' }) },
  };
}
