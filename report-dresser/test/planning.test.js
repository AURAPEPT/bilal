// Programmation annuelle : jours fériés, fenêtres de dates, répartition entre techniciens et par jour.
// Données 100 % fictives (positions tirées au hasard autour de deux points de départ).
import test from 'node:test';
import assert from 'node:assert/strict';
import { planYear, monthSpan, holidaysFR, easter, isoOf, dayNum, weekday, parseAbsences, techIndex } from '../shared/planning.js';
import { REGIONS, DEPT_NAMES, deptOf, deptOfPostcode, deptLabel, cleanDepts } from '../shared/departements.js';
import { rowsToStops, detectColumns, fieldOfHeader, parseMonth, sanitizeTour } from '../shared/tour.js';
import { isMonthFormat } from '../server/xlsx.js';
import { readTable } from '../server/tours.js';
import JSZip from 'jszip';

// générateur pseudo-aléatoire reproductible
const rnd = (seed) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const A = { lat: 49.25, lon: 4.03 }, B = { lat: 48.86, lon: 2.35 }; // deux agences fictives à ~140 km
const around = (c, n, r, pfx, extra = () => ({})) => Array.from({ length: n }, (_, i) => ({ id: `${pfx}${i + 1}`, lat: c.lat + (r() - 0.5) * 0.4, lon: c.lon + (r() - 0.5) * 0.6, type: 'VP', ...extra(i) }));
const techs = () => [
  { name: 'Jean Dupont', base: A, days: [1, 2, 3, 4, 5], minutes: 480 },
  { name: 'Marie Martin', base: B, days: [1, 2, 3, 4, 5], minutes: 480 },
];
const period = { from: '2027-01-01', to: '2027-12-31' };
const isWork = (iso) => { const d = dayNum(iso); return weekday(d) >= 1 && weekday(d) <= 5 && !holidaysFR(+iso.slice(0, 4)).includes(d); };

test('planification : Pâques, jours fériés, absences', () => {
  assert.equal(isoOf(easter(2026)), '2026-04-05');
  assert.equal(isoOf(easter(2027)), '2027-03-28');
  assert.deepEqual(holidaysFR(2027).map(isoOf), ['2027-01-01', '2027-03-29', '2027-05-01', '2027-05-06', '2027-05-08', '2027-05-17', '2027-07-14', '2027-08-15', '2027-11-01', '2027-11-11', '2027-12-25']);
  assert.equal(weekday(dayNum('2027-01-04')), 1, 'lundi');
  assert.deepEqual(parseAbsences('12/07/2027 au 06/08/2027 ; 24/12/2027\n2027-02-01 - 2027-02-05, n\'importe quoi'), {
    ranges: [{ from: '2027-07-12', to: '2027-08-06' }, { from: '2027-12-24', to: '2027-12-24' }, { from: '2027-02-01', to: '2027-02-05' }], bad: ["n'importe quoi"],
  });
  const t = techs();
  assert.equal(techIndex('Dupont', t), 0);
  assert.equal(techIndex('MARIE MARTIN', t), 1);
  assert.equal(techIndex('Paul', t), -1);
  for (const h of ['Technicien', 'Intervenant', 'Technicien affecté']) assert.equal(fieldOfHeader(h), 'tech', h);
  const rows = [['Commune', 'Technicien'], ['Reims', 'Dupont'], ['Épernay', '']];
  const st = rowsToStops(rows, 0, detectColumns(rows).map);
  assert.deepEqual(st.map((s) => s.tech), ['Dupont', undefined]);
});

