// Fonctions complémentaires : double authentification, comptes créés par adresse
// mail et mot de passe choisi avec un code reçu par mail, pièces jointes, étalons,
// sauvegarde + test de restauration, envoi par mail (transport simulé), PDF et rappels.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/app.js';
import { totpAt, currentStep, verifyTotp, base32Encode, seal, unseal } from '../server/totp.js';
import { sentForTests } from '../server/mailer.js';
import { listBackups, restoreBackup, backupRoot } from '../server/backup.js';
import { pdfEnabled, closePdf } from '../server/pdf.js';

const tpl = process.env.REPORT_DRESSER_TEMPLATE || path.resolve('data/template.xlsm');
const hasTpl = fs.existsSync(tpl);

function client(base) {
  let cookie = '', csrf = '';
  const call = async (method, url, body, headers = {}) => {
    const h = { ...headers };
    if (cookie) h.Cookie = cookie;
    if (csrf && method !== 'GET') h['X-CSRF-Token'] = csrf;
    let payload;
    if (Buffer.isBuffer(body)) { payload = body; h['Content-Type'] = 'application/octet-stream'; }
    else if (body !== undefined) { payload = JSON.stringify(body); h['Content-Type'] = 'application/json'; }
    const res = await fetch(base + url, { method, headers: h, body: payload, redirect: 'manual' });
    const sc = res.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0];
    const ct = res.headers.get('content-type') || '';
    const data = ct.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer());
    return { status: res.status, data, headers: res.headers };
  };
  return {
    get: (u) => call('GET', u), post: (u, b, h) => call('POST', u, b ?? {}, h), put: (u, b, h) => call('PUT', u, b, h), del: (u) => call('DELETE', u),
    async login(username, password) {
      const r = await call('POST', '/api/login', { username, password });
      if (r.status === 200 && r.data.csrf) csrf = r.data.csrf;
      return r;
    },
    async refresh() { const r = await call('GET', '/api/me'); csrf = r.data.csrf || ''; return r; },
    setCsrf: (t) => { csrf = t; },
  };
}

async function listen(app) {
  const server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}

const INPUTS = {
  B11: 'Mise En Service', C3: 'CLIENT TEST', C4: '1 rue du Test', C5: '95', C6: 'Poste de test', C7: '2026-12-04', C8: 'DETENTEUR', C9: 'TEST', C10: 'V1',
  C29: 'PT', C30: 'CORUS EVO+', C31: 'ITRON', C32: '2346104189', C35: 'NATUREL', C33: '273.15', C34: '1.01325', C36: '1', C92: '1', C37: '1', C63: '1',
  C57: 'G65', C59: 'CPT-001', C76: '1.2533', C77: '1.3596', C78: '1.362', C79: '19.24', C80: '1', C89: '12',
  C85: '1.033', C96: '2355', C97: '3355', C98: '1001', C99: '2252', X146: '0.329', X161: '19.24',
  C15: '2026-12-01', C16: 'MID', C17: 'OUI', C19: 'OUI', C20: 'OUI', C39: '0,8/20', C53: '0,8/20',
  C105: 'CONFORME', C106: 'CONFORME', C107: 'CONFORME', C108: 'CONFORME',
};
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000100e221bc330000000049454e44ae426082', 'hex');

test('TOTP : vecteurs RFC 6238 et anti-rejeu', () => {
  const secret = base32Encode(Buffer.from('12345678901234567890'));
  assert.equal(totpAt(secret, Math.floor(59 / 30)), '287082');
  assert.equal(totpAt(secret, Math.floor(1111111109 / 30)), '081804');
  const s = currentStep();
  const code = totpAt(secret, s);
  assert.equal(verifyTotp(secret, code, null), s);
  assert.equal(verifyTotp(secret, code, s), null, 'un code déjà utilisé est refusé');
  assert.equal(verifyTotp(secret, 'abcdef', null), null);
  const key = crypto.randomBytes(32);
  assert.equal(unseal(key, seal(key, 'secret')), 'secret');
  assert.throws(() => unseal(crypto.randomBytes(32), seal(key, 'secret')));
});

