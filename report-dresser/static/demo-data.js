// Démo de Report-dresser (npm run build:demo) : données 100 % inventées.
// Rien ne vient du classeur Excel de l'entreprise : fabricants, appareils, numéros
// d'approbation, étalons, clients et organisme sont fictifs. Seul le vocabulaire
// technique général (T / PT / PTZ, nature du gaz, OUI / NON, calibres G…) est réel.
import { getSetting, setSetting } from '../server/db.js';
import { hashPassword } from '../server/auth.js';
import { seedReports } from './demo-reports.js';

export const DEMO_ACCOUNT = { email: 'demo@exemple.fr', password: 'Demo2027ok' };

// table d'étalonnage fictive : [point, correction, incertitude, n° de ligne] sur 30 lignes
function table(points, corr, unc) {
  return Array.from({ length: 30 }, (_, i) => (i < points.length
    ? [points[i], corr(i, points[i]), unc, i + 1]
    : [null, null, null, i + 1]));
}
const round = (x, d) => Math.round(x * 10 ** d) / 10 ** d;

const groups = {
  approbations: [
    { group: 'CONV-A1', items: ['DÉMO-CET 01/2020', 'DÉMO-CET 01/2020 rév. 1'] },
    { group: 'CONV-A2 MID', items: ['DÉMO-MID 02/2021'] },
    { group: 'CONV-B1', items: ['DÉMO-CET 03/2019'] },
    { group: 'CONV-C1', items: ['DÉMO-CET 04/2022', 'DÉMO-CET 04/2022 rév. 2'] },
  ],
  checksums: [
    { group: 'CONV-A1', items: ['0D1A', '0D2B'] },
    { group: 'CONV-A2 MID', items: ['1E3C'] },
    { group: 'CONV-B1', items: ['2F4D'] },
    { group: 'CONV-C1', items: ['3A5E', '3A6F'] },
  ],
};

export const LISTS = {
  conversions: ['T', 'PT', 'PTZ'],
  fabDcvg: ['DÉMO INSTRUMENTS', 'EXEMPLE MÉTROLOGIE', 'FICTIF CONVERSION'],
  identDcvg: groups.approbations.map((g) => g.group),
  approbations: groups.approbations.flatMap((g) => g.items),
  approbationGroups: groups.approbations,
  gaz: ['NATUREL', 'PROPANE', 'AIR COMPRIME', 'AZOTE'],
  plagesT: ['-25 / +55', '-20 / +50', '-25 / +60'],
  plagesP: ['0,8/5', '1/10', '2/20'],
  fabCompteur: ['COMPTEURS DÉMO', 'EXEMPLE COMPTAGE'],
  identCompteur: ['CPT-D100', 'CPT-D200', 'CPT-E300'],
  calibres: ['G4', 'G6', 'G10', 'G16', 'G25', 'G40', 'G65', 'G100', 'G160', 'G250'],
  choix1: ['OUI', 'NON', 'MID'],
  ouiNon: ['OUI', 'NON'],
  conformite: ['CONFORME', 'NON CONFORME'],
  identEnreg: ['ENREG-D1', 'ENREG-D2'],
  fabEnreg: ['ENREGISTREURS DÉMO'],
  motifs: ['Autre', 'Hors tolérance', 'Appareil inaccessible', 'Scellement absent'],
  versions: ['V1', 'V2 Annule et remplace la version V1', 'V3 Annule et remplace la version V2'],
  checksums: groups.checksums.flatMap((g) => g.items),
  checksumGroups: groups.checksums,
  ajournement: ['Accès au poste impossible', 'Appareil en panne', 'Pièce de rechange manquante'],
  dreets: [['RÉGION DÉMO NORD', 'metrologie-nord@exemple.fr'], ['RÉGION DÉMO SUD', 'metrologie-sud@exemple.fr']],
  plagesTempAmb: [['CONV-A1', -25, 55, 'OK'], ['CONV-A2 MID', -25, 55, 'OK'], ['CONV-B1', -20, 50, 'OK'], ['CONV-C1', -25, 60, 'OK']],
  detenteurs: ["Client Démo 1, 1 rue de l'Exemple, 00000 Démoville", 'Client Démo 2, 2 avenue Fictive, 00000 Exempleville'],
  agencesGRT: ['Agence Démo Nord', 'Agence Démo Sud'],
};