test('planification : chacun son secteur, échéances, journées de travail', () => {
  const r = rnd(7);
  const stops = [
    ...around(A, 60, r, 'a', (i) => ({ date: isoOf(dayNum('2027-02-01') + i * 5) })),
    ...around(B, 60, r, 'b', (i) => ({ date: isoOf(dayNum('2027-02-03') + i * 5) })),
  ];
  const res = planYear(stops, techs(), { ...period, dateMode: 'deadline', before: 30 });
  assert.deepEqual(res.unplanned, []);
  assert.equal(Object.keys(res.byId).length, 120);
  // secteur : les postes autour de A vont à Jean, ceux autour de B à Marie
  assert.equal(stops.filter((s) => s.id[0] === 'a' && res.byId[s.id].tech === 0).length, 60);
  assert.equal(stops.filter((s) => s.id[0] === 'b' && res.byId[s.id].tech === 1).length, 60);
  for (const s of stops) {
    const p = res.byId[s.id];
    assert.ok(p.date <= s.date && dayNum(p.date) >= dayNum(s.date) - 30, `${s.id} : ${p.date} pour l'échéance ${s.date}`);
    assert.ok(isWork(p.date), `${s.id} : ${p.date} est un jour travaillé`);
  }
  for (const t of res.techs) for (const d of t.days) assert.ok(d.minutes <= 480, `${d.date} : ${d.minutes} min`);
  // regroupement : plusieurs postes par journée plutôt qu'un par jour
  assert.ok(res.techs[0].days.length < 40, `${res.techs[0].days.length} journées pour 60 postes`);
  // même entrée -> même résultat
  assert.deepEqual(planYear(stops, techs(), { ...period, dateMode: 'deadline', before: 30 }).byId, res.byId);
});

test('planification : charge lissée ou journées pleines, sans date', () => {
  const r = rnd(11);
  const stops = around(A, 80, r, 'x');
  const one = [techs()[0]];
  const spread = planYear(stops, one, { ...period, spread: true });
  const dense = planYear(stops, one, { ...period, spread: false });
  assert.equal(Object.keys(spread.byId).length, 80);
  assert.equal(Object.keys(dense.byId).length, 80);
  const months = (res) => new Set(Object.values(res.byId).map((p) => p.date.slice(5, 7))).size;
  assert.ok(months(spread) >= 10, `réparti sur ${months(spread)} mois`);
  assert.ok(months(dense) <= 3, `journées pleines : ${months(dense)} mois`);
  // dans les deux cas, des journées bien remplies (pas un aller-retour par poste)
  for (const res of [spread, dense]) assert.ok(res.techs[0].days.length <= 14, `${res.techs[0].days.length} journées`);
  assert.ok(Object.values(dense.byId).every((p) => p.date < '2027-02-01'), 'journées pleines : au plus tôt');
  // limite d'interventions par jour
  const cap = planYear(stops, one, { ...period, spread: false, maxPerDay: 2 });
  assert.ok(cap.techs[0].days.every((d) => d.ids.length <= 2));
});

