// Import des listes / paramètres depuis le classeur modèle, et export d'un
// rapport (ou de toute la base) vers un classeur identique au logiciel Excel.
import { Workbook, numToCol } from './xlsx.js';
import { serialToDate, dateToSerial, isFormulaInput, parseNumber, toPlain } from '../shared/calc.js';
import { DONNEES_COLUMNS, FIELD, PRESSURE_READINGS, TEMP_READINGS, ANOMALIES_022, typeCode } from '../shared/schema.js';

const val = (c) => (c && typeof c === 'object' && 'v' in c ? c.v : c);
const clean = (v) => (v === null || v === undefined ? null : typeof v === 'string' ? v : v);
function col(cells, letter, from, to) {
  const out = [];
  for (let r = from; r <= to; r++) {
    const v = val(cells[`${letter}${r}`]);
    if (v !== null && v !== undefined && v !== '' && !(typeof v === 'object')) out.push(typeof v === 'number' ? String(v) : String(v));
  }
  return out;
}
function grouped(cells, letter, from, to) {
  // colonnes « en blocs » : un titre de groupe suivi d'éléments, séparés par une ligne vide
  const groups = [];
  let cur = null;
  let prevBlank = true;
  for (let r = from; r <= to; r++) {
    const raw = val(cells[`${letter}${r}`]);
    const v = raw === null || raw === undefined || raw === '' ? null : String(raw);
    if (v === null) { prevBlank = true; continue; }
    if (prevBlank) { cur = { group: v, items: [] }; groups.push(cur); } else cur.items.push(v);
    prevBlank = false;
  }
  return groups;
}
function table(cells, from, to) {
  const rows = [];
  for (let r = from; r <= to; r++) {
    rows.push(['B', 'C', 'D', 'E'].map((c) => {
      const v = val(cells[`${c}${r}`]);
      return typeof v === 'number' ? v : null;
    }));
  }
  return rows;
}
const toIso = (v) => (typeof v === 'number' ? serialToDate(v) : v ?? null);