export const REFS = {
  dateFinValidite: '2027-12-31',
  responsableMaj: 'Responsable Démo',
  fichierParametres: 'Paramètres de démonstration',
  referenceTableur: 'DÉMO-TAB-01',
  docsReference: ['Document de démonstration 1', 'Document de démonstration 2', 'Document de démonstration 3', 'Document de démonstration 4'],
  procedure: 'PROC-DÉMO-01',
  rapportRef: 'RAP-DÉMO-01',
  constatRef: 'CST-DÉMO-01',
  organisme: { nom: 'Organisme de démonstration', adresse: "1 rue de l'Exemple, 00000 Démoville", agrement: 'Agrément DÉMO-000' },
  verificateurTitre: 'Technicien vérificateur',
  categorie: 'Dispositif de conversion de volume de gaz',
  tolerance: 0.01,
  periodeNonTiers: 2,
  dateInitiale: '2020-01-01',
  periodeCompteur: 24,
  cheminSauvegarde: '',
  periodicite: '2 ans',
  adresseEntete: "Organisme de démonstration — 1 rue de l'Exemple, 00000 Démoville",
  // étalons fictifs (pression en Pa, température en °C)
  mano: { ref: 'MANO-DEMO', date: '2026-06-01', resolution: 100, derive: 50,
    table: table(Array.from({ length: 22 }, (_, i) => i * 100000), (i) => round(30 + 15 * Math.sin(i), 1), 250) },
  baro: { ref: 'BARO-DEMO', date: '2026-06-01', resolution: 10, derive: 0.1,
    table: table(Array.from({ length: 22 }, (_, i) => 80000 + i * 1500), (i) => round(-80 + 5 * Math.cos(i), 1), 90) },
  temp: { ref: 'TEMP-DEMO', date: '2026-06-01', resolution: 0.01, derive: 0.05,
    table: table([-40, -20, 0, 20, 40, 70], (i) => round(0.02 * (i - 2), 3), 0.1) },
};

// clients proposés à la saisie (« Nom du demandeur »)
export const CLIENTS = [
  { name: 'Client Démo 1', address: "1 rue de l'Exemple, 00000 Démoville", departement: '51' },
  { name: 'Client Démo 2', address: '2 avenue Fictive, 00000 Exempleville', departement: '08' },
];