test('planification : dates fixes, rendez-vous, absences, technicien imposé', () => {
  const r = rnd(3);
  const t = techs();
  t[0].off = [{ from: '2027-03-01', to: '2027-03-31' }];
  const stops = [
    { id: 'fix', ...A, date: '2027-06-15', type: 'MES' }, // mardi
    { id: 'rdv', ...A, date: '2027-06-16', time: '09:30' }, // heure de RDV : date imposée même en mode échéance
    { id: 'dim', ...A, date: '2027-06-13' }, // dimanche
    { id: 'mars', ...A, date: '2027-03-31' }, // Jean absent tout mars : Marie la prend
    { id: 'force', ...A, date: '2027-09-30', tech: 'Martin' }, // près de Jean, mais attribuée à Marie dans le fichier
    { id: 'inconnu', ...A, date: '2027-09-30', tech: 'Paul Personne' },
    { id: 'loin', lat: null, lon: null, date: '2027-05-01' },
    { id: 'hors', ...A, date: '2028-06-15' },
  ];
  const fixedRes = planYear(stops.filter((s) => ['fix', 'dim'].includes(s.id)), t, { ...period, dateMode: 'fixed' });
  assert.equal(fixedRes.byId.fix.date, '2027-06-15');
  assert.deepEqual(fixedRes.unplanned, [{ id: 'dim', reason: 'aucun technicien ne travaille ce jour-là' }]);
  const res = planYear(stops, t, { ...period, dateMode: 'deadline', before: 30 });
  assert.equal(res.byId.rdv.date, '2027-06-16');
  assert.equal(res.byId.mars.tech, 1);
  assert.ok(res.byId.mars.date >= '2027-03-01' && res.byId.mars.date <= '2027-03-31');
  assert.equal(res.byId.force.tech, 1);
  assert.equal(res.byId.inconnu.tech, 0);
  assert.deepEqual(res.unknownTechs, ['Paul Personne']);
  assert.deepEqual(res.unplanned.map((u) => u.id).sort(), ['hors', 'loin']);
  assert.match(res.unplanned.find((u) => u.id === 'loin').reason, /carte/);
  // échéance déjà dépassée avant la période : planifiée au début, signalée
  const lateRes = planYear([{ id: 'retard', ...A, date: '2026-11-30' }], t, { ...period });
  assert.ok(lateRes.byId.retard.date <= '2027-01-31');
  assert.deepEqual(lateRes.late, ['retard']);
  // trop d'interventions à date fixe pour une journée : l'autre technicien aide, le reste est signalé
  const many = around(A, 14, r, 'm', () => ({ date: '2027-06-15', duration: 90 }));
  const full = planYear(many, t, { ...period, dateMode: 'fixed' });
  const j = full.techs[0].days.find((d) => d.date === '2027-06-15'), m = full.techs[1].days.find((d) => d.date === '2027-06-15');
  assert.ok(j.minutes <= 480 && m && m.minutes <= 480);
  assert.equal(j.ids.length + m.ids.length + full.unplanned.length, 14);
  assert.ok(full.unplanned.length > 0 && full.unplanned.every((u) => /complète/.test(u.reason)));
  // trop loin pour une journée (≈ 480 km à vol d'oiseau : plus de 14 h de trajet aller-retour estimé)
  const far = planYear([{ id: 'loin', lat: 45.0, lon: 5.0 }], [techs()[0]], { ...period });
  // ≈ 230 km : autoroute au-delà de 20 km, l'aller-retour (≈ 7 h) et 45 min tiennent dans 8 h
  const mid = planYear([{ id: 'moyen', lat: 47.3, lon: 5.0 }], [techs()[0]], { ...period });
  assert.equal(mid.unplanned.length, 0);
  const slow = planYear([{ id: 'moyen', lat: 47.3, lon: 5.0 }], [techs()[0]], { ...period, speedFar: 50 });
  assert.match(slow.unplanned[0].reason, /trop loin/, 'à 50 km/h partout : trop loin');
  assert.match(far.unplanned[0].reason, /trop loin/);
});

test('planification : charge équilibrée entre techniciens d\'un même secteur', () => {
  const r = rnd(5);
  const stops = around({ lat: 49.05, lon: 3.2 }, 100, r, 'z');
  const t = [{ name: 'Un', base: { lat: 49.05, lon: 3.1 }, minutes: 480 }, { name: 'Deux', base: { lat: 49.05, lon: 3.3 }, minutes: 480 }];
  const res = planYear(stops, t, { ...period });
  const [a, b] = res.techs.map((x) => x.count);
  assert.equal(a + b, 100);
  assert.ok(Math.abs(a - b) <= 20, `${a} / ${b}`);
  // charge équilibrée, trois jours par semaine pour « Deux » : moins de charge
  t[1].days = [1, 3, 5];
  const res2 = planYear(stops, t, { ...period, balance: true });
  assert.ok(res2.techs[1].count < res2.techs[0].count, `${res2.techs[0].count} / ${res2.techs[1].count}`);
});

test('planification : par secteur ou charge équilibrée', () => {
  const r = rnd(21);
  // beaucoup d'interventions près de A, peu près de B
  const stops = [...around(A, 40, r, 'a'), ...around(B, 8, r, 'b')];
  const sect = planYear(stops, techs(), { ...period });
  assert.equal(stops.filter((s) => s.id[0] === 'a' && sect.byId[s.id].tech === 0).length, 40, 'par secteur : A garde tout son secteur');
  assert.equal(stops.filter((s) => s.id[0] === 'b' && sect.byId[s.id].tech === 1).length, 8);
  const bal = planYear(stops, techs(), { ...period, balance: true });
  const [x, y] = bal.techs.map((t) => t.count);
  // équilibré en temps de travail (trajets compris) : B reprend une partie du secteur de A
  assert.ok(y > 8 && x < 40, `équilibré : ${x} / ${y}`);
  const [ma, mb] = bal.techs.map((t) => t.minutes);
  assert.ok(Math.abs(ma - mb) / Math.max(ma, mb) < 0.35, `temps de travail ${ma} / ${mb} min`);
  // secteur saturé (journées courtes, beaucoup d'interventions longues) : l'autre technicien aide
  const heavy = around(A, 300, r, 'h', () => ({ duration: 120 }));
  const t = techs(); t[0].minutes = 240; t[1].base = { lat: 49.1, lon: 3.7 }; // second technicien à ~30 km
  const sat = planYear(heavy, t, { ...period });
  assert.ok(sat.techs[1].count > 0, `aide : ${sat.techs[1].count}`);
  assert.ok(sat.techs[0].count > sat.techs[1].count);
});

