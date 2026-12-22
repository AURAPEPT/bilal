// Tournées : lecture du fichier d'interventions, colonnes, dates, ordre de passage, API.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import { createApp } from '../server/app.js';
import { hashPassword } from '../server/auth.js';
import { parseCsv, readTable } from '../server/tours.js';
import {
  fieldOfHeader, detectColumns, parseDate, parseLatLon, rowsToStops, geocodeQuery, optimizeOrder, routeLength, splitDays, wazeUrl, sanitizeTour, haversine,
} from '../shared/tour.js';

// petit classeur .xlsx (chaînes en ligne, nombres) fabriqué pour le test
async function xlsx(rows, sheetName = 'Interventions') {
  const col = (i) => String.fromCharCode(65 + i);
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const sheet = `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows.map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => (v === null ? ''
    : typeof v === 'number' ? `<c r="${col(ci)}${ri + 1}"><v>${v}</v></c>` : `<c r="${col(ci)}${ri + 1}" t="inlineStr"><is><t>${esc(v)}</t></is></c>`)).join('')}</row>`).join('')}</sheetData></worksheet>`;
  const z = new JSZip();
  z.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>');
  z.file('xl/workbook.xml', `<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${sheetName}" sheetId="1" r:id="rId1"/></sheets></workbook>`);
  z.file('xl/_rels/workbook.xml.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="worksheet" Target="worksheets/sheet1.xml"/></Relationships>');
  z.file('xl/worksheets/sheet1.xml', sheet);
  return z.generateAsync({ type: 'nodebuffer' });
}

// lignes 100 % fictives
const ROWS = [
  ['Planning interventions 2027 (exemple)'],
  [],
  ['Date prévue', 'Nom du poste', 'Adresse du poste', 'CP', 'Commune', 'N° de série DCVG', "Type d'intervention", 'Observations'],
  [46399, 'Poste Exemple A', "1 rue de l'Exemple", 51100, 'Reims', 1234500001, 'VP', ''],
  ['13/01/2027', 'Poste Exemple B', '', '51200', 'Épernay', '1234500002', 'MES', 'Clé au gardien'],
  [null, null, null, null, null, null, null, null],
  ['', 'TOTAL', '', '', '', '', '', ''],
];

test('tournées : intitulés de colonnes, dates, coordonnées', () => {
  assert.equal(fieldOfHeader('Adresse du poste'), 'address');
  assert.equal(fieldOfHeader('Nom du poste'), 'site');
  assert.equal(fieldOfHeader('N° de série DCVG'), 'serial');
  assert.equal(fieldOfHeader('Adresse mail'), null);
  assert.equal(fieldOfHeader('Observations'), 'note');
  assert.equal(fieldOfHeader('CP'), 'postcode');
  const d = detectColumns(ROWS);
  assert.equal(d.headerRow, 2);
  assert.deepEqual(d.map, { date: 0, site: 1, address: 2, postcode: 3, city: 4, serial: 5, type: 6, note: 7 });
  assert.equal(detectColumns([['a', 'b'], [1, 2]]).headerRow, -1, 'pas d’en-tête reconnu');

  assert.equal(parseDate(46399), '2027-01-12');
  assert.equal(parseDate(45658), '2025-01-01', 'repère : 45658 = 1er janvier 2025 dans Excel');
  assert.equal(parseDate('13/01/2027'), '2027-01-13');
  assert.equal(parseDate('2027-01-13'), '2027-01-13');
  assert.equal(parseDate('3.1.27'), '2027-01-03');
  assert.equal(parseDate('31/02/2027'), null);
  assert.equal(parseDate(12), null);
  assert.deepEqual(parseLatLon('49.25, 4.05'), { lat: 49.25, lon: 4.05 });
  assert.deepEqual(parseLatLon('49,25 ; 4,05'), { lat: 49.25, lon: 4.05 });
  assert.equal(parseLatLon('0 0'), null);
  assert.equal(parseLatLon('Reims'), null);
});

