// Tournées : lecture du fichier d'interventions, colonnes, dates, ordre de passage, API.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import { createApp } from '../server/app.js';
import { hashPassword } from '../server/auth.js';
import { nextWorkday, isDayOff } from '../shared/planning.js';
import { parseCsv, readTable } from '../server/tours.js';
import {
  fieldOfHeader, detectColumns, parseDate, parseLatLon, rowsToStops, geocodeQuery, optimizeOrder, routeLength, splitDays, wazeUrl, gmapsUrl, gmapsRoute, restOfDay, sanitizeTour, haversine,
  solveOrder, approxOrder, solveBalanced, splitTour, seqCost, planTrails, decodePolyline, splitGeometry, arrivalTimes, fmtMinutes, fmtDuration, EXACT_MAX,
  parseDuration, onsiteOf, typeLabel, typesIn, groupDurations, phonesOf, arrivalSms, smsUrl, postpone, unpostpone, moveText, dueOf, schedule, solveTimed, hhmm,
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
  [46399, 'Poste Exemple A', "1 rue de l'Exemple", 51100, 'Reims', 1234500001, 'VPE', ''],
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
  assert.equal(fieldOfHeader('N° GI'), 'gi');
  assert.equal(fieldOfHeader('GI'), 'gi');
  assert.equal(fieldOfHeader("N° d'intervention"), 'gi');
  for (const h of ['N° intervention', "Numéro d'intervention", 'Numéro intervention', "Numéro de l'intervention", "N° de l'intervention", 'Num intervention',
    'Intervention N°', 'Réf. intervention', 'Référence intervention', "Bon d'intervention", 'Code intervention', 'ID intervention', 'Numéro GI']) assert.equal(fieldOfHeader(h), 'gi', h);
  for (const [h, k] of [["Date d'intervention", 'date'], ["Heure d'intervention", 'time'], ["Lieu d'intervention", 'site'], ["Adresse d'intervention", 'address'],
    ["Nature de l'intervention", 'type'], ["Motif d'intervention", 'type'], ['Interventions', 'type']]) assert.equal(fieldOfHeader(h), k, h);
  assert.equal(fieldOfHeader("Type d'intervention"), 'type');
  assert.equal(fieldOfHeader('Intervention'), 'type');
  assert.equal(fieldOfHeader('Origine'), null);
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

test('tournées : n° GI lu dans le fichier et conservé', () => {
  const rows = [['N° GI', 'Poste', 'Commune', 'Type d’intervention'], ['GI0001', 'Poste démo A', 'Reims', 'VPE'], [1234, 'Poste démo B', 'Épernay', 'MES']];
  const { headerRow, map } = detectColumns(rows);
  assert.deepEqual(map, { gi: 0, site: 1, city: 2, type: 3 });
  const stops = rowsToStops(rows, headerRow, map);
  assert.deepEqual(stops.map((s) => s.gi), ['GI0001', '1234']);
  const t = sanitizeTour({ stops: [{ ...stops[0], gi: 'GI' + '9'.repeat(60) }, { site: 'sans GI' }] });
  assert.equal(t.stops[0].gi.length, 40);
  assert.equal(t.stops[1].gi, '');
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
  assert.equal(gmapsUrl({ lat: 49.25, lon: 4.0556 }), 'https://www.google.com/maps/dir/?api=1&destination=49.250000%2C4.055600&travelmode=driving&dir_action=navigate');
});

// matrice asymétrique pseudo-aléatoire (comme des temps de trajet routiers)
function randomMatrix(n, rnd) {
  const P = Array.from({ length: n }, () => [rnd() * 60, rnd() * 60]);
  const C = new Float64Array(n * n);
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) if (a !== b) C[a * n + b] = Math.hypot(P[a][0] - P[b][0], P[a][1] - P[b][1]) * (1.15 + rnd() * 0.5);
  return C;
}
const perms = (a) => (a.length <= 1 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map((p) => [x, ...p])));

