// Bilan de la journée, avancement de l'année, arrêts préparés depuis les échéances (données fictives).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/app.js';
import { hashPassword } from '../server/auth.js';
import { validationProblems } from '../server/reports.js';
import { seedDemo } from '../static/demo-data.js';
import { dayReport, reportDays, yearProgress, sumProgress, techOf, splitPlace, dueStop } from '../shared/progress.js';
import { postpone, sanitizeTour } from '../shared/tour.js';

const stop = (id, o) => ({ id, site: 'Poste ' + id, city: 'Reims', done: false, ...o });

test('bilan : faites, non faites, reportées ; kilomètres et observations gardés', () => {
  const data = sanitizeTour({ stops: [
    stop('s1', { date: '2027-01-05', done: true, doneAt: '2027-01-06' }), // cochée le lendemain : compte pour le jour prévu
    stop('s2', { date: '2027-01-05' }), stop('s3', { date: '2027-01-05' }),
    stop('s4', { done: true, doneAt: '2027-01-05' }), // sans date : jour où elle a été cochée
    stop('s5', { date: '2027-01-06' }), stop('s6', { doneAt: '2027-01-05' }),
  ], days: { '2027-01-05': { km: 92, note: 'RAS' }, 'pas une date': { km: 1 }, '2027-01-06': { km: -3 } } });
  assert.equal(data.stops[5].doneAt, undefined, 'non faite : pas de date de réalisation');
  assert.deepEqual(data.days, { '2027-01-05': { km: 92, note: 'RAS' } });
  postpone(data.stops, ['s3'], { date: '2027-01-12', why: 'Client absent', at: '2027-01-05' });
  const r = dayReport(data, '2027-01-05');
  assert.deepEqual(r.done.map((s) => s.id).sort(), ['s1', 's4']);
  assert.deepEqual(r.left.map((s) => s.id), ['s2']);
  assert.deepEqual(r.moved.map((x) => [x.s.id, x.m.why, x.m.to]), [['s3', 'Client absent', '2027-01-12']]);
  assert.deepEqual([r.km, r.note], [92, 'RAS']);
  assert.deepEqual(reportDays(data), ['2027-01-05', '2027-01-06', '2027-01-12']);
  assert.deepEqual(dayReport(data, '2027-01-12').left.map((s) => s.id), ['s3']);
});

test('avancement : par mois, retard, sans date, tournées en double, technicien', () => {
  const list = Array.from({ length: 4 }, (_, i) => stop('s' + (i + 1), { gi: 'GI090' + i, type: i ? 'VPE DCVG' : 'MES', date: `2027-0${i + 1}-15` }));
  const A = { id: 1, name: 'Fichier de l\'année', owner: 'Marie Martin', data: { stops: [{ ...list[0], done: true }, ...list.slice(1), stop('x'), stop('y', { due: '2027-01-10' }), stop('z', { date: '2028-02-01' })] } };
  const B = { id: 2, name: 'Planning 01/01/2027 – 31/12/2027 · Jean Dupont', owner: 'Marie Martin', data: { source: { sheet: 'Planification' }, stops: list.map((s) => ({ ...s, due: '2027-02-28' })) } };
  const r = yearProgress([A, B], 2027, '2027-02-20');
  assert.deepEqual(r.years, ['2027', '2028']);
  const a = r.tours[0];
  assert.deepEqual([a.total, a.done, a.late, a.todo, a.undated], [5, 1, 2, 2, 1]);
  assert.deepEqual(a.months[0], { done: 1, late: 1, todo: 0 });
  assert.deepEqual(a.types.VPE, { total: 3, done: 0 }, '« VPE DCVG » compte avec VPE');
  assert.equal(r.tours[1].tech, 'Jean Dupont');
  assert.equal(r.tours[1].afterDue, 2, 'prévues après leur échéance');
  assert.deepEqual(r.overlaps, [{ a: 1, b: 2, n: 4 }]);
  assert.equal(r.late[0].due, '2027-01-10', 'échéance passée sans date : en retard');
  const t = sumProgress(r.tours);
  assert.deepEqual([t.total, t.done], [9, 1]);
  assert.equal(techOf({ name: 'Ma tournée · Reims', owner: 'Jean Dupont', data: {} }), 'Jean Dupont');
});

