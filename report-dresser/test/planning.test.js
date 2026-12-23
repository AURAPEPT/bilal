// Programmation annuelle : jours fériés, fenêtres de dates, répartition entre techniciens et par jour.
// Données 100 % fictives (positions tirées au hasard autour de deux points de départ).
import test from 'node:test';
import assert from 'node:assert/strict';
import { planYear, holidaysFR, easter, isoOf, dayNum, weekday, parseAbsences, techIndex } from '../shared/planning.js';
import { rowsToStops, detectColumns, fieldOfHeader } from '../shared/tour.js';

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
  // trop loin pour une journée (≈ 230 km à vol d'oiseau : plus de 6 h de trajet aller-retour estimé)
  const far = planYear([{ id: 'loin', lat: 47.3, lon: 5.0 }], [techs()[0]], { ...period });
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