test('planification : performance (2 000 interventions, 4 techniciens)', () => {
  const r = rnd(99);
  const stops = Array.from({ length: 2000 }, (_, i) => ({ id: 'p' + i, lat: 48.4 + r() * 1.4, lon: 2 + r() * 2.6, date: isoOf(dayNum('2027-01-15') + Math.floor(r() * 340)) }));
  const t = [A, B, { lat: 48.5, lon: 3.5 }, { lat: 49.6, lon: 3.6 }].map((base, i) => ({ name: 'T' + i, base, minutes: 480 }));
  const t0 = Date.now();
  const res = planYear(stops, t, { ...period });
  const ms = Date.now() - t0;
  assert.ok(ms < 15000, `${ms} ms`);
  assert.equal(Object.keys(res.byId).length + res.unplanned.length, 2000);
  console.log(`# 2 000 interventions : ${ms} ms, ${res.unplanned.length} non planifiées, ${res.techs.map((x) => `${x.count} en ${x.days.length} j`).join(' / ')}`);
});

test('planification : échéances au mois et colonne d\'échéance', async () => {
  // lecture
  for (const [x, ym] of [['03/2027', '2027-03'], ['2027-03', '2027-03'], ['mars 2027', '2027-03'], ['Mars-27', '2027-03'], ['févr. 2027', '2027-02'],
    ['Nov-27', '2027-11'], ['juil. 27', '2027-07'], ['décembre 2027', '2027-12'], ['jui 2027', null], ['13/2027', null], ['12/05', null], ['15/03/2027', null], ['marché 2027', null]]) {
    assert.equal(parseMonth(x), ym, x);
  }
  assert.deepEqual(monthSpan('2027-02').map(isoOf), ['2027-02-01', '2027-02-28']);
  // plusieurs colonnes de dates : l'échéance l'emporte, une date passée n'est pas prise d'office
  assert.equal(fieldOfHeader('Date dernière visite'), null);
  assert.equal(fieldOfHeader('Date de mise en service'), null);
  assert.equal(fieldOfHeader('Prochaine VP'), 'date'); assert.equal(fieldOfHeader('Prochaine VPE'), 'date');
  assert.equal(fieldOfHeader('Date de réalisation prévue'), 'date');
  assert.equal(detectColumns([['Poste', 'Commune', 'Date', 'Échéance']]).map.date, 3);
  assert.equal(detectColumns([['Poste', 'Commune', 'Date dernière visite', 'Date échéance', 'Date création']]).map.date, 3);
  const { map } = detectColumns([['Poste', 'Commune', 'Échéance'], ['P1', 'Reims', 'mars 2027'], ['P2', 'Reims', '15/04/2027']]);
  const st = rowsToStops([['Poste', 'Commune', 'Échéance'], ['P1', 'Reims', 'mars 2027'], ['P2', 'Reims', '15/04/2027']], 0, map);
  assert.equal(st[0].month, '2027-03'); assert.equal(st[0].date, null); assert.equal(st[0].dateText, 'mars 2027');
  assert.equal(st[1].date, '2027-04-15'); assert.equal(st[1].month, undefined);

  // programmation : dans le mois de l'échéance (ou avant selon « au plus tôt »)
  const r = rnd(5);
  const stops = around(A, 30, r, 'm', () => ({ month: '2027-03' }));
  const res = planYear(stops, techs(), { ...period });
  assert.equal(res.unplanned.length, 0);
  for (const x of stops) { const d = res.byId[x.id].date; assert.ok(d >= '2027-03-01' && d <= '2027-03-31', d); }
  const early = planYear(stops, techs(), { ...period, before: 60 });
  for (const x of stops) { const d = early.byId[x.id].date; assert.ok(d >= isoOf(dayNum('2027-03-31') - 60) && d <= '2027-03-31', d); }
  const fixed = planYear(stops, techs(), { ...period, dateMode: 'fixed' });
  for (const x of stops) { const d = fixed.byId[x.id].date; assert.ok(d >= '2027-03-01' && d <= '2027-03-31', d); }
  const late = planYear([{ id: 'r', ...A, month: '2026-11' }], techs(), { ...period });
  assert.deepEqual(late.late, ['r']);

  // Excel : cellule date affichée au mois (« mmm-yy ») lue « MM/AAAA »
  assert.ok(isMonthFormat('mmm-yy') && isMonthFormat('[$-40C]mmmm\\ yyyy;@') && isMonthFormat('mm/yyyy'));
  assert.ok(!isMonthFormat('dd/mm/yyyy') && !isMonthFormat('m/d/yy') && !isMonthFormat('h:mm') && !isMonthFormat('mm:ss') && !isMonthFormat('0.00'));
  const serial = (iso) => Math.round((Date.parse(iso) - Date.UTC(1899, 11, 30)) / 864e5);
  const z = new JSZip();
  z.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>');
  z.file('xl/workbook.xml', '<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Année" sheetId="1" r:id="rId1"/></sheets></workbook>');
  z.file('xl/_rels/workbook.xml.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="worksheet" Target="worksheets/sheet1.xml"/></Relationships>');
  z.file('xl/styles.xml', '<?xml version="1.0"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="mmm\\-yy"/></numFmts><cellXfs count="3"><xf numFmtId="0"/><xf numFmtId="164" applyNumberFormat="1"/><xf numFmtId="14" applyNumberFormat="1"/></cellXfs></styleSheet>');
  const c = (ref, v, st) => (typeof v === 'number' ? `<c r="${ref}"${st ? ` s="${st}"` : ''}><v>${v}</v></c>` : `<c r="${ref}" t="inlineStr"><is><t>${v}</t></is></c>`);
  z.file('xl/worksheets/sheet1.xml', `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>
    <row r="1">${c('A1', 'Poste')}${c('B1', 'Commune')}${c('C1', 'Échéance')}</row>
    <row r="2">${c('A2', 'P1')}${c('B2', 'Reims')}${c('C2', serial('2027-03-01'), 1)}</row>
    <row r="3">${c('A3', 'P2')}${c('B3', 'Reims')}${c('C3', serial('2027-04-15'), 2)}</row></sheetData></worksheet>`);
  const [sh] = await readTable(await z.generateAsync({ type: 'nodebuffer' }));
  const xs = rowsToStops(sh.rows, sh.headerRow, sh.map);
  assert.equal(xs[0].month, '2027-03'); assert.equal(xs[0].dateText, '03/2027');
  assert.equal(xs[1].date, '2027-04-15');
});