export async function importTemplate(buffer) {
  const wb = await Workbook.load(buffer);
  for (const s of ['Saisie', 'Rapport', 'Données', 'Références', 'Listes', 'Incert']) {
    if (!wb.sheetPaths[s]) throw new Error(`Ce fichier n'est pas le logiciel VP VPE DCVG attendu (feuille « ${s} » absente).`);
  }
  const L = await wb.readSheet('Listes');
  const R = await wb.readSheet('Références');
  const RA = await wb.readSheet('Rapport');
  const AD = wb.sheetPaths['Adresse Détenteurs'] ? await wb.readSheet('Adresse Détenteurs') : {};

  const approbationGroups = grouped(L, 'G', 2, 119);
  const checksumGroups = grouped(L, 'AP', 2, 38);
  const lists = {
    conversions: col(L, 'B', 2, 7),
    fabDcvg: col(L, 'C', 2, 9),
    identDcvg: col(L, 'E', 2, 26),
    approbations: approbationGroups.flatMap((g) => g.items),
    approbationGroups,
    gaz: col(L, 'I', 2, 10),
    plagesT: col(L, 'K', 2, 20),
    plagesP: col(L, 'M', 2, 26),
    fabCompteur: col(L, 'O', 2, 12),
    identCompteur: col(L, 'Q', 2, 18),
    calibres: col(L, 'S', 2, 19),
    choix1: col(L, 'U', 2, 4),
    ouiNon: col(L, 'U', 2, 3),
    conformite: col(L, 'W', 2, 3),
    identEnreg: col(L, 'Y', 2, 7),
    fabEnreg: col(L, 'AA', 2, 4),
    motifs: col(L, 'AG', 2, 14),
    versions: col(L, 'AN', 2, 6),
    checksums: checksumGroups.flatMap((g) => g.items),
    checksumGroups,
    ajournement: col(L, 'AT', 2, 10),
    dreets: [],
    plagesTempAmb: [],
    detenteurs: col(AD, 'A', 2, 59),
    agencesGRT: [],
  };
  for (let r = 2; r <= 14; r++) {
    const region = val(L[`AR${r}`]);
    if (region) lists.dreets.push([String(region), String(val(L[`AS${r}`]) ?? '')]);
  }
  for (let r = 2; r <= 17; r++) {
    const name = val(L[`BA${r}`]);
    if (name === null || name === undefined) continue;
    const num = (v) => (typeof val(v) === 'number' ? val(v) : null);
    lists.plagesTempAmb.push([String(name), num(L[`BB${r}`]), num(L[`BC${r}`]), val(L[`BD${r}`]) ?? null]);
  }
  if (wb.sheetPaths['Fiches GRT']) {
    const xml = await wb.xml('Fiches GRT');
    const dv = /<dataValidation\b[^>]*sqref="D7[^"]*"[^>]*>\s*<formula1>"([^<]*)"<\/formula1>/.exec(xml);
    if (dv) lists.agencesGRT = dv[1].split(',').map((s) => s.trim()).filter(Boolean);
  }

  const refs = {
    dateFinValidite: toIso(val(R.C5)),
    responsableMaj: val(R.C6) ?? '',
    fichierParametres: val(R.C7) ?? '',
    referenceTableur: val(R.C8) ?? '',
    docsReference: [val(R.C13), val(R.C14), val(R.C15), val(R.C16)].filter(Boolean),
    procedure: val(R.C18) ?? '',
    rapportRef: val(R.C19) ?? '',
    constatRef: val(R.C20) ?? '',
    organisme: { nom: val(R.C22) ?? '', adresse: val(R.C23) ?? '', agrement: val(R.C24) ?? '' },
    verificateurTitre: val(R.C27) ?? '',
    categorie: val(R.C36) ?? 'Dispositif de conversion de volume de gaz',
    tolerance: val(R.C39) ?? 0.012,
    periodeNonTiers: val(R.C40) ?? 2,
    dateInitiale: toIso(val(R.C41)),
    periodeCompteur: val(R.C42) ?? 12,
    cheminSauvegarde: val(R.C45) ?? '',
    periodicite: val(R.C46) ?? '',
    adresseEntete: String(val(RA.C2) ?? '').trim(),
    mano: { ref: val(R.C53) ?? '', date: toIso(val(R.E53)), resolution: val(R.B56), derive: val(R.C56), table: table(R, 58, 87) },
    baro: { ref: val(R.C91) ?? '', date: toIso(val(R.E91)), resolution: val(R.B94), derive: val(R.C94), table: table(R, 96, 125) },
    temp: { ref: val(R.C129) ?? '', date: toIso(val(R.E129)), resolution: val(R.B132), derive: val(R.C132), table: table(R, 134, 163) },
  };

  // Logos (pas les signatures : chaque utilisateur dépose la sienne)
  const assets = {};
  const imgs = await wb.sheetImages('Rapport');
  const logo = imgs.find((i) => /^Image/i.test(i.name) && /\.(png|jpe?g)$/i.test(i.path));
  const cofrac = imgs.find((i) => /cofrac/i.test(i.name) && /\.(png|jpe?g)$/i.test(i.path));
  if (logo) assets.logo = { ext: logo.path.split('.').pop().toLowerCase(), data: await wb.file(logo.path) };
  if (cofrac) assets.cofrac = { ext: cofrac.path.split('.').pop().toLowerCase(), data: await wb.file(cofrac.path) };

  // Exemples de rapports déjà présents dans la base du classeur (facultatif)
  return { lists, refs, assets };
}

// ---------------------------------------------------------------------------
// Export
// ---------------------------------------------------------------------------

// Valeur à écrire dans une cellule de saisie, typée comme Excel l'aurait fait
async function inputCell(wb, key, raw) {
  const f = FIELD[key];
  if (raw === null || raw === undefined || raw === '') return null;
  const t = f ? (f.numeric ? 'number' : f.type) : 'number';
  if (t === 'date') return dateToSerial(raw);
  if (t === 'number' || t === 'int') {
    if (f && f.expr && isFormulaInput(raw)) return { f: String(raw).trim().replace(/^=/, '').replace(/,/g, '.') };
    const n = parseNumber(raw);
    return n;
  }
  return excelTyped(String(raw), await wb.isTextCell('Saisie', key));
}

