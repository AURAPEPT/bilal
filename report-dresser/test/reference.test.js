// Modèle de référence déposé sur le serveur : importé au premier démarrage, remplaçable, rétablissable.
// Ignoré sans classeur (REPORT_DRESSER_TEMPLATE=/chemin/modele.xlsm npm test).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/app.js';

const tpl = process.env.REPORT_DRESSER_TEMPLATE || path.resolve('data/template.xlsm');

async function start(dataDir) {
  const r = createApp({ dataDir, log: {} });
  await r.templateReady;
  const server = r.app.listen(0);
  await new Promise((ok) => server.once('listening', ok));
  let cookie = '', csrf = '';
  const call = async (method, url, body, headers = {}) => {
    const h = { ...headers, ...(cookie && { Cookie: cookie }), ...(csrf && method !== 'GET' && { 'X-CSRF-Token': csrf }) };
    let payload;
    if (Buffer.isBuffer(body)) { payload = body; h['Content-Type'] = 'application/octet-stream'; }
    else if (body !== undefined) { payload = JSON.stringify(body); h['Content-Type'] = 'application/json'; }
    const res = await fetch(`http://127.0.0.1:${server.address().port}${url}`, { method, headers: h, body: payload });
    const sc = res.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0];
    const data = (res.headers.get('content-type') || '').includes('json') ? await res.json() : null;
    if (url === '/api/login' && res.ok) csrf = data.csrf;
    return { status: res.status, data };
  };
  const stop = () => { server.close(); r.db.close(); };
  return { ...r, call, stop };
}

test('modèle de référence : import automatique, remplacement, retour', { skip: !fs.existsSync(tpl) && 'classeur modèle absent' }, async (t) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rd-ref-'));
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));
  fs.copyFileSync(tpl, path.join(dataDir, 'modele-reference.xlsm'));

  // premier démarrage : le modèle est importé sans intervention
  let s = await start(dataDir);
  assert.ok(fs.existsSync(path.join(dataDir, 'template.xlsm')), 'gabarit installé');
  await s.call('POST', '/api/setup', { token: s.setupToken, fullName: 'Admin Test', code: 'A.TEST', email: 'admin@exemple.fr', password: 'Motdepasse123' });
  assert.equal((await s.call('POST', '/api/login', { username: 'admin@exemple.fr', password: 'Motdepasse123' })).status, 200);
  let cfg = (await s.call('GET', '/api/config')).data;
  assert.equal(cfg.hasTemplate, true);
  assert.equal(cfg.hasReference, true);
  assert.equal(cfg.template.name, 'Modèle de référence');
  assert.ok(cfg.lists.conversions.length > 0, 'listes importées');

  // remplaçable par un import depuis la page Modèle Excel
  const imp = await s.call('POST', '/api/admin/template?mode=all', fs.readFileSync(tpl), { 'X-File-Name': encodeURIComponent('Autre version.xlsm') });
  assert.equal(imp.status, 200);
  assert.equal(imp.data.meta.name, 'Autre version.xlsm');
  s.stop();

  // redémarrage : le modèle importé n'est pas écrasé
  s = await start(dataDir);
  await s.call('POST', '/api/login', { username: 'admin@exemple.fr', password: 'Motdepasse123' });
  assert.equal((await s.call('GET', '/api/config')).data.template.name, 'Autre version.xlsm');

  // retour au modèle de référence
  const back = await s.call('POST', '/api/admin/template/reference?mode=all', {});
  assert.equal(back.status, 200);
  assert.equal((await s.call('GET', '/api/config')).data.template.name, 'Modèle de référence');
  s.stop();

  // sans fichier de référence : bouton absent et retour refusé
  fs.rmSync(path.join(dataDir, 'modele-reference.xlsm'));
  s = await start(dataDir);
  await s.call('POST', '/api/login', { username: 'admin@exemple.fr', password: 'Motdepasse123' });
  assert.equal((await s.call('GET', '/api/config')).data.hasReference, false);
  assert.equal((await s.call('POST', '/api/admin/template/reference', {})).status, 404);
  s.stop();
});