test('planification : export de GMAO (DLV, PCE, n° de rue, X/Y, OT clôturés)', async () => {
  // en-têtes du même type qu'un export de programme DCVG ; valeurs 100 % fictives
  const serial = (iso) => Math.round((Date.parse(iso) - Date.UTC(1899, 11, 30)) / 864e5);
  const H = ['Statut Piloté', 'Programme', 'Mois DLV', 'DLV Compteur', 'DLV Convertisseur', 'Info de suivi', 'Annulation', 'Intervenant demandé', "Type d'inter. Demandée",
    'POSTE TECHNIQUE', 'PCE', 'CONTRAT', 'Statut poste GMAO', 'Désignation du poste technique', 'N° rue', 'Rue', 'Code postal', 'localité', 'Coordonnées X PDL', 'Coordonnées Y PDL',
    'Type de poste', 'Matricule', 'N° de série', 'DLV Convertisseur \r\nGMAO', 'Intervenant 2026', 'Ordre Travail', 'Statut OT', 'Date de référence', 'Adresse', 'Téléphone', 'Mail'];
  const row = (o) => H.map((h) => o[h] ?? '');
  const rows = [['SUIVI', '', '', '', '', '', '', '', '', 'INFO PDL'], H,
    row({ Programme: 'DCVG', 'Mois DLV': 'mars', 'DLV Compteur': serial('2028-05-02'), 'DLV Convertisseur': serial('2027-03-10'), 'POSTE TECHNIQUE': 'D00000-PDL00001', PCE: 'GI900001', CONTRAT: 'Actif',
      'Désignation du poste technique': 'USINE DÉMO', 'N° rue': 12, Rue: 'RUE DE LA DÉMO', 'Code postal': 51100, 'localité': 'REIMS', 'Coordonnées X PDL': 4.03, 'Coordonnées Y PDL': 49.25,
      'Type de poste': 'PRESSION AVAL REGLABLE', 'N° de série': '1234500901', 'Statut OT': 'LANC', 'Date de référence': serial('2029-03-10'), Adresse: ';;;51100 REIMS;', Téléphone: 'Contact Démo;33612345678;;', 'Statut poste GMAO': 'EN SERVICE' }),
    row({ Programme: 'DCVG', 'DLV Convertisseur': serial('2027-04-20'), PCE: 'GI900002', CONTRAT: 'Actif', 'Désignation du poste technique': 'CHAUFFERIE DÉMO', Rue: 'AVENUE DÉMO', 'Code postal': 51100, 'localité': 'REIMS',
      'Coordonnées X PDL': 0, 'Coordonnées Y PDL': 0, 'Statut OT': 'CLOT' }),
    row({ Programme: 'DCVG', 'DLV Convertisseur': serial('2027-05-05'), PCE: 'GI900003', CONTRAT: 'Inactif', 'Désignation du poste technique': 'ANCIEN SITE DÉMO', 'Code postal': 51100, 'localité': 'REIMS', 'Coordonnées X PDL': 4.04, 'Coordonnées Y PDL': 49.26 }),
    row({ Programme: 'DCVG', 'DLV Convertisseur': serial('2027-06-01'), PCE: 'GI900004', CONTRAT: 'Actif', Annulation: 'Oui', 'Désignation du poste technique': 'SITE ANNULÉ DÉMO', 'Code postal': 51100, 'localité': 'REIMS', 'Coordonnées X PDL': 4.05, 'Coordonnées Y PDL': 49.27, 'Statut OT': 'TCLO' }),
    row({ Programme: 'DCVG', 'DLV Convertisseur': serial('2027-06-15'), PCE: 'GI900005', CONTRAT: 'Actif', Annulation: 'non', 'Désignation du poste technique': 'SITE OUVERT DÉMO', 'Code postal': 51100, 'localité': 'REIMS', 'Coordonnées X PDL': 4.06, 'Coordonnées Y PDL': 49.28, 'Statut OT': 'LANC' }),
  ];
  const { headerRow, map } = detectColumns(rows);
  assert.equal(headerRow, 1);
  const named = Object.fromEntries(Object.entries(map).map(([k, c]) => [k, H[c]]));
  assert.equal(named.date, 'DLV Convertisseur', 'échéance du DCVG, pas celle du compteur ni la date de référence');
  assert.equal(named.gi, 'PCE'); assert.equal(named.site, 'Désignation du poste technique');
  assert.equal(named.number, 'N° rue'); assert.equal(named.address, 'Rue');
  assert.equal(named.lon, 'Coordonnées X PDL'); assert.equal(named.lat, 'Coordonnées Y PDL');
  assert.equal(named.serial, 'N° de série'); assert.equal(named.contact, 'Téléphone'); assert.equal(named.tech, 'Intervenant demandé');
  const st = rowsToStops(rows, headerRow, map);
  assert.equal(st.length, 5);
  assert.deepEqual([st[0].gi, st[0].site, st[0].address, st[0].postcode, st[0].city, st[0].date, st[0].lat, st[0].lon, st[0].geo, st[0].contact],
    ['GI900001', 'USINE DÉMO', '12 RUE DE LA DÉMO', '51100', 'REIMS', '2027-03-10', 49.25, 4.03, 'file', 'Contact Démo · 06 12 34 56 78']);
  assert.equal(st[0].closed, undefined);
  assert.equal(st[1].geo, 'pending', 'coordonnées 0 / 0 : adresse à placer'); assert.equal(st[1].address, 'AVENUE DÉMO');
  assert.match(st[1].closed, /Statut OT : CLOT/);
  assert.match(st[2].closed, /CONTRAT : Inactif/);
  assert.match(st[3].closed, /Annulation : Oui/);
  assert.equal(st[4].closed, undefined, '« non » dans Annulation, OT lancé : à programmer');
  // dans la tournée enregistrée, l'indication disparaît
  assert.equal(sanitizeTour({ stops: st }).stops[1].closed, undefined);
});