// Excel convertit en nombre ce qui ressemble à un nombre lors de la frappe
function excelTyped(s, textCell) {
  if (textCell) return s;
  const t = s.trim();
  if (/^-?(0|[1-9]\d{0,14})(\.\d+)?$/.test(t)) return Number(t);
  return s;
}

function plain(v) {
  if (v === undefined) return null;
  if (v && typeof v === 'object' && v.err) return { err: v.err };
  return v;
}

// Ligne « Données » d'un rapport (valeurs collées par la macro « Enregistre »)
export async function donneesRow(wb, report) {
  const { inputs, computed } = report;
  const S = computed.S;
  const row = {};
  for (const [c, src] of DONNEES_COLUMNS) {
    if (src === 'rec') continue;
    let v = null;
    if (src.startsWith('S:')) {
      const key = src.slice(2);
      const f = FIELD[key];
      if (key in (S || {}) && (!f || f.type === 'computed' || key === 'C2')) v = plain(S[key]);
      else if (key === 'B11') v = inputs.B11 ?? null;
      else {
        const cellVal = await inputCell(wb, key, inputs[key]);
        v = cellVal && typeof cellVal === 'object' && cellVal.f !== undefined ? parseNumber(inputs[key]) : cellVal;
      }
      if (v === '') v = null;
    } else if (src === 'zbz') {
      const zb = parseNumber(inputs.C36), z = parseNumber(inputs.C92);
      v = typeof zb === 'number' && typeof z === 'number' && z !== 0 ? zb / z : (zb === null ? null : { err: '#DIV/0!' });
    } else if (src === 'verif') {
      const code = typeCode(inputs.B11);
      v = code === 'PE' ? 'Vérification périodique' : code === 'MES' ? 'Mise en service' : code === 'PAR' ? 'Vérification primitive après réparation' : false;
    } else if (src === 'verificateur') v = report.technicianCode || null;
    row[c] = v;
  }
  return row;
}

const DONNEES_COLS = DONNEES_COLUMNS.map(([c]) => c).filter((c) => c !== 'A');

async function writeReferences(wb, refs, technicianCode) {
  const map = {
    C5: dateToSerial(refs.dateFinValidite), C6: refs.responsableMaj, C7: refs.fichierParametres, C8: refs.referenceTableur,
    C18: refs.procedure, C19: refs.rapportRef, C20: refs.constatRef,
    C22: refs.organisme?.nom, C23: refs.organisme?.adresse, C24: refs.organisme?.agrement,
    C26: technicianCode || null, C27: refs.verificateurTitre, C36: refs.categorie,
    C39: refs.tolerance, C40: refs.periodeNonTiers, C41: dateToSerial(refs.dateInitiale), C42: refs.periodeCompteur,
  };
  (refs.docsReference || []).slice(0, 4).forEach((d, i) => { map[`C${13 + i}`] = d; });
  const sensors = [['mano', 53, 56, 58], ['baro', 91, 94, 96], ['temp', 129, 132, 134]];
  for (const [k, refRow, resRow, tableRow] of sensors) {
    const s = refs[k];
    if (!s) continue;
    map[`C${refRow}`] = s.ref; map[`E${refRow}`] = dateToSerial(s.date);
    map[`B${resRow}`] = s.resolution; map[`C${resRow}`] = s.derive;
    s.table.forEach((r, i) => {
      map[`B${tableRow + i}`] = r[0]; map[`C${tableRow + i}`] = r[1]; map[`D${tableRow + i}`] = r[2];
      if (r[3] !== null && r[3] !== undefined) map[`E${tableRow + i}`] = r[3];
    });
  }
  for (const k of Object.keys(map)) if (map[k] === undefined) map[k] = null;
  await wb.setCells('Références', map);
  if (refs.adresseEntete) {
    for (const s of ['Rapport', 'Constat']) if (wb.sheetPaths[s]) await wb.setCell(s, s === 'Rapport' ? 'C2' : 'C3', ' ' + refs.adresseEntete);
  }
}

