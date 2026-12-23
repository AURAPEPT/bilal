// Tournée <-> rapport : rapport commencé depuis une intervention, validation, suppression,
// annulation ; signature du client, client absent. Nécessite le classeur modèle (REPORT_DRESSER_TEMPLATE=… npm test).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/app.js';
import { hashPassword } from '../server/auth.js';

const tpl = process.env.REPORT_DRESSER_TEMPLATE || path.resolve('data/template.xlsm');
const hasTpl = fs.existsSync(tpl);

// saisie 100 % fictive
const INPUTS = {
  B11: 'Mise En Service', C3: 'CLIENT TEST', C4: '1 rue du Test', C5: '95', C6: 'Poste de test', C7: '2026-12-04', C8: 'DETENTEUR', C9: 'GI0777', C10: 'V1',
  C29: 'PT', C30: 'CORUS EVO+', C31: 'ITRON', C32: '1234500777', C35: 'NATUREL', C33: '273.15', C34: '1.01325', C36: '1', C92: '1', C37: '1', C63: '1',
  C57: 'G65', C59: 'CPT-777', C76: '1.2533', C77: '1.3596', C78: '1.362', C79: '19.24', C80: '1', C89: '12',
  C85: '1.033', C96: '2355', C97: '3355', C98: '1001', C99: '2252', X146: '0.329', X161: '19.24',
  C15: '2026-12-01', C16: 'MID', C17: 'OUI', C19: 'OUI', C20: 'OUI', C39: '0,8/20', C53: '0,8/20',
  C105: 'CONFORME', C106: 'CONFORME', C107: 'CONFORME', C108: 'CONFORME',
};
// petite image PNG valide (1 × 1 px blanc)
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';