test('planification : interventions en retard nombreuses, placées plus tard plutôt que pas du tout', () => {
  const r = rnd(9);
  // 120 interventions longues déjà en retard pour un seul technicien : impossible en 30 jours
  const stops = around(A, 120, r, 'r', () => ({ date: '2026-11-15', duration: 180 }));
  const res = planYear(stops, [techs()[0]], { ...period });
  assert.equal(res.unplanned.length, 0, `non programmées : ${res.unplanned.length}`);
  assert.equal(res.late.length, 120);
  const dates = Object.values(res.byId).map((x) => x.date).sort();
  assert.equal(dates[0], '2027-01-04', 'dès le premier jour travaillé'); // 01/01 férié, 02-03 week-end
  assert.ok(dates.at(-1) > '2027-02-15', 'au-delà des 30 premiers jours : ' + dates.at(-1));
  // les plus urgentes d'abord : l'ordre des journées suit la date limite (toutes égales ici) sans trou
  const days = new Set(dates);
  assert.ok(days.size >= 40, `${days.size} journées`);
});

test('planification : aucun jour possible avant l\'échéance, programmée juste après', () => {
  // échéance le 1er janvier (férié) en début de période ; et une autre pendant l'absence du seul technicien
  const t = [{ ...techs()[0], off: [{ from: '2027-03-01', to: '2027-03-31' }] }];
  const res = planYear([{ id: 'jan', ...A, date: '2027-01-01' }, { id: 'mars', ...A, date: '2027-03-20' }, { id: 'fixe', ...A, date: '2027-03-10' }], t, { ...period, before: 10 });
  assert.equal(res.byId.jan.date, '2027-01-04');
  assert.equal(res.byId.mars.date, '2027-04-01', 'retour d\'absence');
  assert.equal(res.byId.fixe.date, '2027-04-01', 'échéance le 10/03 (fenêtre du 28/02, un dimanche) : absent, après');
  assert.deepEqual(res.late.sort(), ['fixe', 'jan', 'mars']);
  // date imposée pendant l'absence : laissée à placer à la main
  const fixed = planYear([{ id: 'fixe', ...A, date: '2027-03-10' }], t, { ...period, dateMode: 'fixed' });
  assert.match(fixed.unplanned[0].reason, /ne travaille ce jour-là/);
});

