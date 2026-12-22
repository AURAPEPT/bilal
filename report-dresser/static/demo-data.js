// Démo de Report-dresser (npm run build:demo) : données 100 % inventées.
// Rien ne vient du classeur Excel de l'entreprise : fabricants, appareils, numéros
// d'approbation, étalons, clients et organisme sont fictifs. Seul le vocabulaire
// technique général (T / PT / PTZ, nature du gaz, OUI / NON, calibres G…) est réel.
import { getSetting, setSetting } from '../server/db.js';
import { hashPassword } from '../server/auth.js';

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
}
