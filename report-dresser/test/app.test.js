// Parcours complet de l'API : installation, comptes, droits, rapports, export.
// Les étapes qui ont besoin du classeur modèle sont ignorées s'il est absent
// (REPORT_DRESSER_TEMPLATE=/chemin/modele.xlsm npm test).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import { createApp } from '../server/app.js';
import { hashPassword } from '../server/auth.js';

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
    const res = await fetch(base + url, { method, headers: h, body: payload });
    const sc = res.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0];
    const ct = res.headers.get('content-type') || '';
    const data = ct.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer());
    return { status: res.status, data, headers: res.headers };
  };
  return {
    get: (u) => call('GET', u), post: (u, b, h) => call('POST', u, b ?? {}, h), put: (u, b) => call('PUT', u, b), del: (u) => call('DELETE', u),
    async login(username, password) {
      const r = await call('POST', '/api/login', { username, password });
      if (r.status === 200) csrf = r.data.csrf;
      return r;
    },
    setCsrf: (t) => { csrf = t; },
  };
}

const INPUTS = {
  B11: 'Mise En Service', C3: 'CLIENT TEST', C4: '1 rue du Test', C5: '95', C6: 'Poste de test', C7: '2026-12-04', C8: 'DETENTEUR', C9: 'TEST', C10: 'V1',
  C29: 'PT', C30: 'CORUS EVO+', C31: 'ITRON', C32: '2346104189', C35: 'NATUREL', C33: '273.15', C34: '1.01325', C36: '1', C92: '1', C37: '1', C63: '1',
  C57: 'G65', C59: 'CPT-001', C76: '1.2533', C77: '1.3596', C78: '1.362', C79: '19.24', C80: '1', C89: '12',
  C85: '1.033', C96: '2355', C97: '3355', C98: '1001', C99: '2252', X146: '0.329', X161: '19.24',
  C15: '2026-12-01', C16: 'MID', C17: 'OUI', C19: 'OUI', C20: 'OUI', C39: '0,8/20', C53: '0,8/20',
  C105: 'CONFORME', C106: 'CONFORME', C107: 'CONFORME', C108: 'CONFORME',
};

