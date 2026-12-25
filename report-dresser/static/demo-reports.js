// Démo : rapports 100 % fictifs, pour montrer le tableau de bord, les appareils et les échéances.
// Les relevés sont inventés puis calculés par l'application, comme une vraie saisie ; clients, postes,
// numéros et étalons n'existent pas.
import { getSetting, setSetting } from '../server/db.js';
import { computeReport, summaryOf } from '../server/reports.js';
import { isDayOff, nextWorkday } from '../shared/planning.js';

const DAY = 86400000;
const iso = (t) => new Date(t).toISOString().slice(0, 10);

// [il y a … jours, type, poste, code postal, commune, client (0/1), n° de série (fin), modèle, pression (bar rel.), température (°C), erreur visée (%), motif du refus]
// Les cinq premiers appareils sont ceux de la tournée de démonstration : leur VPE annuelle arrive à échéance.
const REPORTS = [
  [363, 'Vérification périodique', 'Poste démo Versailles', '78000', 'Versailles', 0, 201, 0, 3.02, 12.4, 0.12],
  [361, 'Vérification périodique', 'Poste démo Saint-Germain', '78100', 'Saint-Germain-en-Laye', 0, 202, 1, 3.98, 11.2, -0.21],
  [356, 'Vérification périodique', 'Poste démo Rueil', '92500', 'Rueil-Malmaison', 0, 203, 0, 2.51, 9.8, 0.08],
  [355, 'Vérification périodique', 'Poste démo Boulogne', '92100', 'Boulogne-Billancourt', 0, 205, 3, 4.44, 10.5, 0.3],
  [352, 'Vérification périodique', 'Poste démo Créteil', '94000', 'Créteil', 0, 206, 0, 3.27, 12.9, -0.05],
  [345, 'Vérification périodique', 'Poste démo Meaux', '77100', 'Meaux', 1, 301, 1, 3.9, 8.7, 0.17],
  [338, 'Vérification périodique', 'Poste démo Melun', '77000', 'Melun', 1, 302, 0, 2.2, 9.1, -0.14],
  [331, 'Mise En Service', 'Poste démo Évry', '91000', 'Évry-Courcouronnes', 1, 303, 3, 3.05, 10.1, 0.04],
  [322, 'Vérification périodique', 'Poste démo Pontoise', '95300', 'Pontoise', 0, 304, 0, 4.12, 7.6, 0.26],
  [274, 'Vérification périodique', 'Poste démo Argenteuil', '95100', 'Argenteuil', 0, 305, 1, 3.3, 13.8, -0.09],
  [236, 'Mise En Service', 'Poste démo Massy', '91300', 'Massy', 1, 306, 3, 2.75, 15.9, 0.11],
  [231, 'Vérification périodique', 'Poste démo Palaiseau', '91120', 'Palaiseau', 1, 307, 0, 3.61, 16.2, 0.19],
  [188, 'Vérification périodique', 'Poste démo Poissy', '78300', 'Poissy', 0, 308, 1, 3.15, 18.4, 1.64, 'Hors tolérance'],
  [181, 'Vérification Primitive après réparation', 'Poste démo Poissy', '78300', 'Poissy', 0, 308, 1, 3.18, 18.9, 0.07],
  [143, 'Vérification périodique', 'Poste démo Mantes', '78200', 'Mantes-la-Jolie', 0, 309, 3, 4.6, 19.3, -0.18],
  [104, 'Mise En Service', 'Poste démo Torcy', '77200', 'Torcy', 1, 310, 0, 2.95, 17.5, 0.02],
  [97, 'Vérification périodique', 'Poste démo Chelles', '77500', 'Chelles', 1, 311, 0, 3.44, 16.8, 0.22],
  [58, 'Vérification périodique', 'Poste démo Corbeil', '91100', 'Corbeil-Essonnes', 1, 312, 1, 3.7, 13.1, -0.11],
  [24, 'Mise En Service', 'Poste démo Sarcelles', '95200', 'Sarcelles', 0, 313, 3, 2.62, 10.9, 0.15],
  [11, 'Vérification périodique', 'Poste démo Bobigny', '93000', 'Bobigny', 0, 314, 0, 3.83, 9.4, 0.09],
];
const MODELS = [
  ['CONV-A1', 'DÉMO INSTRUMENTS', 'DÉMO-CET 01/2020', '0D1A', '-25 / +55'],
  ['CONV-A2 MID', 'DÉMO INSTRUMENTS', 'DÉMO-MID 02/2021', '1E3C', '-25 / +55'],
  ['CONV-B1', 'EXEMPLE MÉTROLOGIE', 'DÉMO-CET 03/2019', '2F4D', '-20 / +50'],
  ['CONV-C1', 'FICTIF CONVERSION', 'DÉMO-CET 04/2022', '3A5E', '-25 / +60'],
];
const CLIENTS = [['Client Démo 1', "1 rue de l'Exemple, 00000 Démoville", '51'], ['Client Démo 2', '2 avenue Fictive, 00000 Exempleville', '08']];
const DETENTEURS = ["Client Démo 1, 1 rue de l'Exemple, 00000 Démoville", 'Client Démo 2, 2 avenue Fictive, 00000 Exempleville'];