test('tournées : ordre optimal sur une matrice de temps de trajet', () => {
  let seed = 3; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let t = 0; t < 36; t++) {
    const n = 3 + (t % 6), fixedStart = t % 3 !== 0, roundTrip = fixedStart && t % 2 === 0;
    const C = randomMatrix(n, rnd);
    const got = solveOrder(C, n, { fixedStart, roundTrip });
    assert.equal(new Set(got).size, n);
    if (fixedStart) assert.equal(got[0], 0);
    const rest = [...Array(n).keys()].slice(fixedStart ? 1 : 0);
    const best = Math.min(...perms(rest).map((p) => seqCost(C, n, fixedStart ? [0, ...p] : p, { roundTrip })));
    assert.ok(Math.abs(seqCost(C, n, got, { roundTrip }) - best) < 1e-6, `cas ${t} : pas l'optimum`);
  }
  // 15 arrêts + départ : calcul exact en peu de temps
  const C = randomMatrix(EXACT_MAX + 1, rnd);
  const t0 = Date.now();
  const exact = solveOrder(C, EXACT_MAX + 1, { fixedStart: true, roundTrip: true });
  assert.ok(Date.now() - t0 < 2000);
  // recherche locale (au-delà de 15 arrêts) : proche de l'optimum sur des cas connus
  const approx = approxOrder(C, EXACT_MAX + 1, { fixedStart: true, roundTrip: true });
  const e = seqCost(C, EXACT_MAX + 1, exact, { roundTrip: true }), h = seqCost(C, EXACT_MAX + 1, approx, { roundTrip: true });
  assert.ok(h >= e - 1e-6 && h <= e * 1.03, `recherche locale trop loin de l'optimum (${h} / ${e})`);
  // grande tournée : ordre valide
  const big = randomMatrix(120, rnd);
  const s = solveOrder(big, 120, { fixedStart: true });
  assert.equal(new Set(s).size, 120); assert.equal(s[0], 0);
});

test('tournées : compromis temps / km et découpage en journées', () => {
  let seed = 5; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let t = 0; t < 20; t++) {
    const n = 8, opts = { fixedStart: true, roundTrip: t % 2 === 0 };
    const D = randomMatrix(n, rnd), T = new Float64Array(n * n);
    // routes rapides (autoroute) plus longues en km sur certains trajets
    for (let k = 0; k < n * n; k++) T[k] = D[k] * 60 * (0.6 + rnd() * 0.8);
    const rt = { roundTrip: opts.roundTrip };
    const fast = solveOrder(T, n, opts), short = solveOrder(D, n, opts), bal = solveBalanced(T, D, n, opts);
    const tF = seqCost(T, n, fast, rt);
    assert.ok(seqCost(T, n, bal, rt) <= tF + Math.max(0.05 * tF, 180) + 1e-6, 'trop lent');
    assert.ok(seqCost(D, n, bal, rt) <= seqCost(D, n, fast, rt) + 1e-6, 'plus de km que le plus rapide');
    assert.ok(seqCost(D, n, bal, rt) >= seqCost(D, n, short, rt) - 1e-6);
  }
  // découpage : comparé à toutes les découpes possibles (journées de 3 au plus)
  const pts = Array.from({ length: 8 }, () => ({ lat: 48.8 + rnd(), lon: 3.6 + rnd() }));
  const start = { lat: 49.25, lon: 4.03 };
  const dayCost = (c) => routeLength(c, { start, roundTrip: true });
  const got = splitTour(pts, 3, { start, roundTrip: true });
  assert.equal(got.length, 3);
  assert.ok(got.every((c) => c.length >= 1 && c.length <= 3));
  assert.deepEqual(got.flat(), pts);
  let best = Infinity;
  for (let a = 1; a <= 3; a++) for (let b = 1; b <= 3; b++) { const c = 8 - a - b; if (c >= 1 && c <= 3) best = Math.min(best, dayCost(pts.slice(0, a)) + dayCost(pts.slice(a, a + b)) + dayCost(pts.slice(a + b))); }
  assert.ok(Math.abs(got.reduce((x, c) => x + dayCost(c), 0) - best) < 1e-9);
  assert.deepEqual(splitTour([], 4), []);
  assert.equal(splitTour(pts, 20).length, 1);
});