// tournées de démonstration (n° GI fictifs) : postes fictifs placés au centre de communes (coordonnées du
// service de géocodage de l'IGN). [jour (0 = aujourd'hui), poste, code postal, commune, lat, lon, type, heure, remarque]
const DEMO_TOURS = [
  {
    key: 'marne-2', replaces: 'Tournée de démonstration (Marne)', gi: 101,
    name: 'Tournée de démonstration (Marne)', serial: 1234500101, start: null, roundTrip: false,
    stops: [
      [0, 'Poste démo Reims Nord', '51100', 'Reims', 49.250948, 4.055595, 'VPE', '', 'Exemple fictif : clé à demander au gardien'],
      [0, 'Poste démo Tinqueux', '51430', 'Tinqueux', 49.249951, 3.989012, 'VPE'],
      [0, 'Poste démo Rilly', '51500', 'Rilly-la-Montagne', 49.164556, 4.04197, 'VPE'],
      [0, 'Poste démo Épernay Sud', '51200', 'Épernay', 49.040236, 3.960527, 'VPE'],
      [0, 'Poste démo Avize', '51190', 'Avize', 48.974335, 4.021232, 'MES'],
      [1, 'Poste démo Châlons Est', '51000', 'Châlons-en-Champagne', 48.955254, 4.368278, 'VPE'],
      [1, 'Poste démo Saint-Martin', '51520', 'Saint-Martin-sur-le-Pré', 48.978525, 4.342294, 'VPE'],
      [1, 'Poste démo Mourmelon', '51400', 'Mourmelon-le-Grand', 49.138444, 4.364571, 'VPE'],
      [1, 'Poste démo Vitry Ouest', '51300', 'Vitry-le-François', 48.726332, 4.593002, 'VPE'],
      [1, 'Poste démo Sainte-Menehould', '51800', 'Sainte-Menehould', 49.099215, 4.936022, 'VPE'],
      [2, 'Poste démo Sézanne Nord', '51120', 'Sézanne', 48.718482, 3.721712, 'VPE'],
      [2, 'Poste démo Montmirail', '51210', 'Montmirail', 48.868633, 3.557524, 'MES'],
      [2, 'Poste démo Fismes', '51170', 'Fismes', 49.308235, 3.688225, 'VPE'],
    ],
  },
  {
    // deux journées simples, déjà dans le meilleur ordre (calcul par la route) : une boucle à l'ouest,
    // une boucle à l'est, départ et retour à l'agence, 45 min d'intervention par poste (60 pour une MES)
    key: 'idf-3', replaces: 'Tournée de démonstration (Île-de-France)', gi: 201,
    name: 'Tournée de démonstration (Île-de-France)', serial: 1234500201,
    start: { label: 'Agence démo (Rungis)', lat: 48.749989, lon: 2.351473 }, roundTrip: true,
    plan: { objective: 'balanced', startTime: '08:00', onsite: 45 },
    stops: [
      [0, 'Poste démo Versailles', '78000', 'Versailles', 48.802928, 2.121128, 'VPE', '', 'Exemple fictif : accès par le parking'],
      [0, 'Poste démo Saint-Germain', '78100', 'Saint-Germain-en-Laye', 48.923869, 2.111227, 'VPE'],
      [0, 'Poste démo Rueil', '92500', 'Rueil-Malmaison', 48.874531, 2.180455, 'VPE'],
      [0, 'Poste démo Nanterre', '92000', 'Nanterre', 48.898095, 2.202314, 'MES'],
      [0, 'Poste démo Boulogne', '92100', 'Boulogne-Billancourt', 48.836976, 2.242716, 'VPE'],
      [1, 'Poste démo Créteil', '94000', 'Créteil', 48.784506, 2.452976, 'VPE'],
      [1, 'Poste démo Champigny', '94500', 'Champigny-sur-Marne', 48.817209, 2.521265, 'VPE'],
      [1, 'Poste démo Noisy-le-Grand', '93160', 'Noisy-le-Grand', 48.840106, 2.551491, 'MES'],
      [1, 'Poste démo Montreuil', '93100', 'Montreuil', 48.863728, 2.449364, 'VPE'],
      [1, 'Poste démo Ivry', '94200', 'Ivry-sur-Seine', 48.812752, 2.386427, 'VPE'],
    ],
  },
];
// ajoute les tournées de démonstration pas encore proposées (une tournée supprimée ne revient pas) ;
// une nouvelle version d'une tournée de démonstration remplace l'ancienne
const LEGACY = { 'Tournée de démonstration (Marne)': 'marne', 'Tournée de démonstration (Île-de-France)': 'idf-1' };
// contacts fictifs : numéros réservés par l'Arcep aux œuvres de fiction (06 39 98 …)
const demoContact = (i) => `${['Jean Dupont', 'Marie Martin'][i % 2]} · 06 39 98 00 ${String(i + 1).padStart(2, '0')}`;
function seedTours(db) {
  const owner = db.prepare('SELECT id FROM users ORDER BY id LIMIT 1').get();
  if (!owner) return;
  // démo ouverte avant cette liste : la tournée de la Marne avait déjà été proposée
  const saved = getSetting(db, 'demoTours') || (db.prepare('SELECT COUNT(*) n FROM tours').get().n ? ['marne'] : []);
  const done = saved.map((k) => LEGACY[k] || k);
  const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
  for (const t of DEMO_TOURS) {
    if (done.includes(t.key)) continue;
    const stops = t.stops.map(([d, site, postcode, city, lat, lon, type, time = '', note = ''], i) => ({
      id: 's' + (i + 1), gi: 'GI' + String(t.gi + i).padStart(4, '0'), site, address: '', postcode, city, date: day(d), time, serial: String(t.serial + i), type, client: 'Client Démo 1',
      contact: demoContact(i), note, lat, lon, geo: 'ok', geoLabel: city, done: false, day: null,
    }));
    const data = JSON.stringify({ stops, start: t.start, roundTrip: t.roundTrip, ...(t.plan ? { plan: t.plan } : {}), source: { file: 'exemple fictif', sheet: '' } });
    const old = t.replaces && db.prepare('SELECT id FROM tours WHERE name = ? ORDER BY id LIMIT 1').get(t.replaces);
    if (old) db.prepare("UPDATE tours SET name = ?, data = ?, updated_at = datetime('now') WHERE id = ?").run(t.name, data, old.id);
    else db.prepare('INSERT INTO tours(owner_id, name, data) VALUES (?, ?, ?)').run(owner.id, t.name, data);
    done.push(t.key);
  }
  setSetting(db, 'demoTours', [...new Set(done)]);
}
// démo déjà ouverte : les interventions d'exemple étaient notées « VP » au lieu de « VPE » ; seul le type change,
// les arrêts faits, l'ordre et les rapports commencés sont gardés
function renameVpe(db) {
  if (getSetting(db, 'demoVpe')) return;
  for (const t of db.prepare('SELECT id, data FROM tours').all()) {
    const d = JSON.parse(t.data);
    const old = (d.stops || []).filter((s) => s.type === 'VP' && /^12345000|^1234500[1-3]\d\d$/.test(s.serial || ''));
    if (!old.length) continue;
    for (const s of old) s.type = 'VPE';
    const by = d.plan?.onsiteByType;
    if (by && by.VP !== undefined && !d.stops.some((s) => s.type === 'VP')) { by.VPE ??= by.VP; delete by.VP; }
    db.prepare('UPDATE tours SET data = ? WHERE id = ?').run(JSON.stringify(d), t.id);
  }
  setSetting(db, 'demoVpe', true);
}