test('tournées : lignes -> arrêts', () => {
  const { headerRow, map } = detectColumns(ROWS);
  const stops = rowsToStops(ROWS, headerRow, map);
  assert.equal(stops.length, 3, 'ligne vide ignorée, ligne TOTAL gardée (elle a un nom de poste)');
  assert.equal(stops[0].postcode, '51100');
  assert.equal(stops[0].serial, '1234500001');
  assert.equal(stops[0].date, '2027-01-12');
  assert.equal(stops[1].note, 'Clé au gardien');
  assert.equal(geocodeQuery(stops[0]), "1 rue de l'Exemple 51100 Reims");
  assert.equal(geocodeQuery(stops[1]), '51200 Épernay');
  const withGps = rowsToStops([['Poste', 'GPS'], ['X', '49.1, 4.2']], 0, { site: 0, gps: 1 });
  assert.deepEqual([withGps[0].lat, withGps[0].lon, withGps[0].geo], [49.1, 4.2, 'file']);
  assert.equal(rowsToStops([['Poste', 'Lat', 'Lon'], ['Y', '0', '0']], 0, { site: 0, lat: 1, lon: 2 })[0].geo, 'pending', '0,0 n’est pas une position');
});

test('tournées : ordre de passage plus court', () => {
  // postes fictifs aux centres de communes de la Marne, dans le désordre
  const P = [[49.2509, 4.0556], [48.7263, 4.5930], [49.0402, 3.9605], [48.9553, 4.3683], [48.7185, 3.7217], [49.3082, 3.6882], [49.1384, 4.3646]]
    .map(([lat, lon]) => ({ lat, lon }));
  const start = { lat: 49.2509, lon: 4.0556 };
  const order = optimizeOrder(P, { start, roundTrip: true });
  assert.deepEqual([...order].sort(), [0, 1, 2, 3, 4, 5, 6], 'chaque arrêt une fois');
  const len = (o) => routeLength(o.map((i) => P[i]), { start, roundTrip: true });
  assert.ok(len(order) < len([0, 1, 2, 3, 4, 5, 6]) - 50, 'nettement plus court que l’ordre du fichier');
  // optimum exact (toutes les permutations de 7 arrêts) : l'heuristique doit l'atteindre ici
  let best = Infinity;
  const perm = (a, k = 0) => { if (k === a.length) { best = Math.min(best, len(a)); return; } for (let i = k; i < a.length; i++) { [a[k], a[i]] = [a[i], a[k]]; perm(a, k + 1); [a[k], a[i]] = [a[i], a[k]]; } };
  perm([0, 1, 2, 3, 4, 5, 6]);
  assert.ok(len(order) <= best + 1e-6, `ordre proposé ${len(order).toFixed(1)} km, optimum ${best.toFixed(1)} km`);
  // arrêts sans position : à la fin, dans l'ordre d'origine
  const o2 = optimizeOrder([P[0], { lat: null, lon: null }, P[1], { lat: null, lon: null }]);
  assert.deepEqual(o2.slice(2), [1, 3]);
  assert.deepEqual(splitDays([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.ok(Math.abs(haversine({ lat: 49.2509, lon: 4.0556 }, { lat: 49.0402, lon: 3.9605 }) - 24.5) < 1, 'Reims – Épernay ≈ 24 km à vol d’oiseau');
  assert.equal(wazeUrl({ lat: 49.25, lon: 4.0556 }), 'https://waze.com/ul?ll=49.250000,4.055600&navigate=yes');
});

test('tournées : nettoyage des données reçues', () => {
  const d = sanitizeTour({ stops: [{ id: '<x>', site: 'A'.repeat(500), lat: 95, lon: 4, geo: 'bidon', date: '13/01/2027', day: 3, done: 1 }], start: { lat: 'a' } });
  assert.equal(d.stops[0].id, 's1');
  assert.equal(d.stops[0].site.length, 160);
  assert.equal(d.stops[0].lat, null);
  assert.equal(d.stops[0].geo, 'pending');
  assert.equal(d.stops[0].date, null);
  assert.equal(d.stops[0].day, 3);
  assert.equal(d.stops[0].done, true);
  assert.equal(d.start, null);
});

test('tournées : fichiers Excel et CSV', async () => {
  const sheets = await readTable(await xlsx(ROWS));
  assert.equal(sheets.length, 1);
  assert.equal(sheets[0].name, 'Interventions');
  assert.equal(sheets[0].headerRow, 2);
  assert.equal(sheets[0].rows[3][0], 46399);
  // CSV enregistré par Excel sous Windows (point-virgule, accents en Windows-1252)
  const csv = Buffer.from('Poste;Commune;Remarque\r\n"Poste ""Démo""";Épernay;a;b\r\nPoste 2;Châlons;\r\n', 'latin1');
  const c = await readTable(csv);
  assert.equal(c[0].rows[1][0], 'Poste "Démo"');
  assert.equal(c[0].rows[1][1], 'Épernay');
  assert.equal(c[0].rows[2][1], 'Châlons');
  assert.deepEqual(parseCsv('a,b\n1,"x,y"\n'), [['a', 'b'], ['1', 'x,y']]);
  await assert.rejects(readTable(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0, 0, 0, 0])), /\.xls/);
  await assert.rejects(readTable(Buffer.from('PK\u0003\u0004pas un zip')), /classeur Excel/);
});

test('tournées : API (import, enregistrement, droits)', async (t) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rd-tour-'));
  const { app, db } = createApp({ dataDir, log: {} });
  const server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(() => { server.close(); db.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });
  const add = db.prepare('INSERT INTO users(username, email, password_hash, full_name, code, role) VALUES (?, ?, ?, ?, ?, ?)');
  add.run('t1@exemple.fr', 't1@exemple.fr', hashPassword('Motdepasse123'), 'Tech Un', 'T1', 'technicien');
  add.run('t2@exemple.fr', 't2@exemple.fr', hashPassword('Motdepasse123'), 'Tech Deux', 'T2', 'technicien');
  add.run('r@exemple.fr', 'r@exemple.fr', hashPassword('Motdepasse123'), 'Resp', 'R', 'responsable');
  const login = async (u) => {
    const r = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: u, password: 'Motdepasse123' }) });
    const j = await r.json();
    const h = { Cookie: r.headers.get('set-cookie').split(';')[0], 'X-CSRF-Token': j.csrf };
    return async (method, url, body) => {
      const raw = Buffer.isBuffer(body);
      const res = await fetch(base + '/api' + url, { method, headers: { ...h, 'Content-Type': raw ? 'application/octet-stream' : 'application/json' }, body: body === undefined ? undefined : raw ? body : JSON.stringify(body) });
      return { status: res.status, data: await res.json() };
    };
  };
  const t1 = await login('t1@exemple.fr'), t2 = await login('t2@exemple.fr'), resp = await login('r@exemple.fr');

  const parsed = await t1('POST', '/tours/parse', await xlsx(ROWS));
  assert.equal(parsed.status, 200);
  const sh = parsed.data.sheets[0];
  const stops = rowsToStops(sh.rows, sh.headerRow, sh.map);
  assert.equal((await t1('POST', '/tours', { name: '', data: { stops } })).status, 400);
  assert.equal((await t1('POST', '/tours', { name: 'Vide', data: { stops: [] } })).status, 400);
  const created = await t1('POST', '/tours', { name: 'Janvier', data: { stops, source: { file: 'exemple.xlsx' } } });
  assert.equal(created.status, 201);
  const id = created.data.id;

  const got = await t1('GET', `/tours/${id}`);
  assert.equal(got.data.count, 3);
  assert.equal(got.data.first, '2027-01-12');
  // positions trouvées, ordre modifié, un arrêt fait
  const d = got.data.data;
  d.stops[0] = { ...d.stops[0], lat: 49.25, lon: 4.05, geo: 'ok', done: true };
  d.stops.reverse();
  assert.equal((await t1('PUT', `/tours/${id}`, { data: d })).status, 200);
  const again = await t1('GET', `/tours/${id}`);
  assert.equal(again.data.done, 1);
  assert.equal(again.data.located, 1);
  assert.equal(again.data.data.stops[2].site, 'Poste Exemple A');

  // un autre technicien ne voit pas la tournée ; un responsable la voit
  assert.equal((await t2('GET', `/tours/${id}`)).status, 404);
  assert.equal((await t2('PUT', `/tours/${id}`, { name: 'X' })).status, 404);
  assert.equal((await t2('GET', '/tours')).data.rows.length, 0);
  assert.equal((await resp('GET', '/tours')).data.rows[0].owner, 'Tech Un');
  assert.equal((await t2('DELETE', `/tours/${id}`)).status, 404);
  assert.equal((await t1('DELETE', `/tours/${id}`)).status, 200);
  assert.equal((await t1('GET', `/tours/${id}`)).status, 404);
  assert.equal((await t1('POST', '/tours/parse', Buffer.from('xx'))).status, 400);
});