test('tournées : trajets routiers (requêtes enchaînées, tracés, horaires)', () => {
  for (const n of [2, 6, 25]) {
    const arcs = [];
    for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) if (a !== b) arcs.push([a, b]);
    const trails = planTrails(arcs);
    const seen = new Set();
    for (const tr of trails) {
      assert.ok(tr.length >= 2 && tr.length <= 17);
      for (let i = 1; i < tr.length; i++) { assert.notEqual(tr[i - 1], tr[i]); seen.add(tr[i - 1] + '>' + tr[i]); }
    }
    assert.equal(seen.size, arcs.length);
    assert.ok(trails.length <= Math.ceil(arcs.length / 16) + 2, `${trails.length} requêtes pour ${arcs.length} trajets`);
  }
  // exemple de la documentation du format « polyline » (précision 5)
  assert.deepEqual(decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@'), [[38.5, -120.2], [40.7, -120.95], [43.252, -126.453]]);
  assert.deepEqual(splitGeometry([[0, 0], [0, 1], [0, 2], [0, 3]], [[0, 2], [0, 3]]), [[[0, 0], [0, 1], [0, 2]], [[0, 2], [0, 3]]]);
  // départ 8 h 00, 10 min de route, 45 min sur place, 20 min de route…
  assert.deepEqual(arrivalTimes([600, 1200, 900], '08:00', 45), [490, 555, 615]);
  assert.deepEqual(arrivalTimes([0, 600, null], '08:30', 30), [510, 550, null]);
  assert.equal(fmtMinutes(555), '9 h 15');
  assert.equal(fmtDuration(3900), '1 h 05'); assert.equal(fmtDuration(840), '14 min');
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
  assert.deepEqual(d.plan, { objective: 'balanced', startTime: '08:00', onsite: 45, onsiteByType: {} });
  assert.deepEqual(sanitizeTour({ plan: { objective: 'distance', startTime: '07:30', onsite: 60 } }).plan, { objective: 'distance', startTime: '07:30', onsite: 60, onsiteByType: {} });
  assert.deepEqual(sanitizeTour({ plan: { objective: 'x', startTime: '25:00', onsite: -3 } }).plan, { objective: 'balanced', startTime: '08:00', onsite: 45, onsiteByType: {} });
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

test('tournées : durée d\'intervention (colonne, type, poste)', () => {
  for (const [v, m] of [[45, 45], ['45', 45], ['45 min', 45], ['1h30', 90], ['1 h', 60], ['01:30', 90], ['1,5 h', 90], [0.03125, 45], ['', null], ['abc', null], [900, null]]) assert.equal(parseDuration(v), m, String(v));
  for (const h of ['Durée', "Durée d'intervention", 'Temps sur place', "Temps d'intervention", 'Durée prévue']) assert.equal(fieldOfHeader(h), 'duration', h);
  assert.equal(fieldOfHeader("Type d'intervention"), 'type');
  const rows = [['Commune', 'Type', 'Durée'], ['Reims', 'VPE', '1h'], ['Épernay', 'MES', '']];
  const st = rowsToStops(rows, 0, { city: 0, type: 1, duration: 2 });
  assert.deepEqual(st.map((s) => s.duration), [60, null]);
  const plan = { onsite: 45, onsiteByType: { MES: 90 } };
  assert.equal(onsiteOf(st[0], plan), 60, 'durée propre au poste');
  assert.equal(onsiteOf(st[1], plan), 90, 'durée du type (casse et accents ignorés)');
  assert.equal(onsiteOf({ type: 'Autre' }, plan), 45, 'durée par défaut');
  // sans réglage : 45 min pour une VPE, 1 h pour une MES
  assert.deepEqual(['VPE', 'MES', 'mes', 'Mise en service', 'MES DCVG', 'MESURE', ''].map((type) => onsiteOf({ type }, {})), [45, 60, 60, 60, 60, 45, 45]);
  // affichage : MES ou VPE tout court
  assert.deepEqual(typesIn([{ type: 'MES DCVG' }, { type: 'MES' }, { type: 'VPE DCVG' }, { type: '' }, { type: 'Dépannage' }]), [['MES', 'MES'], ['VPE', 'VPE'], ['DEPANNAGE', 'Dépannage']]);
  assert.deepEqual(groupDurations({ 'MES DCVG': 90, 'VPE DCVG': 40, VPE: 50, DEPANNAGE: 20 }), { MES: 90, VPE: 50, DEPANNAGE: 20 });
  assert.equal(onsiteOf({ type: 'MES DCVG' }, { onsite: 45, onsiteByType: { MES: 75 } }), 75, 'la durée réglée pour MES vaut pour toutes les écritures');
  assert.deepEqual(['MES', 'MES DCVG', 'mes dcvg', 'Mise en service', 'VPE', 'VPE DCVG', 'vpe', 'Vérification périodique'].map(typeLabel), ['MES', 'MES', 'MES', 'MES', 'VPE', 'VPE', 'VPE', 'VPE']);
  assert.deepEqual(['Dépannage', 'VPE + MES', '', null].map(typeLabel), ['Dépannage', 'VPE + MES', '', '']);
  assert.equal(onsiteOf({ type: 'MES' }, { onsite: 30 }), 60, 'temps par défaut raccourci : la MES reste à 1 h');
  assert.equal(onsiteOf({ type: 'MES' }, { onsite: 90 }), 90, 'jamais plus courte que le temps par défaut');
  assert.equal(onsiteOf({ type: 'MES' }, { onsite: 0 }), 0, 'temps sur place non compté');
  assert.equal(onsiteOf({ type: 'MES' }, { onsite: 45, onsiteByType: { MES: 50 } }), 50, 'réglage à la main prioritaire');
  assert.equal(onsiteOf({ type: 'MES', duration: 40 }, {}), 40, 'durée du fichier prioritaire');
  const clean = sanitizeTour({ stops: [{ site: 'A', duration: 30, time: '25:00' }, { site: 'B', duration: 9999 }], plan: { onsite: 40, onsiteByType: { 'mes ': 70, VP: -5, x: 'a' } } });
  assert.deepEqual(clean.stops.map((s) => [s.duration, s.time]), [[30, ''], [null, '']]);
  assert.deepEqual(clean.plan.onsiteByType, { MES: 70 });
});

test('tournées : horaires avec rendez-vous (attente, retard)', () => {
  assert.equal(hhmm('09:30'), 570);
  assert.equal(hhmm('x'), null);
  const sch = schedule([1800, 600, 900], '08:00', [45, 30, 60], [null, 570, 600]);
  assert.deepEqual(sch.map((x) => [x.arrive, x.start, x.end, x.wait, x.late]), [[510, 510, 555, 0, 0], [565, 570, 600, 5, 0], [615, 615, 675, 0, 15]]);
  assert.deepEqual(arrivalTimes([600, 600], '08:00', 45), [490, 545], 'sans rendez-vous : comme avant');
  assert.deepEqual(schedule([600, null, 600], '08:00', 30).map((x) => x.arrive), [490, null, null], 'trajet inconnu : calcul arrêté');
});

test('tournées : ordre de passage qui respecte les heures de rendez-vous', () => {
  // départ (0) et 4 postes sur une ligne : 0 — 1 — 2 — 3 — 4, 10 min entre voisins
  const n = 5, T = new Float64Array(n * n);
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) T[a * n + b] = Math.abs(a - b) * 600;
  const opts = { fixedStart: true, startMin: 480, service: [0, 30, 30, 30, 30] };
  // sans rendez-vous : dans l'ordre de la ligne
  assert.deepEqual(solveTimed(T, T, n, { ...opts, rdv: [] }).seq, [0, 1, 2, 3, 4]);
  // le poste 4 a rendez-vous à 8 h 45 : il passe en premier, sans retard
  const r = solveTimed(T, T, n, { ...opts, rdv: [null, null, null, null, 525] });
  assert.equal(r.seq[1], 4);
  assert.deepEqual(r.late, []);
  // rendez-vous intenable (8 h 05 au poste 4, à 40 min) : signalé
  const k = solveTimed(T, T, n, { ...opts, rdv: [null, null, null, null, 485] });
  assert.equal(k.seq[1], 4);
  assert.equal(k.late.length, 1);
  assert.equal(k.late[0].node, 4);
  assert.equal(k.late[0].min, 35);
  // plus de 9 postes : recherche locale, rendez-vous tenus
  const m = 13, T2 = new Float64Array(m * m);
  for (let a = 0; a < m; a++) for (let b = 0; b < m; b++) T2[a * m + b] = Math.abs(a - b) * 300;
  const rdv = Array(m).fill(null); rdv[12] = 8 * 60 + 70; rdv[2] = 13 * 60;
  const big = solveTimed(T2, T2, m, { fixedStart: true, startMin: 480, service: Array(m).fill(20).fill(0, 0, 1), rdv, timeBudget: 2000 });
  assert.equal(big.seq.length, m);
  assert.deepEqual([...big.seq].sort((a, b) => a - b), [...Array(m).keys()]);
  assert.deepEqual(big.late, []);
});

test('tournées : lien vers un rapport conservé par le nettoyage', () => {
  const c = sanitizeTour({ stops: [{ site: 'A', report: { id: 12, status: 'valide', doc: 'X-1' } }, { site: 'B', report: { id: 'x' } }, { site: 'C', report: { id: 3, status: 'pirate' } }] });
  assert.deepEqual(c.stops[0].report, { id: 12, status: 'valide', doc: 'X-1' });
  assert.equal(c.stops[1].report, undefined);
  assert.equal(c.stops[2].report.status, 'brouillon');
});

test('tournées : numéros de téléphone et SMS au contact', () => {
  assert.deepEqual(phonesOf('Jean Dupont · 06 39 98 00 01'), [{ label: '06 39 98 00 01', tel: '+33639980001', mobile: true }]);
  assert.deepEqual(phonesOf('M. Martin 01.99.00.12.34 / +33 6 39 98 00 02').map((p) => [p.tel, p.mobile]), [['+33199001234', false], ['+33639980002', true]]);
  assert.deepEqual(phonesOf('0033639980003', '').map((p) => p.tel), ['+33639980003']);
  assert.deepEqual(phonesOf('+33 (0)6 39 98 00 04').map((p) => p.tel), ['+33639980004']);
  assert.deepEqual(phonesOf('', 'Prévenir au 0639980005 avant').map((p) => p.tel), ['+33639980005'], 'à défaut de contact : la remarque');
  assert.deepEqual(phonesOf('Jean Dupont', 'Échéance : 15/03/2027 · 21012345678901 · GI0201'), [], 'ni date, ni identifiant long');
  const s = { site: 'Poste démo', gi: 'GI0201', date: '2027-01-05', time: '' }, e = { arrive: 628, start: 628, end: 673 };
  assert.equal(arrivalSms(s, e, { date: '2027-01-05', min: 500 }), "Bonjour, technicien Dresser. J'arrive vers 10 h 30 pour l'intervention « Poste démo » (GI0201). Merci.");
  assert.match(arrivalSms(s, e, { date: '2027-01-05', min: 700 }), /Je suis en route pour/, 'heure estimée déjà passée : pas d’heure fausse');
  assert.match(arrivalSms(s, e, { date: '2027-01-04', min: 700 }), /Je passerai mardi 5 janvier vers 10 h 30/);
  assert.match(arrivalSms({ ...s, time: '09:00' }, { arrive: 520, start: 540, end: 585 }, { date: '2027-01-05', min: 480 }), /J'arrive à 9 h 00/);
  assert.match(arrivalSms({ ...s, date: null }, null, { date: '2027-01-05', min: 480 }), /Je suis en route/);
  assert.equal(smsUrl('+33639980001', 'À 9 h & merci'), 'sms:+33639980001?&body=%C3%80%209%20h%20%26%20merci');
});
test('tournées : reporter une intervention, puis annuler le report', () => {
  const mk = () => [['a', '2027-01-04'], ['b', '2027-01-04'], ['c', '2027-01-05'], ['d', '2027-01-07'], ['e', null]].map(([id, date]) => ({ id, date, time: id === 'a' ? '09:00' : '', day: 2 }));
  let l = mk();
  assert.equal(postpone(l, ['a'], { date: '2027-01-05', why: 'Client absent', at: '2027-01-04' }).length, 1);
  assert.deepEqual(l.map((s) => s.id), ['b', 'c', 'a', 'd', 'e'], 'rangé après les arrêts du même jour');
  const a = l[2];
  assert.deepEqual([a.date, a.time, a.day], ['2027-01-05', '', null]);
  assert.equal(moveText(a, (x) => x), 'Reportée du 2027-01-04 : client absent');
  const clean = sanitizeTour({ stops: l }).stops[2];
  assert.deepEqual(clean.moves, [{ from: '2027-01-04', time: '09:00', to: '2027-01-05', why: 'Client absent', at: '2027-01-04' }], 'trace conservée à l’enregistrement');
  assert.equal(sanitizeTour({ stops: [{ id: 'x' }] }).stops[0].moves, undefined);
  assert.ok(unpostpone(l, a));
  assert.deepEqual([a.date, a.time, a.moves], ['2027-01-04', '09:00', undefined]);
  assert.deepEqual(l.map((s) => s.id), ['b', 'a', 'c', 'd', 'e']);
  l = mk(); postpone(l, ['a', 'b'], { date: '2027-01-06' });
  assert.deepEqual(l.map((s) => s.id), ['c', 'a', 'b', 'd', 'e'], 'aucun arrêt ce jour-là : avant la date suivante');
  l = mk(); postpone(l, ['a'], { date: null, why: 'Client absent' });
  assert.deepEqual([l[4].id, l[4].date], ['a', null]);
  l = mk(); l[0].done = true; assert.equal(postpone(l, ['a'], { date: '2027-01-05' }).length, 0, 'une intervention faite ne se reporte pas');
  // échéance connue et jours ouvrés
  assert.equal(dueOf({ note: 'Échéance : 15/03/2027 — accès parking' }), '2027-03-15');
  assert.equal(dueOf({ note: 'échéance : 02/2027' }), '2027-02-28');
  assert.equal(dueOf({ due: '2027-04-01', note: 'Échéance : 15/03/2027' }), '2027-04-01');
  assert.equal(dueOf({ note: 'rien' }), null);
  assert.equal(nextWorkday('2026-12-24'), '2026-12-28', 'Noël puis week-end');
  assert.equal(nextWorkday('2026-12-31'), '2027-01-04');
  assert.ok(isDayOff('2027-01-01') && isDayOff('2027-01-02') && !isDayOff('2027-01-04'));
});
test('Google Maps : toutes les étapes restantes de la journée', () => {
  const p = (i, extra = {}) => ({ id: 's' + i, lat: 48 + i / 100, lon: 2 + i / 100, done: false, ...extra });
  const home = { lat: 48.5, lon: 2.5 }, xy = (s) => `${s.lat.toFixed(6)}%2C${s.lon.toFixed(6)}`;
  const parts = (u) => { const q = new URL(u).searchParams; return [...(q.get('waypoints') || '').split('|').filter(Boolean), q.get('destination')]; };
  // dans l'ordre, l'arrivée en dernier, sans départ immédiat du guidage
  const three = [p(1), p(2), p(3)], r = gmapsRoute(three);
  assert.equal(r.url, `https://www.google.com/maps/dir/?api=1&destination=${xy(p(3))}&waypoints=${xy(p(1))}%7C${xy(p(2))}&travelmode=driving`);
  assert.deepEqual([r.count, r.left, r.home], [3, 0, false]);
  // retour au départ
  assert.deepEqual(parts(gmapsRoute(three, home).url), ['48.010000,2.010000', '48.020000,2.020000', '48.030000,2.030000', '48.500000,2.500000']);
  // un seul arrêt : même lien que le guidage simple ; aucun : pas de lien
  assert.equal(gmapsRoute([p(1)]).url, gmapsUrl(p(1))); assert.equal(gmapsRoute([]).url, null);
  assert.equal(gmapsRoute([p(1)], home).home, true);
  // limite de Google : 9 étapes avant l'arrivée ; le retour n'est ajouté que s'il reste de la place
  const many = Array.from({ length: 14 }, (_, i) => p(i + 1));
  const big = gmapsRoute(many, home); assert.deepEqual([big.count, big.left, big.home, parts(big.url).length], [10, 4, false, 10]);
  const nine = gmapsRoute(many.slice(0, 9), home); assert.deepEqual([nine.count, nine.left, nine.home, parts(nine.url).length], [9, 0, true, 10]);
  assert.equal(gmapsRoute(many.slice(0, 10), home).home, false);
  assert.ok(gmapsRoute(many).url.length < 2048, 'limite de longueur des liens Google');
  // reste de la journée : ni les arrêts faits, ni les autres jours, ni ceux à placer
  const day = [p(1, { date: '2027-03-11', done: true }), p(2, { date: '2027-03-11' }), p(3, { date: '2027-03-12' }), p(4, { date: '2027-03-11', lat: null }), p(5, { date: '2027-03-11' }), p(6)];
  assert.deepEqual(restOfDay(day, day[1]).map((s) => s.id), ['s2', 's5']);
  assert.deepEqual(restOfDay([p(1, { day: 1 }), p(2, { day: 2 }), p(3, { day: 1 }), p(4, { date: '2027-03-11' })], { day: 1 }).map((s) => s.id), ['s1', 's3']);
});
test('tableau de bord : prochaine intervention des tournées', async () => {
  const { createApp } = await import('../server/app.js');
  const fs = await import('node:fs'), os = await import('node:os'), path = await import('node:path');
  const { nextIntervention } = await import('../server/tours.js');
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rd-next-'));
  const { db } = createApp({ dataDir, log: {} });
  try {
    const add = db.prepare("INSERT INTO users(username, email, password_hash, full_name, code, role) VALUES (?, ?, 'x', ?, ?, 'technicien')");
    const u1 = Number(add.run('n1@exemple.fr', 'n1@exemple.fr', 'Un', 'U1').lastInsertRowid);
    const u2 = Number(add.run('n2@exemple.fr', 'n2@exemple.fr', 'Deux', 'U2').lastInsertRowid);
    const tour = (owner, name, stops, when) => Number(db.prepare("INSERT INTO tours(owner_id, name, data, updated_at) VALUES (?, ?, ?, ?)").run(owner, name, JSON.stringify({ stops, plan: { onsite: 45, onsiteByType: { MES: 90 } } }), when).lastInsertRowid);
    const st = (id, date, extra = {}) => ({ id, site: 'Poste ' + id, city: 'Reims', date, lat: 49.25, lon: 4.03, done: false, ...extra });
    assert.equal(nextIntervention(db, u1, '2027-03-10'), null, 'aucune tournée');
    const a = tour(u1, 'Tournée A', [st('a1', '2027-03-08'), st('a2', '2027-03-09', { done: true }), st('a3', '2027-03-12', { type: 'MES' }), st('a4', '2027-03-11'), st('a5', '2027-03-11', { time: '09:30' }), st('a6', null)], '2027-03-01 08:00:00');
    tour(u1, 'Tournée B', [st('b1', '2027-03-11'), st('b2', '2027-03-05')], '2027-03-02 08:00:00');
    tour(u2, 'Autre technicien', [st('c1', '2027-03-10')], '2027-03-03 08:00:00');
    const r = nextIntervention(db, u1, '2027-03-10');
    // le 11 : tournée B (modifiée en dernier) avant A ; puis l'ordre de la tournée
    assert.equal(r.next.tour.name, 'Tournée B'); assert.equal(r.next.stop.id, 'b1'); assert.equal(r.next.stop.date, '2027-03-11');
    assert.deepEqual(r.next.day, { total: 1, done: 0, rank: 1 });
    assert.equal(r.next.tours, 2, 'deux tournées avec des interventions à venir : nom affiché');
    assert.deepEqual(r.overdue, { n: 2, tours: 2, from: '2027-03-05', tour: { id: r.overdue.tour.id, name: 'Tournée B' } }, 'a1 et b2 passées, a2 faite ne compte pas');
    // sans la tournée B : a4 (ordre de la tournée), 2 interventions ce jour-là
    db.prepare("DELETE FROM tours WHERE name = 'Tournée B'").run();
    const r2 = nextIntervention(db, u1, '2027-03-10');
    assert.equal(r2.next.stop.id, 'a4'); assert.equal(r2.next.tour.id, a); assert.deepEqual(r2.next.day, { total: 2, done: 0, rank: 1 });
    assert.equal(r2.next.onsite, 45); assert.equal(r2.next.stop.lat, 49.25); assert.equal(r2.next.tours, 1);
    assert.equal(r2.overdue.n, 1);
    assert.equal(r2.next.gmaps.count, 2, 'Google Maps : a4 et a5, les deux arrêts du 11');
    // a4 et a5 faites : a3 (type MES : 90 min)
    db.prepare('UPDATE tours SET data = ? WHERE id = ?').run(JSON.stringify({ stops: [st('a3', '2027-03-12', { type: 'MES' })], plan: { onsite: 45, onsiteByType: { MES: 90 } } }), a);
    const r3 = nextIntervention(db, u1, '2027-03-10');
    assert.equal(r3.next.stop.id, 'a3'); assert.equal(r3.next.onsite, 90); assert.equal(r3.overdue, null);
    // tout est fait ou passé non daté : rien
    db.prepare('UPDATE tours SET data = ? WHERE id = ?').run(JSON.stringify({ stops: [st('a3', '2027-03-12', { done: true }), st('a6', null)] }), a);
    assert.equal(nextIntervention(db, u1, '2027-03-10'), null);
  } finally { db.close(); fs.rmSync(dataDir, { recursive: true, force: true }); }
});