test('Sécurité et services : 2FA, comptes et codes par mail, pièces jointes, étalons, sauvegarde, mail, PDF, rappels', async (t) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rd-feat-'));
  const env = { SMTP_URL: 'json', MAIL_FROM: 'Report-dresser <rapports@exemple.fr>', BACKUP_KEEP: '3' };
  const saved = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]]));
  Object.assign(process.env, env);
  const errors = [];
  const { app, setupToken, db } = createApp({ dataDir, log: { error: (e) => errors.push(e) } });
  const { server, base } = await listen(app);
  process.env.PUBLIC_URL = base;
  app.locals.selfUrl = base;
  t.after(async () => {
    await closePdf();
    server.close(); db.close();
    for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    delete process.env.PUBLIC_URL;
    fs.rmSync(dataDir, { recursive: true, force: true });
  });

  const admin = client(base);
  await admin.post('/api/setup', { token: setupToken, email: 'admin@exemple.fr', password: 'Motdepasse123', fullName: 'Admin Test', code: 'A.TEST' });
  assert.equal((await admin.login('admin@exemple.fr', 'Motdepasse123')).status, 200);
  assert.equal((await admin.get('/api/setup')).data.sso, undefined, 'plus de connexion Microsoft');
  assert.equal((await admin.get('/api/auth/oidc/start')).status, 404);
  // code reçu par mail (l'envoi se fait en arrière-plan)
  async function codeFor(email) {
    for (let i = 0; i < 100 && !sentForTests.some((m) => m.to === email); i++) await new Promise((r) => setTimeout(r, 20));
    const m = sentForTests.filter((x) => x.to === email).at(-1);
    assert.ok(m, `code envoyé à ${email}`);
    const code = m.text.match(/: (\d{6})\n/)[1];
    assert.ok(m.html.includes(code) && m.text.includes(`adresse mail : ${email}`));
    return code;
  }
  const other = (code) => (code === '000000' ? '111111' : '000000');

  // ---------- double authentification ----------
  const setup = await admin.get('/api/me/2fa/setup');
  assert.equal(setup.status, 200);
  assert.match(setup.data.qr, /^data:image\/png;base64,/);
  const secret = setup.data.secret.replace(/\s/g, '');
  const stored = db.prepare('SELECT totp_secret FROM users WHERE username = ?').get('admin@exemple.fr').totp_secret;
  assert.ok(stored.startsWith('v1.') && !stored.includes(secret), 'secret chiffré en base');
  assert.equal((await admin.post('/api/me/2fa/enable', { code: '000000' })).status, 400);
  const step = currentStep();
  const en = await admin.post('/api/me/2fa/enable', { code: totpAt(secret, step) });
  assert.equal(en.status, 200);
  assert.equal(en.data.recoveryCodes.length, 8);

  const a2 = client(base);
  const l1 = await a2.login('admin@exemple.fr', 'Motdepasse123');
  assert.equal(l1.data.mfaRequired, true, 'le mot de passe seul ne suffit plus');
  assert.equal(l1.data.user, undefined);
  assert.equal((await a2.get('/api/me')).data.user, null, 'aucune session avant le 2e facteur');
  assert.equal((await a2.post('/api/login/mfa', { mfaToken: l1.data.mfaToken, code: totpAt(secret, step) })).status, 401, 'code déjà utilisé : refusé');
  const okRec = await a2.post('/api/login/mfa', { mfaToken: l1.data.mfaToken, code: en.data.recoveryCodes[0].toLowerCase() });
  assert.equal(okRec.status, 200, 'code de secours accepté');
  const l2 = await a2.login('admin@exemple.fr', 'Motdepasse123');
  assert.equal((await a2.post('/api/login/mfa', { mfaToken: l2.data.mfaToken, code: en.data.recoveryCodes[0] })).status, 401, 'code de secours à usage unique');
  for (let i = 0; i < 4; i++) await a2.post('/api/login/mfa', { mfaToken: l2.data.mfaToken, code: '111111' });
  assert.equal((await a2.post('/api/login/mfa', { mfaToken: l2.data.mfaToken, code: en.data.recoveryCodes[1] })).data.restart, true, 'jeton invalidé après 5 échecs');

  // ---------- compte créé avec l'adresse mail, mot de passe choisi avec un code reçu par mail ----------
  await admin.refresh();
  sentForTests.length = 0;
  const resp = await admin.post('/api/admin/users', { email: 'resp@exemple.fr', fullName: 'Resp Test', code: 'R.TEST', role: 'responsable' });
  assert.equal(resp.status, 200);
  assert.equal((await admin.get('/api/admin/users')).data.find((u) => u.id === resp.data.id).hasPassword, false, 'compte en attente');
  const r1 = client(base);
  assert.equal((await r1.login('resp@exemple.fr', 'Personnel1234')).status, 401, 'pas encore de mot de passe');
  assert.equal((await r1.post('/api/password/forgot', { email: 'pas-une-adresse' })).status, 400);
  const unknown = await r1.post('/api/password/forgot', { email: 'inconnu@exemple.fr' });
  assert.equal(unknown.status, 200, 'même réponse pour une adresse inconnue');
  assert.deepEqual(Object.keys(unknown.data).sort(), ['minutes', 'ok']);
  const fr = await r1.post('/api/password/forgot', { email: ' Resp@Exemple.fr ' });
  assert.deepEqual(Object.keys(fr.data).sort(), ['minutes', 'ok'], 'le code ne transite que par mail');
  const code1 = await codeFor('resp@exemple.fr');
  assert.ok(!sentForTests.some((m) => m.to === 'inconnu@exemple.fr'));
  assert.ok(!JSON.stringify(db.prepare('SELECT * FROM password_resets').all()).includes(code1), 'seule l\'empreinte du code est gardée');
  assert.equal((await r1.post('/api/password/forgot', { email: 'resp@exemple.fr' })).status, 429, 'un code par minute au plus');
  const reset = (c, email, code, password = 'Personnel1234') => c.post('/api/password/reset', { email, code, password });
  assert.equal((await reset(r1, 'resp@exemple.fr', code1, 'court')).status, 400, 'règles du mot de passe');
  assert.equal((await reset(r1, 'resp@exemple.fr', other(code1))).status, 400, 'code faux');
  assert.equal((await reset(r1, 'inconnu@exemple.fr', code1)).status, 400, 'code lié au compte');
  assert.equal((await reset(r1, 'resp@exemple.fr', `${code1.slice(0, 3)} ${code1.slice(3)}`)).status, 200, 'espace toléré dans le code');
  assert.equal((await reset(r1, 'resp@exemple.fr', code1, 'Autre12345678')).status, 400, 'code à usage unique');
  assert.equal((await r1.login('resp@exemple.fr', 'Personnel1234')).status, 200);
  assert.equal((await r1.refresh()).data.user.mustChangePassword, false);
  assert.ok((await admin.get('/api/admin/audit')).data.some((x) => x.action === 'password.reset'));

  // politique : 2FA obligatoire pour les responsables
  assert.equal((await admin.put('/api/admin/options', { require2fa: 'responsables' })).status, 200);
  const me = await r1.refresh();
  assert.equal(me.data.user.needs2fa, true);
  const blocked = await r1.get('/api/reports');
  assert.equal(blocked.status, 403);
  assert.equal(blocked.data.needs2fa, true);
  assert.equal((await r1.get('/api/me/2fa/setup')).status, 200, 'la configuration reste accessible');
  await admin.put('/api/admin/options', { require2fa: 'aucun' });
  assert.equal((await r1.get('/api/reports')).status, 200);
  // réinitialisation par un admin
  assert.equal((await admin.post(`/api/admin/users/${resp.data.id}/reset-2fa`)).status, 200);

  // ---------- code expiré, code annulé après 5 erreurs, changement d'adresse ----------
  const tech = await admin.post('/api/admin/users', { email: 'Tech@Exemple.fr', fullName: 'Tech Test', code: 'T.TEST', role: 'technicien' });
  assert.equal(tech.status, 200);
  assert.equal((await admin.post('/api/admin/users', { email: 'tech@exemple.fr', fullName: 'Doublon', code: 'D', role: 'technicien' })).status, 409, 'adresse déjà utilisée');
  const s1 = client(base);
  await s1.post('/api/password/forgot', { email: 'tech@exemple.fr' });
  const code2 = await codeFor('tech@exemple.fr');
  db.prepare("UPDATE password_resets SET expires_at = '2000-01-01T00:00:00.000Z' WHERE user_id = ?").run(tech.data.id);
  assert.equal((await reset(s1, 'tech@exemple.fr', code2, 'Technicien123')).status, 400, 'code expiré');
  db.prepare("UPDATE password_resets SET expires_at = '2999-01-01T00:00:00.000Z' WHERE user_id = ?").run(tech.data.id);
  for (let i = 0; i < 5; i++) await reset(s1, 'tech@exemple.fr', other(code2), 'Technicien123');
  assert.equal((await reset(s1, 'tech@exemple.fr', code2, 'Technicien123')).status, 400, 'code annulé après 5 erreurs');
  // l'administrateur corrige l'adresse : l'identifiant suit, la personne demande un code à la nouvelle adresse
  assert.equal((await admin.put(`/api/admin/users/${tech.data.id}`, { email: 'resp@exemple.fr' })).status, 409);
  assert.equal((await admin.put(`/api/admin/users/${tech.data.id}`, { email: '' })).status, 400);
  assert.equal((await admin.put(`/api/admin/users/${tech.data.id}`, { email: 'Tech.Test@exemple.fr' })).status, 200);
  await s1.post('/api/password/forgot', { email: 'tech.test@exemple.fr' });
  assert.equal((await reset(s1, 'tech.test@exemple.fr', await codeFor('tech.test@exemple.fr'), 'Technicien123')).status, 200);
  assert.equal((await s1.login('tech@exemple.fr', 'Technicien123')).status, 401, 'ancienne adresse');
  assert.equal((await s1.login('tech.test@exemple.fr', 'Technicien123')).status, 200);
  const sme = await s1.refresh();
  assert.equal(sme.data.user.username, 'tech.test@exemple.fr');
  assert.equal(sme.data.user.hasPassword, true);
  assert.equal((await s1.get('/api/reports')).status, 200);

  // ---------- liste des clients ----------
  await admin.refresh();
  assert.deepEqual((await admin.get('/api/config')).data.clients.map((c) => c.name), ['GRDF'], 'GRDF seul par défaut');
  const dir = await admin.put('/api/admin/client-directory', { rows: [
    { name: 'GRDF TOULOUSE', address: '12 avenue de Lyon', departement: '31' },
    { name: 'grdf toulouse', address: 'doublon', departement: '31' },
    { name: 'ENGIE NANCY', address: '1 rue X', departement: '999x' },
    { name: '  ' },
  ] });
  assert.equal(dir.data.count, 2, 'doublons et lignes vides écartés');
  assert.equal((await s1.put('/api/admin/client-directory', { rows: [] })).status, 403, 'réservé aux admins');
  const cl = (await s1.get('/api/clients')).data.rows;
  assert.equal(cl.find((c) => c.name === 'ENGIE NANCY').departement, '', 'département invalide ignoré');
  assert.equal(cl.find((c) => c.name.toUpperCase() === 'GRDF TOULOUSE').reports, 0);
  await admin.put('/api/admin/client-directory', { rows: [{ name: 'SOREGIES', address: 'Poitiers', departement: '86' }], mode: 'merge' });
  assert.equal((await admin.get('/api/admin/client-directory')).data.rows.length, 3);

  // ---------- étalons ----------
  await admin.refresh();
  const soon = new Date(Date.now() + 20 * 86400000).toISOString().slice(0, 10);
  const cert = await admin.post('/api/admin/certificates', { kind: 'mano', instrument: 'MANO-42', number: 'C-1', lab: 'Labo', calibrated_on: '2026-01-10', valid_until: soon });
  assert.equal(cert.status, 200);
  assert.equal((await admin.put(`/api/admin/certificates/${cert.data.id}/file`, Buffer.from('pas un pdf'), { 'X-File-Name': 'x.exe' })).status, 415);
  assert.equal((await admin.put(`/api/admin/certificates/${cert.data.id}/file`, Buffer.from('%PDF-1.4\n%test\n'), { 'X-File-Name': 'cert.pdf' })).status, 200);
  assert.equal((await s1.post('/api/admin/certificates', { kind: 'mano', instrument: 'X', calibrated_on: '2026-01-01', valid_until: '2027-01-01' })).status, 403, 'réservé aux admins');
  const certs = await s1.get('/api/certificates');
  assert.equal(certs.data[0].current, true);
  assert.equal((await admin.get('/api/dashboard')).data.certificates.length, 1);

  // ---------- rappels ----------
  await admin.put('/api/me', { email: 'pirate@exemple.fr', phone: '0102030405' });
  assert.equal((await admin.get('/api/me')).data.user.email, 'admin@exemple.fr', 'adresse modifiable par un administrateur seulement');
  sentForTests.length = 0;
  const rem = await admin.post('/api/admin/reminders/run');
  assert.equal(rem.status, 200);
  assert.ok(rem.data.sent >= 1);
  assert.ok(sentForTests.some((m) => /admin@exemple\.fr/.test(m.to) && /MANO-42/.test(m.html)));
  assert.equal((await admin.post('/api/admin/reminders/run')).data.items, 0, 'chaque échéance n\'est signalée qu\'une fois');
  assert.equal((await admin.post('/api/admin/mail/test', { to: 'pas une adresse' })).status, 400);

  // ---------- rapports : pièces jointes, PDF, mail ----------
  if (hasTpl) {
    await admin.post('/api/admin/template?mode=all', fs.readFileSync(tpl), { 'X-File-Name': 'modele.xlsm' });
    const rep = await s1.post('/api/reports', { inputs: INPUTS });
    assert.equal(rep.status, 200);
    const id = rep.data.id;
    const up = await s1.post(`/api/reports/${id}/attachments`, PNG, { 'X-File-Name': encodeURIComponent('plaque signalétique.png') });
    assert.equal(up.status, 200);
    assert.equal((await s1.post(`/api/reports/${id}/attachments`, Buffer.from('<script>alert(1)</script>'), { 'X-File-Name': 'x.html' })).status, 415, 'type vérifié sur le contenu');
    const list = await s1.get(`/api/reports/${id}/attachments`);
    assert.equal(list.data[0].name, 'plaque signalétique.png');
    const dl = await s1.get(`/api/attachments/${up.data.id}`);
    assert.equal(dl.headers.get('content-type'), 'image/png');
    assert.match(dl.headers.get('content-security-policy'), /sandbox/);
    assert.equal(dl.headers.get('x-content-type-options'), 'nosniff');
    assert.equal((await client(base).get(`/api/attachments/${up.data.id}`)).status, 401);
    assert.equal((await s1.put(`/api/attachments/${up.data.id}`, { caption: 'Plaque' })).status, 200);
    assert.equal((await s1.post(`/api/reports/${id}/email`, { to: 'client@exemple.fr' })).status, 400, 'brouillon : pas d\'envoi');

    // validation (par un responsable) puis PDF et envoi
    const val = await admin.post(`/api/reports/${id}/validate`, { sign: false });
    assert.equal(val.status, 200, JSON.stringify(val.data));
    if (pdfEnabled()) {
      const pdf = await s1.get(`/api/reports/${id}/pdf?docs=rapport,constat`);
      assert.equal(pdf.status, 200, JSON.stringify(pdf.data).slice(0, 300) + String(errors.at(-1)?.stack));
      assert.equal(pdf.data.subarray(0, 5).toString(), '%PDF-');
      const pages = (pdf.data.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
      assert.equal(pages, 2, 'une page A4 par document');
      sentForTests.length = 0;
      const em = await s1.post(`/api/reports/${id}/email`, { to: 'client@exemple.fr; Client@Exemple.fr, compta@exemple.fr', docs: ['rapport'], message: 'Bonjour <b>test</b>' });
      assert.equal(em.status, 200, JSON.stringify(em.data));
      assert.deepEqual(em.data.to, ['client@exemple.fr', 'compta@exemple.fr']);
      const m = sentForTests[0];
      assert.equal(m.attachments[0].filename.endsWith('.pdf'), true);
      assert.ok(m.attachments[0].size > 1000);
      assert.ok(m.html.includes('Bonjour &lt;b&gt;test&lt;/b&gt;'), 'message échappé');
      assert.equal(m.replyTo, 'tech.test@exemple.fr', 'le client répond au technicien');
      assert.deepEqual((await s1.get(`/api/reports/${id}/email-defaults`)).data.to, ['client@exemple.fr', 'compta@exemple.fr'], 'adresses mémorisées pour ce client');
      assert.equal((await s1.post(`/api/reports/${id}/email`, { to: 'a@b' })).status, 400);
      // la session interne du navigateur PDF est supprimée
      assert.equal(db.prepare("SELECT COUNT(*) n FROM sessions WHERE method = 'interne'").get().n, 0);
    } else t.diagnostic('Chromium absent : PDF et envoi du rapport non testés');
    // pièce ajoutée après validation : réservé aux responsables
    assert.equal((await s1.post(`/api/reports/${id}/attachments`, PNG, { 'X-File-Name': 'apres.png' })).status, 403);
    assert.equal((await admin.post(`/api/reports/${id}/attachments`, PNG, { 'X-File-Name': 'apres.png' })).status, 200);
  } else t.diagnostic('Modèle absent : pièces jointes, PDF et mail du rapport non testés');

  // ---------- sauvegarde, test de restauration, restauration ----------
  const bk = await admin.post('/api/admin/backups');
  assert.equal(bk.status, 200);
  assert.equal(bk.data.restoreTest, 'ok');
  assert.equal(bk.data.counts.users, 3);
  assert.equal((await s1.post('/api/admin/backups')).status, 403);
  const zip = await admin.get(`/api/admin/backups/${bk.data.name}`);
  assert.equal(zip.data.subarray(0, 2).toString(), 'PK');
  assert.equal((await admin.get('/api/admin/backups/..%2F..%2Fetc')).status, 404);
  for (let i = 0; i < 3; i++) await admin.post('/api/admin/backups');
  assert.equal(listBackups(dataDir).length, 3, 'rotation BACKUP_KEEP');
  // restauration dans un autre dossier : on retrouve les mêmes données et la 2FA reste lisible
  const target = fs.mkdtempSync(path.join(os.tmpdir(), 'rd-restore-'));
  t.after(() => fs.rmSync(target, { recursive: true, force: true }));
  const counts = restoreBackup(path.join(backupRoot(dataDir), listBackups(dataDir)[0].name), target);
  assert.equal(counts.users, 3);
  const r2 = createApp({ dataDir: target, log: {} });
  const { server: srv2, base: base2 } = await listen(r2.app);
  t.after(() => { srv2.close(); r2.db.close(); });
  const c2 = client(base2);
  const l3 = await c2.login('ADMIN@exemple.fr', 'Motdepasse123');
  assert.equal(l3.data.mfaRequired, true);
  const okr = await c2.post('/api/login/mfa', { mfaToken: l3.data.mfaToken, code: totpAt(secret, currentStep() + 1) });
  assert.equal(okr.status, 200, 'secret 2FA déchiffré après restauration');
});