test('planification : départements et régions', () => {
  assert.equal(DEPT_NAMES.size, 101, '96 en métropole et 5 outre-mer');
  assert.equal(new Set(REGIONS.flatMap(([, l]) => l.map(([c]) => c))).size, 101, 'aucun département dans deux régions');
  assert.deepEqual(['51100', '01000', 'F-75008 Paris', '20000', '20137', '20200', '20600', '97400', '99999', '1234', '', null].map(deptOfPostcode), ['51', '01', '75', '2A', '2A', '2B', '2B', '974', '', '', '', '']);
  assert.equal(deptOf({ postcode: '', geoLabel: '1 Rue de l\'Exemple 21000 Dijon' }), '21', 'à défaut, code postal de l\'adresse trouvée');
  assert.equal(deptLabel(['90', '89', '71', '70', '58', '39', '25', '21', '52', '10']), 'Bourgogne-Franche-Comté, 10, 52');
  assert.equal(deptLabel([]), '');
  assert.deepEqual(cleanDepts(['75', '75', 'xx', 1]), ['75']);
});

test('planification : un secteur par technicien', () => {
  const r = rnd(5), near = around(A, 30, r, 'm', () => ({ postcode: '51100' })), idf = around(B, 30, r, 'p', () => ({ postcode: '75010' }));
  const stops = [...near, ...idf, { id: 'x1', lat: 47.32, lon: 5.04, postcode: '21000' }, { id: 'x2', lat: 49.2, lon: 4, postcode: '' }];
  // secteurs croisés exprès : le secteur passe avant la distance
  const T = techs(); T[0].depts = ['75', '92']; T[1].depts = ['51'];
  const res = planYear(stops, T, period);
  assert.ok(idf.every((s) => res.byId[s.id].tech === 0) && near.every((s) => res.byId[s.id].tech === 1));
  assert.deepEqual(res.unplanned, [{ id: 'x1', reason: 'aucun technicien pour ce secteur : Côte-d\'Or (21)', dept: '21' }]);
  assert.ok(res.byId.x2, 'sans code postal : au plus proche');
  // un technicien sans secteur prend le reste, pas les secteurs des autres
  const T2 = [...T, { name: 'Paul Démo', base: A, days: [1, 2, 3, 4, 5], minutes: 600 }];
  const res2 = planYear(stops, T2, period);
  assert.equal(res2.unplanned.length, 0);
  assert.equal(res2.byId.x1.tech, 2);
  assert.ok(near.every((s) => res2.byId[s.id].tech === 1));
  // le technicien écrit dans le fichier passe avant le secteur
  assert.equal(planYear([{ ...near[0], tech: 'Jean Dupont' }], T, period).byId.m1.tech, 0);
  // deux techniciens dans un même secteur : les deux peuvent y aller, personne d'autre
  const T3 = techs(); T3[0].depts = ['51']; T3[1].depts = ['51', '75'];
  const res3 = planYear([...near, ...idf], T3, period);
  assert.ok(near.every((s) => res3.byId[s.id].tech === 0), 'le plus proche des deux');
});