// saisie complète d'un rapport fictif ; le volume final est calé pour obtenir l'erreur visée
export function demoInputs(row, i, refs, now = Date.now()) {
  const [ago, type, site, cp, city, cli, serial, model, p, t, err, motif] = row;
  const day = iso(now - ago * DAY), at = Date.parse(isDayOff(day) ? nextWorkday(day) : day), m = MODELS[model], ptz = 0.99; // jour ouvré
  const inputs = {
    B11: type, C3: CLIENTS[cli][0], C4: CLIENTS[cli][1], C5: CLIENTS[cli][2], C6: `${site}, ${cp} ${city}`, C7: iso(at), C8: DETENTEURS[cli], C9: `GI${String(401 + i).padStart(4, '0')}`, C10: 'V1',
    ...(type === 'Vérification périodique' ? { C13: iso(at - 364 * DAY) } : {}), C15: iso(at + (900 + i * 37) * DAY), C16: 'OUI', C17: 'OUI', C19: 'OUI', C20: 'OUI', C21: 'OUI', C22: 'OUI', C23: m[2], C24: '1.0', C25: m[3],
    C28: '1', C29: 'PTZ', C30: m[0], C31: m[1], C32: String(1234500000 + serial), C33: '273.15', C34: '1.01325', C35: 'NATUREL', C36: '1', C37: '1', C38: m[4], C39: '0,8/5', C52: `P-${serial}`, C53: '0,8/5', C54: `T-${serial}`,
    C57: 'CPT-D100', C58: 'COMPTEURS DÉMO', C59: `CPT-${serial}`, C61: ['G65', 'G100', 'G160'][i % 3], C62: String(2016 + (i % 8)), C63: '1',
    C76: '1', C77: String(p + 1.01), C78: String(p + 1.01), C79: String(t), C80: String(ptz), C85: '1.012', C89: String(Math.round(t + 2)), C92: String(ptz),
    C96: '2000', C97: '3000', C98: '5000', C99: '9000', C105: 'CONFORME', C106: 'CONFORME', C107: 'CONFORME', C108: 'CONFORME', C118: 'OUI', C142: `D-${String(100 + i)}`,
    C141: 'Rapport fictif de démonstration.', ...(motif ? { C114: motif } : {}),
  };
  [-0.002, 0, 0.002].forEach((d, k) => { inputs[`X${146 + k}`] = String(Math.round((p + d) * 1000) / 1000); inputs[`X${161 + k}`] = String(Math.round((t + d * 10) * 100) / 100); });
  const c = computeReport(inputs, refs).S.C102; // facteur de correction théorique
  if (typeof c === 'number') { inputs.C99 = String(Math.round(5000 + 1000 * c * (1 + err / 100))); inputs.C76 = String(Math.round(c * 1e4) / 1e4); }
  return inputs;
}

export function seedReports(db) {
  if (getSetting(db, 'demoReports')) return;
  const refs0 = getSetting(db, 'refs'), lists = getSetting(db, 'lists');
  const user = db.prepare('SELECT id FROM users ORDER BY id LIMIT 1').get();
  if (!refs0 || !user) return;
  setSetting(db, 'demoReports', true);
  if (db.prepare('SELECT COUNT(*) n FROM reports').get().n) return; // rapports déjà faits pendant un essai : on n'y touche pas
  const refs = { ...refs0, plagesTempAmb: lists?.plagesTempAmb || [] };
  REPORTS.forEach((row, i) => {
    const inputs = demoInputs(row, i, refs);
    const computed = computeReport(inputs, refs), sum = summaryOf(inputs, computed);
    const when = `${inputs.C7} 15:00:00`;
    const cols = Object.keys(sum);
    db.prepare(`INSERT INTO reports(${cols.join(', ')}, inputs, computed, refs, extra, technician_id, created_by, status, validated_by, validated_at, emission_date, created_at, updated_at)
      VALUES (${cols.map(() => '?').join(', ')}, ?, ?, ?, ?, ?, ?, 'valide', ?, ?, ?, ?, ?)`)
      .run(...Object.values(sum), JSON.stringify(inputs), JSON.stringify(computed), JSON.stringify(refs), JSON.stringify({ clientAbsent: true }), user.id, user.id, user.id, when, inputs.C7, when, when);
  });
}
export { REPORTS };