test('échéances : adresse lue dans le rapport, reprise de la dernière tournée, n° GI non repris', () => {
  assert.deepEqual(splitPlace('Poste démo Meaux, 77100 Meaux'), { site: 'Poste démo Meaux', address: '', postcode: '77100', city: 'Meaux' });
  assert.deepEqual(splitPlace("Poste A, 12 rue de l'Exemple 77100 Meaux"), { site: 'Poste A', address: "12 rue de l'Exemple", postcode: '77100', city: 'Meaux' });
  assert.deepEqual(splitPlace('ZA des Exemples - 51100 REIMS'), { site: '', address: 'ZA des Exemples', postcode: '51100', city: 'REIMS' });
  assert.deepEqual(splitPlace('Poste 3 Nord, 51100 Reims'), { site: 'Poste 3 Nord', address: '', postcode: '51100', city: 'Reims' });
  assert.deepEqual(splitPlace('Poste de test'), { site: 'Poste de test', address: '', postcode: '', city: '' });
  const e = { serial: '1234500301', nextVPE: '2027-02-10', nextCompteurVP: '2029-01-01', site: 'Poste démo Meaux, 77100 Meaux', client: 'Client Démo 2', lastDoc: '08- PE- 26-X' };
  const s = dueStop(e, '2027-03-01');
  assert.deepEqual([s.due, s.type, s.city, s.geo, s.gi], ['2027-02-10', 'VPE', 'Meaux', 'pending', '']);
  assert.match(s.note, /VPE DCVG avant le 10\/02\/2027 · Dernier rapport : 08-PE-26-X/);
  assert.equal(dueStop(e, '2027-02-01'), null);
  assert.equal(dueStop({ ...e, nextVPE: '2027-09-01', nextCompteurVP: '2027-02-15' }, '2027-03-01').type, 'VPE compteur');
  const k = dueStop(e, '2027-03-01', { site: 'Poste Meaux Nord', city: 'Meaux', postcode: '77100', lat: 48.95, lon: 2.88, geo: 'ok', gi: 'GI0999', contact: 'Jean Dupont · 06 39 98 00 01' });
  assert.deepEqual([k.site, k.lat, k.geo, k.gi, k.contact], ['Poste Meaux Nord', 48.95, 'ok', '', 'Jean Dupont · 06 39 98 00 01']);
});

test('démo et API : rapports fictifs calculés, avancement et échéances selon les droits', async (t) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rd-prog-'));
  const { app, db } = createApp({ dataDir, log: {} });
  const server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  t.after(() => { server.close(); db.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });
  seedDemo(db); seedDemo(db); // la deuxième ouverture n'ajoute rien
  const rep = db.prepare('SELECT * FROM reports ORDER BY id').all();
  assert.equal(rep.length, 20);
  assert.equal(rep.filter((r) => r.sanction === 'REFUSE').length, 1);
  for (const r of rep) assert.deepEqual(validationProblems(JSON.parse(r.inputs), JSON.parse(r.computed), JSON.parse(r.refs)), [], r.doc_number);
  db.prepare('INSERT INTO users(username, email, password_hash, full_name, code, role) VALUES (?, ?, ?, ?, ?, ?)').run('t1@exemple.fr', 't1@exemple.fr', hashPassword('Motdepasse123'), 'Tech Un', 'T1', 'technicien');
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const login = async (u, p) => {
    const r = await fetch(base + '/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: u, password: p }) });
    const h = { Cookie: r.headers.get('set-cookie').split(';')[0], 'Content-Type': 'application/json', 'X-CSRF-Token': (await r.json()).csrf };
    return async (m, url, body) => { const x = await fetch(base + url, { method: m, headers: h, body: body && JSON.stringify(body) }); return { status: x.status, data: await x.json() }; };
  };
  const adm = await login('demo@exemple.fr', 'Demo2027ok'), t1 = await login('t1@exemple.fr', 'Motdepasse123');
  const now = new Date().toISOString().slice(0, 10), later = new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10);
  const years = [...new Set([now, later].map((d) => d.slice(0, 4)))];
  let total = 0;
  for (const y of years) total += (await adm('GET', `/progress?year=${y}&today=${now}`)).data.tours.reduce((a, x) => a + x.total, 0);
  assert.equal(total, 23, 'toutes les interventions des deux tournées de démonstration');
  assert.equal((await t1('GET', '/progress')).data.tours.length, 0, 'un technicien ne voit que ses tournées');
  const td = (await t1('GET', '/equipment-due')).data; // appareils visibles par tous (réglage par défaut), tournées des autres non
  assert.ok(td.total >= 8 && td.rows.every((r) => !r.inTour && !r.stop.contact));
  await adm('PUT', '/admin/options', { techniciansSeeAll: false });
  assert.equal((await t1('GET', '/equipment-due')).data.total, 0);
  const due = (await adm('GET', '/equipment-due')).data;
  assert.ok(due.total >= 8, String(due.total));
  const v = due.rows.find((r) => r.stop.serial === '1234500201');
  assert.match(v.inTour.name, /Île-de-France/);
  assert.ok(v.stop.lat && v.stop.contact, 'position et contact repris de la tournée');
  const free = due.rows.find((r) => !r.inTour);
  assert.equal(free.stop.geo, 'pending'); assert.match(free.stop.postcode, /^\d{5}$/);
  const made = await adm('POST', '/tours', { name: 'Échéances', data: { stops: [{ id: 's1', ...free.stop, date: later }] } });
  assert.equal(made.status, 201);
  const again = (await adm('GET', '/equipment-due')).data.rows.find((r) => r.stop.serial === free.stop.serial);
  assert.deepEqual(again.inTour, { id: made.data.id, name: 'Échéances', date: later });
});