test('planification : entraide entre secteurs', () => {
  const T = techs(); T[0].depts = ['51']; T[1].depts = ['75'];
  T[0].off = [{ from: '2027-03-01', to: '2027-04-30' }];
  const s = { id: 'a', ...A, postcode: '51100', date: '2027-04-15' }, out = { id: 'b', lat: 48.6, lon: 2.6, postcode: '45000' };
  // sans entraide : après l'absence, signalée en retard
  const seul = planYear([s, out], T, { ...period, before: 20 });
  assert.equal(seul.byId.a.tech, 0); assert.ok(seul.byId.a.date > '2027-04-30' && seul.late.includes('a'));
  assert.deepEqual(seul.unplanned.map((u) => u.id), ['b']);
  // avec entraide : l'autre technicien, avant l'échéance ; hors secteur : le plus proche
  const aide = planYear([s, out], T, { ...period, before: 20, help: true });
  assert.equal(aide.byId.a.tech, 1); assert.ok(aide.byId.a.date <= '2027-04-15'); assert.equal(aide.late.length, 0);
  assert.equal(aide.byId.b.tech, 1); assert.equal(aide.unplanned.length, 0);
  // date imposée un jour d'absence : raison claire
  const fixe = planYear([s], T, { ...period, dateMode: 'fixed' });
  assert.deepEqual(fixe.unplanned, [{ id: 'a', reason: 'Jean Dupont ne travaille pas ce jour-là' }]);
  // secteur complet : le reste passe à l'autre technicien seulement avec l'entraide
  const beaucoup = Array.from({ length: 30 }, (_, i) => ({ id: `c${i}`, lat: A.lat + i / 500, lon: A.lon, postcode: '51100', date: '2027-02-05' }));
  const plein = planYear(beaucoup, T, { ...period, from: '2027-02-04', before: 1 }), partage = planYear(beaucoup, T, { ...period, from: '2027-02-04', before: 1, help: true });
  assert.ok(Object.values(plein.byId).every((x) => x.tech === 0) && plein.unplanned.length > 0);
  assert.ok(partage.unplanned.length < plein.unplanned.length && Object.values(partage.byId).some((x) => x.tech === 1));
});