test('tournée et rapport : rattachement, validation, signature du client', { skip: !hasTpl && 'modèle absent' }, async (t) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rd-link-'));
  const { app, db } = createApp({ dataDir, log: {} });
  const server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(() => { server.close(); db.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });
  const add = db.prepare('INSERT INTO users(username, email, password_hash, full_name, code, role) VALUES (?, ?, ?, ?, ?, ?)');
  add.run('a@exemple.fr', 'a@exemple.fr', hashPassword('Motdepasse123'), 'Admin', 'A', 'admin');
  add.run('t1@exemple.fr', 't1@exemple.fr', hashPassword('Motdepasse123'), 'Tech Un', 'T1', 'technicien');
  add.run('t2@exemple.fr', 't2@exemple.fr', hashPassword('Motdepasse123'), 'Tech Deux', 'T2', 'technicien');
  const login = async (u) => {
    const r = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: u, password: 'Motdepasse123' }) });
    const j = await r.json();
    const h = { Cookie: r.headers.get('set-cookie').split(';')[0], 'X-CSRF-Token': j.csrf };
    return async (method, url, body, extraH = {}) => {
      const raw = Buffer.isBuffer(body);
      const res = await fetch(base + '/api' + url, { method, headers: { ...h, ...extraH, 'Content-Type': raw ? 'application/octet-stream' : 'application/json' }, body: body === undefined ? undefined : raw ? body : JSON.stringify(body) });
      const ct = res.headers.get('content-type') || '';
      return { status: res.status, data: ct.includes('json') ? await res.json() : null };
    };
  };
  const adm = await login('a@exemple.fr'), t1 = await login('t1@exemple.fr'), t2 = await login('t2@exemple.fr');
  assert.equal((await adm('POST', '/admin/template?mode=all', fs.readFileSync(tpl), { 'X-File-Name': 'modele.xlsm' })).status, 200);

  const tour = await t1('POST', '/tours', { name: 'Tournée test', data: { stops: [{ id: 's1', site: 'Poste A', city: 'Reims', gi: 'GI0777', report: { id: 999, status: 'valide' } }, { id: 's2', site: 'Poste B', city: 'Épernay' }] } });
  assert.equal(tour.status, 201);
  const tid = tour.data.id;
  const stop = async (sid) => (await t1('GET', `/tours/${tid}`)).data.data.stops.find((s) => s.id === sid);
  assert.equal((await stop('s1')).report, undefined, 'lien vers un rapport : jamais fourni par le navigateur');

  // rapport commencé depuis l'intervention s1 : rattaché en brouillon
  const link = { id: tid, stop: 's1', gi: 'GI0777', name: 'Tournée test', site: 'Poste A' };
  const c = await t1('POST', '/reports', { inputs: INPUTS, extra: { tour: link } });
  assert.equal(c.status, 200);
  const rid = c.data.id;
  assert.deepEqual(await stop('s1').then((s) => [s.report.id, s.report.status, s.done]), [rid, 'brouillon', false]);
  // le navigateur ne peut ni retirer ni changer le lien en enregistrant la tournée
  const d = (await t1('GET', `/tours/${tid}`)).data.data;
  d.stops[0].report = { id: 1, status: 'valide' };
  assert.equal((await t1('PUT', `/tours/${tid}`, { data: d })).status, 200);
  assert.equal((await stop('s1')).report.id, rid);
  // ni déplacer le rapport vers un autre arrêt
  assert.equal((await t1('PUT', `/reports/${rid}`, { inputs: INPUTS, extra: { tour: { ...link, stop: 's2' } } })).status, 200);
  assert.equal((await t1('GET', `/reports/${rid}`)).data.extra.tour.stop, 's1');
  assert.equal((await stop('s2')).report, undefined);

  // signature du client : image PNG contrôlée, nom nettoyé, taille bornée
  assert.equal((await t1('PUT', `/reports/${rid}`, { inputs: INPUTS, extra: { clientSign: { img: PNG, name: ' Jean\nDupont ', at: '2026-12-04T10:00:00Z' } } })).status, 200);
  let r = (await t1('GET', `/reports/${rid}`)).data;
  assert.deepEqual([r.extra.clientSign.name, r.extra.clientSign.img === PNG, r.extra.tour.stop], ['Jean Dupont', true, 's1']);
  assert.equal((await t1('PUT', `/reports/${rid}`, { inputs: INPUTS, extra: { ...r.extra, clientSign: { img: 'javascript:alert(1)' } } })).status, 200);
  assert.equal((await t1('GET', `/reports/${rid}`)).data.extra.clientSign, undefined, 'image refusée');
  assert.equal((await t1('PUT', `/reports/${rid}`, { inputs: INPUTS, extra: { clientSign: { img: PNG }, big: 'x'.repeat(250000) } })).status, 413);
  assert.equal((await t1('PUT', `/reports/${rid}`, { inputs: INPUTS, extra: { ...r.extra, clientSign: { img: PNG, name: 'Jean Dupont' } } })).status, 200);

  // validation : intervention faite, n° du rapport sur l'arrêt
  const v = await t1('POST', `/reports/${rid}/validate`, {});
  assert.equal(v.status, 200, JSON.stringify(v.data));
  r = (await t1('GET', `/reports/${rid}`)).data;
  let s1 = await stop('s1');
  assert.deepEqual([s1.done, s1.report.status, s1.report.doc], [true, 'valide', r.doc_number]);

  // nouvelle version : sans la signature du client ; une fois validée, elle remplace le lien
  const nv = await t1('POST', `/reports/${rid}/new-version`);
  const nvr = (await t1('GET', `/reports/${nv.data.id}`)).data;
  assert.equal(nvr.extra.clientSign, undefined);
  assert.equal(nvr.extra.tour.stop, 's1');
  assert.equal((await t1('POST', `/reports/${nv.data.id}/validate`, {})).status, 200);
  s1 = await stop('s1');
  assert.deepEqual([s1.report.id, s1.report.status], [nv.data.id, 'valide']);

  // annulation par un responsable : signalée sur l'arrêt
  assert.equal((await adm('POST', `/reports/${nv.data.id}/cancel`, { reason: 'Essai' })).status, 200);
  assert.equal((await stop('s1')).report.status, 'annule');

  // brouillon supprimé : lien retiré
  const c2 = await t1('POST', '/reports', { inputs: { ...INPUTS, C32: '1234500778' }, extra: { tour: { id: tid, stop: 's2' } } });
  assert.equal((await stop('s2')).report.id, c2.data.id);
  assert.equal((await t1('DELETE', `/reports/${c2.data.id}`)).status, 200);
  assert.equal((await stop('s2')).report, undefined);

  // client absent pendant l'intervention : mention gardée, signature retirée, valeur contrôlée
  const c4 = await t1('POST', '/reports', { inputs: { ...INPUTS, C32: '1234500780' }, extra: { clientAbsent: true, clientSign: { img: PNG, name: 'X' } } });
  let r4 = (await t1('GET', `/reports/${c4.data.id}`)).data;
  assert.deepEqual([r4.extra.clientAbsent, r4.extra.clientSign], [true, undefined]);
  assert.equal((await t1('PUT', `/reports/${c4.data.id}`, { inputs: INPUTS, extra: { clientAbsent: 'oui', clientSign: { img: PNG, name: 'Jean Dupont' } } })).status, 200);
  r4 = (await t1('GET', `/reports/${c4.data.id}`)).data;
  assert.deepEqual([r4.extra.clientAbsent, r4.extra.clientSign?.name], [undefined, 'Jean Dupont'], 'seul « true » vaut client absent');
  assert.equal((await t1('PUT', `/reports/${c4.data.id}`, { inputs: { ...INPUTS, C32: '1234500780' }, extra: { clientAbsent: true } })).status, 200);
  assert.equal((await t1('POST', `/reports/${c4.data.id}/validate`, {})).status, 200);
  const nv4 = await t1('POST', `/reports/${c4.data.id}/new-version`);
  assert.equal((await t1('GET', `/reports/${nv4.data.id}`)).data.extra.clientAbsent, true, 'nouvelle version : le client était absent');

  // tournée d'un autre technicien : pas de rattachement
  const c3 = await t2('POST', '/reports', { inputs: { ...INPUTS, C32: '1234500779' }, extra: { tour: { id: tid, stop: 's2' } } });
  assert.equal(c3.status, 200);
  assert.equal((await t2('GET', `/reports/${c3.data.id}`)).data.extra.tour, undefined);
  assert.equal((await stop('s2')).report, undefined);
});