async function writeSaisie(wb, report) {
  const { inputs } = report;
  const map = { A1: 1 };
  for (const key of Object.keys(FIELD)) {
    const f = FIELD[key];
    if (f.type === 'computed') continue;
    map[key] = await inputCell(wb, key, inputs[key]);
  }
  for (const k of [...PRESSURE_READINGS, ...TEMP_READINGS]) map[k] = await inputCell(wb, k, inputs[k]);
  await wb.setCells('Saisie', map);
}

async function writeAnnexes(wb, report) {
  const x = report.extra || {};
  const dateV = dateToSerial(report.inputs.C7);
  if (wb.sheetPaths['FOR SCE 022']) {
    const a = x.for022 || {};
    const map = { D31: dateV };
    if (a.region) map.B5 = a.region;
    ANOMALIES_022.forEach((_, i) => { map[`B${35 + i}`] = (a.anomalies || []).includes(i) ? 'X' : null; });
    map.B45 = a.autre ? 'X' : null;
    map.D45 = a.autre || null;
    map.D46 = a.commentaires || null;
    await wb.setCells('FOR SCE 022', map);
  }
  if (wb.sheetPaths['FOR SCE 119']) {
    const a = x.for119 || {};
    await wb.setCells('FOR SCE 119', {
      C16: a.nature || report.inputs.B11 || null, E37: a.cause || null, E39: a.commentaires || null, C42: dateV,
    });
  }
  if (wb.sheetPaths['Fiches GRT']) {
    const g = x.grt || {};
    const map = {};
    if (g.agence) map.D7 = g.agence;
    for (const k of ['D20', 'F20', 'H20', 'D21', 'F21', 'H21']) if (g[k] !== undefined && g[k] !== '') map[k] = parseNumber(g[k]);
    if (g.heureAvant) map.B26 = g.heureAvant;
    if (g.heureApres) map.B27 = g.heureApres;
    if (g.observations) map.A33 = g.observations;
    if (Object.keys(map).length) await wb.setCells('Fiches GRT', map);
  }
}

async function clearDonnees(wb, fromRow) {
  const D = await wb.readSheet('Données');
  const rows = new Set();
  for (const ref of Object.keys(D)) {
    const m = /^([A-Z]+)(\d+)$/.exec(ref);
    if (+m[2] >= fromRow && m[1] !== 'A') rows.add(+m[2]);
  }
  const empty = Object.fromEntries(DONNEES_COLS.map((c) => [c, null]));
  for (const r of rows) await wb.setRow('Données', r, empty);
}

// Un rapport -> classeur .xlsm identique au logiciel, positionné sur ce rapport
export async function exportReport(templateBuffer, report) {
  const wb = await Workbook.load(templateBuffer);
  await writeReferences(wb, report.refs, report.technicianCode);
  await writeSaisie(wb, report);
  await clearDonnees(wb, 6);
  const row = await donneesRow(wb, report);
  await wb.setRow('Données', 5, { A: { f: 'ROW()-4' }, ...row });
  await wb.setCell('Rapport', 'L1', 1);
  await writeAnnexes(wb, report);
  wb.forceRecalc();
  return wb.toBuffer();
}

// Toute la base -> feuille « Données » (triée comme la macro « Tri »)
export async function exportDatabase(templateBuffer, reports, currentRefs) {
  const wb = await Workbook.load(templateBuffer);
  if (currentRefs) await writeReferences(wb, currentRefs, null);
  const sorted = [...reports].sort((a, b) => {
    const d = String(a.inputs.C5 ?? '').localeCompare(String(b.inputs.C5 ?? ''));
    if (d) return d;
    const c = String(a.inputs.C3 ?? '').localeCompare(String(b.inputs.C3 ?? ''), 'fr', { sensitivity: 'base' });
    if (c) return c;
    return String(b.inputs.C7 ?? '').localeCompare(String(a.inputs.C7 ?? ''));
  });
  await clearDonnees(wb, 5 + sorted.length);
  let r = 5;
  for (const rep of sorted) {
    const row = await donneesRow(wb, rep);
    await wb.setRow('Données', r, { A: { f: 'ROW()-4' }, ...row });
    r++;
  }
  await wb.setCell('Rapport', 'L1', 1);
  wb.forceRecalc();
  return wb.toBuffer();
}

export { numToCol, toPlain };