test('API : installation, droits, cycle de vie d\'un rapport', async (t) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rd-test-'));
  const { app, setupToken, db } = createApp({ dataDir, log: {} });
  const server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(() => { server.close(); db.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });

  const admin = client(base);
  assert.equal((await admin.get('/api/me')).data.needsSetup, true);
  const ADM = { fullName: 'Admin Test', code: 'A.TEST' };
  assert.equal((await admin.post('/api/setup', { ...ADM, token: 'mauvais', email: 'admin@exemple.fr', password: 'Motdepasse123' })).status, 403);
  assert.equal((await admin.post('/api/setup', { ...ADM, token: setupToken, email: 'admin@exemple.fr', password: 'court' })).status, 400);
  assert.equal((await admin.post('/api/setup', { ...ADM, token: setupToken, email: 'admin', password: 'Motdepasse123' })).status, 400, 'adresse mail obligatoire');
  assert.equal((await admin.post('/api/setup', { ...ADM, token: setupToken, email: ' Admin@Exemple.fr ', password: 'Motdepasse123' })).status, 200);
  assert.equal((await admin.post('/api/setup', { token: setupToken, email: 'x@exemple.fr', password: 'Motdepasse123', fullName: 'X', code: 'X' })).status, 409);

  assert.equal((await admin.get('/api/reports')).status, 401, 'non connecté');
  assert.equal((await admin.login('admin@exemple.fr', 'faux')).status, 401);
  assert.equal((await admin.login('ADMIN@exemple.fr', 'Motdepasse123')).status, 200, 'adresse sans tenir compte des majuscules');
  // compte créé avant le passage à l'adresse mail : son identifiant reste accepté
  db.prepare("INSERT INTO users(username, password_hash, full_name, code, role) VALUES ('ancien', ?, 'Ancien Compte', 'A.ANCIEN', 'technicien')").run(hashPassword('Ancien123456'));
  assert.equal((await client(base).login('ancien', 'Ancien123456')).status, 200, 'identifiant historique');
  assert.equal((await admin.get('/api/me')).data.user.role, 'admin');

  // jeton CSRF obligatoire pour les écritures
  admin.setCsrf('invalide');
  assert.equal((await admin.post('/api/reports', { inputs: {} })).status, 403);
  await admin.login('admin@exemple.fr', 'Motdepasse123');

  // sans modèle : création impossible
  if (!hasTpl) assert.equal((await admin.post('/api/reports', { inputs: INPUTS })).status, 409);

  // comptes
  // comptes créés avec l'adresse mail, sans mot de passe
  const u1 = await admin.post('/api/admin/users', { email: 'tech1@exemple.fr', fullName: 'Technicien Un', code: 'T.UN', role: 'technicien' });
  assert.equal(u1.status, 200);
  const u2 = await admin.post('/api/admin/users', { email: 'tech2@exemple.fr', fullName: 'Technicien Deux', code: 'T.DEUX', role: 'technicien' });
  assert.equal((await admin.post('/api/admin/users', { email: 'TECH1@exemple.fr', fullName: 'Doublon', code: 'D', role: 'technicien' })).status, 409);
  assert.equal((await admin.post('/api/admin/users', { email: 'pas une adresse', fullName: 'X', code: 'X', role: 'technicien' })).status, 400);
  assert.equal((await admin.get('/api/admin/users')).data.find((u) => u.id === u1.data.id).hasPassword, false);

  const tech1 = client(base);
  assert.equal((await tech1.login('tech1@exemple.fr', '')).status, 401, 'compte en attente : pas de connexion');
  assert.equal((await tech1.login('tech1@exemple.fr', '!')).status, 401);
  // sans serveur de mail, le code ne peut pas partir
  assert.equal((await tech1.post('/api/password/forgot', { email: 'tech1@exemple.fr' })).status, 503);
  // dépannage : mot de passe provisoire défini par l'administrateur
  assert.equal((await admin.put(`/api/admin/users/${u1.data.id}`, { password: 'court' })).status, 400);
  assert.equal((await admin.put(`/api/admin/users/${u1.data.id}`, { password: 'Provisoire123' })).status, 200);
  await admin.put(`/api/admin/users/${u2.data.id}`, { password: 'Provisoire123' });
  const l = await tech1.login('tech1@exemple.fr', 'Provisoire123');
  assert.equal(l.data.user.mustChangePassword, true);
  const blocked = await tech1.get('/api/reports');
  assert.equal(blocked.status, 403, 'mot de passe provisoire : accès bloqué');
  assert.equal(blocked.data.mustChangePassword, true);
  assert.equal((await tech1.post('/api/me/password', { current: 'Provisoire123', next: 'NouveauMdp456' })).status, 200);
  await tech1.put('/api/me', { email: 'pirate@exemple.fr', phone: '0600000000' });
  assert.equal((await tech1.get('/api/me')).data.user.email, 'tech1@exemple.fr', 'adresse modifiable par un administrateur seulement');
  assert.equal((await tech1.get('/api/admin/users')).status, 403, 'technicien sans accès admin');
  assert.equal((await tech1.get('/api/reports')).status, 200);

  // en-têtes de sécurité et pas de cache sur l'API
  const h = await fetch(base + '/api/me');
  assert.equal(h.headers.get('cache-control'), 'no-store');
  assert.match(h.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.equal(h.headers.get('x-frame-options'), 'DENY');
  // cookie mal formé : pas d'erreur serveur
  assert.equal((await fetch(base + '/api/me', { headers: { Cookie: 'rd_session=%E0%A4%A' } })).status, 200);

  if (!hasTpl) return t.diagnostic('modèle absent : étapes rapport/Excel ignorées');

  // import du modèle
  const imp = await admin.post('/api/admin/template?mode=all', fs.readFileSync(tpl), { 'X-File-Name': encodeURIComponent('modèle.xlsm') });
  assert.equal(imp.status, 200, JSON.stringify(imp.data).slice(0, 200));
  assert.equal(imp.data.meta.name, 'modèle.xlsm');
  const cfg = (await tech1.get('/api/config')).data;
  assert.ok(cfg.refs && cfg.lists.gaz.length > 0);

  // brouillon du technicien
  const c = await tech1.post('/api/reports', { inputs: { ...INPUTS, C3: '' } });
  assert.equal(c.status, 200);
  const id = c.data.id;
  let r = (await tech1.get(`/api/reports/${id}`)).data;
  assert.equal(r.status, 'brouillon');
  assert.equal(r.canEdit, true);
  // validation refusée : demandeur manquant
  const bad = await tech1.post(`/api/reports/${id}/validate`, {});
  assert.equal(bad.status, 422);
  assert.ok(bad.data.problems.some((p) => p.field === 'C3'));
  // correction puis validation
  assert.equal((await tech1.put(`/api/reports/${id}`, { inputs: INPUTS })).status, 200);
  const v = await tech1.post(`/api/reports/${id}/validate`, {});
  assert.equal(v.status, 200, JSON.stringify(v.data));
  r = (await tech1.get(`/api/reports/${id}`)).data;
  assert.equal(r.status, 'valide');
  assert.equal(r.doc_number, '95- MES- 26- 12- 2346104189-TEST-V1');
  assert.equal(r.sanction, 'RECONNU CONFORME');
  assert.equal(r.canEdit, false);
  assert.equal((await tech1.put(`/api/reports/${id}`, { inputs: INPUTS })).status, 403, 'rapport validé figé');
  assert.equal((await tech1.del(`/api/reports/${id}`)).status, 403);

  // doublon de numéro refusé à la validation
  const dup = await tech1.post('/api/reports', { inputs: INPUTS });
  const dupV = await tech1.post(`/api/reports/${dup.data.id}/validate`, {});
  assert.equal(dupV.status, 422);
  assert.ok(dupV.data.problems.some((p) => /existe déjà/.test(p.message)));
  assert.equal((await tech1.del(`/api/reports/${dup.data.id}`)).status, 200);

  // export Excel : classeur valide, valeurs écrites, recalcul forcé, macros conservées
  const x = await tech1.get(`/api/reports/${id}/excel`);
  assert.equal(x.status, 200);
  const zip = await JSZip.loadAsync(x.data);
  assert.ok(zip.file('xl/vbaProject.bin'), 'macros conservées');
  assert.ok(!zip.file('xl/calcChain.xml'), 'calcChain supprimé');
  assert.match(await zip.file('xl/workbook.xml').async('string'), /fullCalcOnLoad="1"/);

  // nouvelle version
  const nv = await tech1.post(`/api/reports/${id}/new-version`);
  assert.equal(nv.status, 200);
  assert.equal((await tech1.post(`/api/reports/${id}/new-version`)).status, 409, 'une seule version en cours');
  const nvr = (await tech1.get(`/api/reports/${nv.data.id}`)).data;
  assert.match(nvr.inputs.C10, /^V2/);
  assert.equal((await tech1.post(`/api/reports/${nv.data.id}/validate`, {})).status, 200);
  assert.equal((await tech1.get(`/api/reports/${id}`)).data.superseded_by_id, nv.data.id);

  // GMAO
  const eq = (await tech1.get('/api/equipment?kind=dcvg&q=2346104189')).data;
  assert.equal(eq.total, 1);
  assert.equal(eq.rows[0].count, 2);
  assert.equal(eq.rows[0].nextVPE, '2027-12-04');
  const det = (await tech1.get('/api/equipment/dcvg/2346104189')).data;
  assert.equal(det.history.length, 2);
  assert.equal((await tech1.get('/api/equipment?kind=compteur&q=CPT-001')).data.total, 1);
  const s = (await tech1.get('/api/search?q=CLIENT')).data;
  assert.ok(s.reports.length >= 1 && s.equipment.length >= 1);
  assert.ok((await tech1.get(`/api/reports?q=${encodeURIComponent('2346104189-TEST-V1')}`)).data.total >= 1);
  assert.equal((await tech1.get('/api/clients')).data.rows[0].name, 'CLIENT TEST');
  assert.ok((await tech1.get('/api/dashboard')).data.equipmentCount >= 1);
  const pf = (await tech1.get(`/api/reports/${id}/prefill`)).data;
  assert.equal(pf.inputs.C32, '2346104189');
  assert.equal(pf.inputs.X146, undefined, 'les mesures ne sont pas reprises');

  // visibilité : option « les techniciens voient tout » désactivée
  await admin.put('/api/admin/options', { techniciansSeeAll: false });
  const tech2 = client(base);
  await tech2.login('tech2@exemple.fr', 'Provisoire123');
  await tech2.post('/api/me/password', { current: 'Provisoire123', next: 'NouveauMdp789' });
  assert.equal((await tech2.get(`/api/reports/${id}`)).status, 404);
  assert.equal((await tech2.get('/api/reports')).data.total, 0);
  assert.equal((await tech2.post(`/api/reports/${nv.data.id}/cancel`, { reason: 'x' })).status, 403);

  // annulation par un responsable, export de la base
  assert.equal((await admin.post(`/api/reports/${nv.data.id}/cancel`, { reason: '' })).status, 400);
  assert.equal((await admin.post(`/api/reports/${nv.data.id}/cancel`, { reason: 'Erreur de saisie' })).status, 200);
  const b = await admin.get('/api/export/base.xlsm');
  assert.equal(b.status, 200);
  assert.ok((await JSZip.loadAsync(b.data)).file('xl/vbaProject.bin'));
  assert.equal((await tech1.get('/api/export/base.xlsm')).status, 403);

  const audit = (await admin.get('/api/admin/audit')).data;
  assert.ok(audit.some((a) => a.action === 'report.validate'));
  assert.ok(audit.some((a) => a.action === 'login.fail'), 'échecs de connexion journalisés');
});