// démo déjà ouverte : contact fictif ajouté aux interventions d'exemple qui n'en ont pas (boutons « Appeler » et « SMS »)
function addContacts(db) {
  if (getSetting(db, 'demoContacts')) return;
  for (const t of db.prepare('SELECT id, data FROM tours').all()) {
    const d = JSON.parse(t.data);
    let n = 0;
    (d.stops || []).forEach((s, i) => { if (!s.contact && /^1234500[1-3]\d\d$/.test(s.serial || '')) { s.contact = demoContact(i); n++; } });
    if (n) db.prepare('UPDATE tours SET data = ? WHERE id = ?').run(JSON.stringify(d), t.id);
  }
  setSetting(db, 'demoContacts', true);
}

// première ouverture de la démo : compte, listes et paramètres fictifs
export function seedDemo(db) {
  if (db.prepare('SELECT COUNT(*) n FROM users').get().n === 0) {
    const { email, password } = DEMO_ACCOUNT;
    db.prepare('INSERT INTO users(username, password_hash, full_name, code, email, role) VALUES (?, ?, ?, ?, ?, ?)')
      .run(email, hashPassword(password), 'Compte Démo', 'C.DEMO', email, 'admin');
  }
  if (!getSetting(db, 'refs')) {
    setSetting(db, 'lists', LISTS);
    setSetting(db, 'refs', REFS);
    setSetting(db, 'templateMeta', { uploadedAt: new Date().toISOString(), size: 0, by: 'Démo', name: 'Démo : listes fictives, sans classeur Excel' });
    setSetting(db, 'clientDirectory', CLIENTS);
  }
  seedTours(db);
  renameVpe(db);
  addContacts(db);
  seedReports(db);
}
