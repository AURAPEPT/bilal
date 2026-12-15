// Report-dresser — moteur de calcul.
// Reproduction des formules des feuilles « Saisie » et « Incert » du logiciel
// VP VPE DCVG version 16. Les références de cellules d'origine sont indiquées
// en commentaire pour chaque formule.
//
// Conventions (sémantique Excel) :
//  - cellule vide = null : vaut 0 dans un calcul et "" dans une comparaison ;
//  - une erreur Excel (#DIV/0!, #N/A, #VALUE!, #REF!) est levée par exception
//    (classe XlError) et se propage comme dans Excel ; ISERROR/IFERROR = try/catch.

import { PTZ_TYPES, typeCode, ALL_FIELDS } from './schema.js';

export class XlError extends Error {
  constructor(code) { super(code); this.code = code; }
}
const XL = (code) => new XlError(code);
export const isErr = (v) => v instanceof XlError || (v && typeof v === 'object' && v.err);
export const errCode = (v) => (v instanceof XlError ? v.code : v && v.err);

// Évalue une formule ; renvoie l'erreur comme valeur si elle échoue.
function cell(fn) {
  try { return fn(); } catch (e) { if (e instanceof XlError) return e; throw e; }
}
function iferror(fn, alt) {
  try { const v = fn(); if (isErr(v)) return alt; return v; } catch (e) { if (e instanceof XlError) return alt; throw e; }
}
function iserror(fn) {
  try { return isErr(fn()); } catch (e) { if (e instanceof XlError) return true; throw e; }
}

// Valeur numérique d'une cellule (comme un opérateur arithmétique Excel)
function N(v) {
  if (isErr(v)) throw (v instanceof XlError ? v : XL(v.err));
  if (v === null || v === undefined) return 0;
  if (typeof v === 'number') { if (!Number.isFinite(v)) throw XL('#NUM!'); return v; }
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'string') {
    const s = v.trim();
    if (s === '') throw XL('#VALUE!');
    const n = Number(s);
    if (Number.isFinite(n)) return n;
    throw XL('#VALUE!');
  }
  throw XL('#VALUE!');
}
// Propage l'erreur éventuelle d'une cellule
function V(v) { if (isErr(v)) throw (v instanceof XlError ? v : XL(v.err)); return v; }
const isBlank = (v) => v === null || v === undefined || v === '';
// Comparaison "=" d'Excel
function eq(a, b) {
  V(a); V(b);
  const an = a === null || a === undefined ? null : a;
  const bn = b === null || b === undefined ? null : b;
  if (an === null && bn === null) return true;
  if (an === null) return bn === '' || bn === 0 || bn === false;
  if (bn === null) return an === '' || an === 0 || an === false;
  if (typeof an === 'string' && typeof bn === 'string') return an.toLowerCase() === bn.toLowerCase();
  return an === bn;
}
const ne = (a, b) => !eq(a, b);
function div(a, b) { const d = N(b); if (d === 0) throw XL('#DIV/0!'); return N(a) / d; }
function num(x) { if (!Number.isFinite(x)) throw XL(Number.isNaN(x) ? '#NUM!' : '#DIV/0!'); return x; }
function sqrt(x) { const n = N(x); if (n < 0) throw XL('#NUM!'); return Math.sqrt(n); }
function sum(...vals) { let s = 0; for (const v of vals) { V(v); if (typeof v === 'number') s += v; } return s; }
function max(...vals) {
  let m = null;
  for (const v of vals) { V(v); if (typeof v === 'number') m = m === null ? v : Math.max(m, v); }
  return m === null ? 0 : m;
}
function average(vals) {
  const nums = vals.filter((v) => { V(v); return typeof v === 'number'; });
  if (!nums.length) throw XL('#DIV/0!');
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}
function sumsq(...vals) { let s = 0; for (const v of vals) { V(v); if (typeof v === 'number') s += v * v; } return s; }
// SLOPE / INTERCEPT d'Excel (paires numériques uniquement)
function pairs(ys, xs) {
  const p = [];
  for (let i = 0; i < ys.length; i++) {
    V(ys[i]); V(xs[i]);
    if (typeof ys[i] === 'number' && typeof xs[i] === 'number') p.push([xs[i], ys[i]]);
  }
  return p;
}
function slope(ys, xs) {
  const p = pairs(ys, xs);
  if (p.length < 2) throw XL('#DIV/0!');
  const mx = p.reduce((a, q) => a + q[0], 0) / p.length;
  const my = p.reduce((a, q) => a + q[1], 0) / p.length;
  let sxy = 0, sxx = 0;
  for (const [x, y] of p) { sxy += (x - mx) * (y - my); sxx += (x - mx) * (x - mx); }
  if (sxx === 0) throw XL('#DIV/0!');
  return sxy / sxx;
}
function intercept(ys, xs) {
  const p = pairs(ys, xs);
  const b = slope(ys, xs);
  const mx = p.reduce((a, q) => a + q[0], 0) / p.length;
  const my = p.reduce((a, q) => a + q[1], 0) / p.length;
  return my - b * mx;
}

// ---- Dates : numéros de série Excel (1 = 1900-01-01, système 1900) ----
const EPOCH = Date.UTC(1899, 11, 30);
export function dateToSerial(s) {
  if (s === null || s === undefined || s === '') return null;
  if (typeof s === 'number') return s;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s));
  if (!m) return String(s);
  return Math.round((Date.UTC(+m[1], +m[2] - 1, +m[3]) - EPOCH) / 86400000);
}
export function serialToDate(n) {
  if (typeof n !== 'number' || !Number.isFinite(n)) return null;
  const d = new Date(EPOCH + Math.round(n) * 86400000);
  return d.toISOString().slice(0, 10);
}
function ymd(serial) {
  const n = N(serial);
  if (n < 0) throw XL('#NUM!');
  if (n === 0) return [1900, 1, 0];
  const d = new Date(EPOCH + Math.floor(n) * 86400000);
  return [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()];
}
const YEAR = (s) => ymd(s)[0];
const MONTH = (s) => ymd(s)[1];
function EDATE(s, months) {
  const n = N(s);
  if (n < 0) throw XL('#NUM!');
  const d = new Date(EPOCH + Math.floor(n) * 86400000);
  const y = d.getUTCFullYear(), m = d.getUTCMonth() + Math.trunc(N(months));
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const day = Math.min(d.getUTCDate(), last);
  const r = Math.round((Date.UTC(y, m, day) - EPOCH) / 86400000);
  if (r < 0) throw XL('#NUM!');
  return r;
}

// ---- Évaluateur d'expressions numériques sûres (ex. « 3.215+1.01325 ») ----
export function evalExpr(src) {
  const s = String(src).replace(/,/g, '.').replace(/\s+/g, '').replace(/^=/, '').replace(/^\+/, '');
  let i = 0;
  const peek = () => s[i];
  function factor() {
    if (peek() === '+') { i++; return factor(); }
    if (peek() === '-') { i++; return -factor(); }
    if (peek() === '(') { i++; const v = expr(); if (s[i++] !== ')') throw new Error('expr'); return v; }
    const m = /^\d*\.?\d+(?:[eE][-+]?\d+)?/.exec(s.slice(i));
    if (!m) throw new Error('expr');
    i += m[0].length;
    return parseFloat(m[0]);
  }
  function power() { let v = factor(); while (peek() === '^') { i++; v = Math.pow(v, factor()); } return v; }
  function term() {
    let v = power();
    while (peek() === '*' || peek() === '/') { const op = s[i++]; const r = power(); v = op === '*' ? v * r : v / r; }
    return v;
  }
  function expr() {
    let v = term();
    while (peek() === '+' || peek() === '-') { const op = s[i++]; const r = term(); v = op === '+' ? v + r : v - r; }
    return v;
  }
  const v = expr();
  if (i !== s.length) throw new Error('expr');
  return v;
}
export const isFormulaInput = (raw) => typeof raw === 'string' && /[-+*/^()]/.test(raw.trim().replace(/^[-+]/, '').replace(/[eE][-+]/, ''));

// Convertit une saisie (chaîne) en valeur de cellule.
export function parseNumber(raw) {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') return raw;
  const s = String(raw).trim();
  if (s === '') return null;
  const t = s.replace(/\s/g, '').replace(',', '.');
  if (/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(t)) return parseFloat(t);
  try { const v = evalExpr(s); if (Number.isFinite(v)) return v; } catch { /* texte */ }
  return s; // texte non numérique : provoquera #VALUE! comme dans Excel
}

// ---- Recherche approchée d'Excel (VLOOKUP/MATCH TRUE = recherche dichotomique) ----
// Les tables d'étalonnage ne sont pas triées (montée puis descente) : on reproduit
// la dichotomie d'Excel pour obtenir exactement la même ligne que le tableur.
function lookupRow(value, table) {
  const x = N(value);
  let lo = 0, hi = table.length - 1, found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const k = table[mid][0];
    if (typeof k !== 'number') { hi = mid - 1; continue; } // vide / texte
    if (k <= x) { found = mid; lo = mid + 1; } else hi = mid - 1;
  }
  if (found < 0) throw XL('#N/A');
  return found + 1;
}
function vlookup(value, table, col) {
  const r = lookupRow(value, table);
  return cellAt(table, r, col);
}
function cellAt(table, r, c) {
  const ri = N(r);
  if (ri < 1 || ri > table.length || Math.floor(ri) !== ri) throw XL('#REF!');
  const v = table[ri - 1][c - 1];
  return v === null || v === undefined ? 0 : v; // référence à une cellule vide = 0
}
// INDEX(...) dans MAX(...) : une cellule vide est ignorée par MAX
function cellRaw(table, r, c) {
  const ri = N(r);
  if (ri < 1 || ri > table.length || Math.floor(ri) !== ri) throw XL('#REF!');
  const v = table[ri - 1][c - 1];
  return v === undefined ? null : v;
}

// Coefficients du modèle d'erreur sur Z (Incert!O13:AK21)
const Z_MODEL = {
  'AIR COMPRIME': [1.131548266575229e-15, -2.6812814214756264e-14, 0, -4.533379666547959e-11, -2.7736413746592753e-13, 1.0724389925341968e-11, 0, -8.438441697347079e-10, 1.9767165055488693e-10, -9.581460186334994e-09, 0, 4.07100219180613e-06, -5.204937452040153e-11, 1.9788661611312734e-09, 0, 3.5141987777143265e-07],
  NATUREL: [-1.0313196009238337e-14, 5.150520181493737e-13, 0, -2.1254974087065726e-10, 3.895140415525386e-12, -1.889914403428187e-10, 0, 5.584388523790552e-08, 3.678385871577648e-10, -1.797895967890282e-08, 0, 8.71851002874232e-06, 3.083827322449063e-10, -1.4622875760785779e-08, 0, 3.0388105852799124e-06],
  ETHYLENE: [2.4993831740711533e-11, -1.1690407848792968e-09, 0, 2.642622107104515e-07, -7.929091982095326e-10, 3.5495950260431833e-08, 0, -4.943613816492788e-06, 1.7431720322149815e-09, -8.76408140456675e-08, 0, 1.951343671668838e-05, -2.205353562603041e-09, 1.0324326813292554e-07, 0, -8.951992636476965e-06],
  ARGON: [6.906637969933624e-15, -3.140169001510421e-13, 0, 2.73042634040659e-11, -4.778306944534663e-13, 2.117769770963547e-11, 0, -2.4692409726182153e-09, 2.1022173619361353e-10, -1.0221642168268522e-08, 0, 4.562551660913494e-06, -6.824146521898225e-11, 3.1427428800487427e-09, 0, -7.176482615933004e-07],
  AZOTE: [-3.708384993706904e-15, 1.8010198826314393e-13, 0, -5.596247854679485e-11, 2.4004169784402897e-14, -1.0746125401450611e-12, 0, -3.1623704037773288e-09, 1.925641348273402e-10, -9.369470271097562e-09, 0, 4.017019086775964e-06, -5.080544190084468e-13, 2.4418922023936613e-11, 0, -2.080302757640838e-08],
  'AIR BUTPRO': [-3.76169672463172e-09, 1.8915176350253796e-07, 0, 7.859185991059312e-05, 6.218330007626981e-09, -3.0804900089142645e-07, 0, -0.00032718044951366847, -1.3715983728522246e-08, 6.236494452570226e-07, 0, 0.00022487308580568363, 4.568243458500378e-08, -2.2346101792093035e-06, 0, 0.0006029771786406476],
  HYDROGENE: [8.335129753087308e-15, -3.7058605438961056e-13, 0, 3.1250432313829803e-11, -1.0810148390408257e-12, 4.771230527329121e-11, 0, -2.233924917856202e-09, 2.95278142397421e-11, -1.2842669928889694e-09, 0, 2.1586923570856182e-07, -2.2303347999422672e-10, 8.642740133643356e-09, 0, 1.1144710234654816e-06],
  OXYGENE: [-1.833310028967071e-13, 5.3943965049908024e-12, 0, -8.047556140812116e-10, 2.0265107621371072e-11, -5.948147031964122e-10, 0, 8.644075855217778e-08, 4.5479309864488025e-11, -5.915522856565628e-09, 0, 3.969032273375723e-06, -2.402359453823054e-10, 1.2556375499264801e-08, 0, -1.5518940139887404e-06],
  PROPANE: [-3.893029378857993e-11, 1.9556780545283624e-09, 0, 4.526479562484948e-07, 1.0072130639892103e-10, -4.938251770615655e-09, 0, -5.290624909920387e-06, 3.4544947913329674e-09, -1.7878321408806986e-07, 0, 5.6329484271713695e-05, 1.3822453607273416e-09, -5.6386570414924525e-08, 0, 4.249064406182483e-05],
};
export const Z_MODEL_GASES = Object.keys(Z_MODEL);

// ======================= Feuille « Incert » =======================
export function computeIncert(S, refs) {
  const I = {};
  const mano = refs.mano.table, baro = refs.baro.table, temp = refs.temp.table;
  const C89 = S.C89;

  // 2 - Rappel des données d'entrée
  I.B69 = cell(() => (ne(S.C86, '') ? N(S.C86) * 100000 : 0));
  I.B70 = cell(() => (ne(S.C85, '') ? N(S.C85) * 100000 : 0));
  I.B71 = cell(() => (ne(S.C87, '') ? N(S.C87) * 100000 : 0));
  I.B72 = 101325;
  I.B73 = cell(() => (ne(S.C73, '') ? N(S.C73) * 100000 : 0));
  I.B74 = 0.001;
  I.E69 = 273.15;
  I.E70 = S.C90 === undefined ? null : S.C90;
  I.E71 = cell(() => N(I.E70) + 273.15);
  I.E73 = S.C36 ?? null;
  I.E74 = S.C92 ?? null;
  I.B75 = S.C29 ?? null;
  I.B76 = S.C35 ?? null;
  I.H69 = cell(() => (ne(S.C95, 0) ? V(S.C95) : 1000));
  I.H71 = cell(() => num(N(I.H69) * div(N(I.B71) * N(I.E69), N(I.B72) * N(I.E71))));
  I.H70 = I.H71;
  I.H73 = cell(() => num(N(I.H69) * div(N(I.B73) * N(I.E69), N(I.B72) * N(I.E71))));
  I.H72 = I.H73;

  // B10 : pression moyenne du gaz (Pmano) — capteur Références « mano »
  I.H6 = 'ABSOLUE';
  I.H8 = I.B69;
  I.I8 = cell(() => vlookup(I.H8, mano, 2));
  I.H9 = cell(() => vlookup(I.H8, mano, 4));
  I.I9 = cell(() => cellAt(mano, N(I.H9) + 1, 2));
  I.H10 = cell(() => vlookup(I.H8, mano, 1));
  I.H11 = cell(() => cellAt(mano, N(I.H9) + 1, 1));
  I.H12 = cell(() => slope([I.I8, I.I9], [I.H10, I.H11]));
  I.H13 = cell(() => intercept([I.I8, I.I9], [I.H10, I.H11]));
  I.I13 = cell(() => (ne(I.H8, 0) ? N(I.H12) * N(I.H8) + N(I.H13) : ''));
  I.E8 = cell(() => max(cellRaw(mano, N(I.H9), 3), cellRaw(mano, N(I.H9) + 1, 3)));
  I.F8 = cell(() => N(I.E8) / 2);
  I.E9 = cell(() => (ne(C89, '') ? Math.abs((N(C89) - 20) * 0.00002) * N(I.B69) : 0));
  I.F9 = cell(() => N(I.E9) / Math.sqrt(3));
  I.E10 = refs.mano.resolution;
  I.F10 = cell(() => N(I.E10) / (2 * Math.sqrt(3)));
  I.E11 = refs.mano.derive;
  I.F11 = cell(() => N(I.E11) / Math.sqrt(3));
  I.F14 = cell(() => (ne(I.H8, 0) ? sqrt(N(I.F8) ** 2 + N(I.F9) ** 2 + N(I.F10) ** 2 + N(I.F11) ** 2 + 0) : 0));

  // B11 : pression atmosphérique (Pbaro) — capteur « baro »
  I.H17 = I.B70;
  I.I17 = iferror(() => vlookup(I.H17, baro, 2), '');
  I.H18 = iferror(() => vlookup(I.H17, baro, 4), '');
  I.I18 = iferror(() => cellAt(baro, N(I.H18) + 1, 2), '');
  I.H19 = iferror(() => vlookup(I.H17, baro, 1), '');
  I.H20 = iferror(() => cellAt(baro, N(I.H18) + 1, 1), '');
  I.H21 = iferror(() => slope([I.I17, I.I18], [I.H19, I.H20]), '');
  I.H22 = iferror(() => intercept([I.I17, I.I18], [I.H19, I.H20]), '');
  I.I22 = cell(() => (ne(I.H17, 0) ? N(I.H21) * N(I.H17) + N(I.H22) : ''));
  I.E17 = cell(() => max(cellRaw(baro, N(I.H18), 3), cellRaw(baro, N(I.H18) + 1, 3)));
  I.F17 = cell(() => N(I.E17) / 2);
  I.E18 = cell(() => (ne(C89, '') ? Math.abs((N(C89) - 20) * 2) : 0));
  I.F18 = cell(() => N(I.E18) / Math.sqrt(3));
  I.E19 = refs.baro.resolution;
  I.F19 = cell(() => N(I.E19) / (2 * Math.sqrt(3)));
  I.E20 = refs.baro.derive;
  I.F20 = cell(() => N(I.E20) / Math.sqrt(3));
  I.F23 = cell(() => (ne(I.B70, 0) ? sqrt(N(I.F17) ** 2 + N(I.F18) ** 2 + N(I.F19) ** 2 + N(I.F20) ** 2 + 0) : 0));

  // B12 : pression en fonction de l'altitude (Palt) — capteur « baro »
  I.H26 = I.B73;
  I.I26 = iferror(() => vlookup(I.H26, baro, 2), '');
  I.H27 = iferror(() => vlookup(I.H26, baro, 4), '');
  I.I27 = iferror(() => cellAt(baro, N(I.H27) + 1, 2), '');
  I.H28 = iferror(() => vlookup(I.H26, baro, 1), '');
  I.H29 = iferror(() => cellAt(baro, N(I.H27) + 1, 1), '');
  I.H30 = iferror(() => slope([I.I26, I.I27], [I.H28, I.H29]), '');
  I.H31 = iferror(() => intercept([I.I26, I.I27], [I.H28, I.H29]), '');
  I.I31 = cell(() => (ne(I.H26, 0) ? N(I.H30) * N(I.H26) + N(I.H31) : ''));
  I.E26 = cell(() => max(cellRaw(baro, N(I.H27), 3), cellRaw(baro, N(I.H27) + 1, 3)));
  I.F26 = cell(() => N(I.E26) / 2);
  I.E27 = cell(() => (ne(C89, '') ? Math.abs((N(C89) - 20) * 2) : 0));
  I.F27 = cell(() => N(I.E27) / Math.sqrt(3));
  I.E28 = refs.baro.resolution;
  I.F28 = cell(() => N(I.E28) / (2 * Math.sqrt(3)));
  I.E29 = refs.baro.derive;
  I.F29 = cell(() => N(I.E29) / Math.sqrt(3));
  I.F32 = cell(() => (ne(I.H26, 0) ? sqrt(N(I.F26) ** 2 + N(I.F27) ** 2 + N(I.F28) ** 2 + N(I.F29) ** 2 + 0) : 0));

  // B20 : température moyenne du gaz (Tm) — capteur « temp »
  I.H35 = I.E71;
  const tm = () => N(I.H35) - 273.15;
  I.I35 = cell(() => vlookup(tm(), temp, 2));
  I.H36 = cell(() => vlookup(tm(), temp, 4));
  I.I36 = cell(() => cellAt(temp, N(I.H36) + 1, 2));
  I.H37 = cell(() => vlookup(tm(), temp, 1));
  I.H38 = cell(() => cellAt(temp, N(I.H36) + 1, 1));
  I.H39 = cell(() => slope([I.I35, I.I36], [I.H37, I.H38]));
  I.H40 = cell(() => intercept([I.I35, I.I36], [I.H37, I.H38]));
  I.I40 = cell(() => (ne(I.H35, 0) ? N(I.H39) * N(I.H35) + N(I.H40) : ''));
  I.E35 = cell(() => max(cellRaw(temp, N(I.H36), 3), cellRaw(temp, N(I.H36) + 1, 3)));
  I.F35 = cell(() => N(I.E35) / 2);
  I.E37 = refs.temp.resolution;
  I.F37 = cell(() => N(I.E37) / (2 * Math.sqrt(3)));
  I.E38 = refs.temp.derive;
  I.F38 = cell(() => N(I.E38) / Math.sqrt(3));
  I.F41 = cell(() => (ne(I.H35, 0) ? sqrt(N(I.F35) ** 2 + 0 + N(I.F37) ** 2 + N(I.F38) ** 2 + 0) : 0));

  // B30 : coefficient Zb ; B40 : coefficient Z
  I.E44 = 0.0001;
  I.F44 = I.E44 / Math.sqrt(3);
  I.F47 = Math.sqrt(sumsq(I.F44));
  I.P7 = I.E70;
  I.P8 = cell(() => N(I.B71) / 100000);
  I.Z = {};
  for (const [gas, c] of Object.entries(Z_MODEL)) {
    I.Z[gas] = cell(() => {
      const t = N(I.P7), p = N(I.P8);
      const A = c[0] * t ** 3 + c[1] * t ** 2 + c[2] * t + c[3];
      const B = c[4] * t ** 3 + c[5] * t ** 2 + c[6] * t + c[7];
      const C = c[8] * t ** 3 + c[9] * t ** 2 + c[10] * t + c[11];
      const D = c[12] * t ** 3 + c[13] * t ** 2 + c[14] * t + c[15];
      return Math.abs(A * p ** 3 + B * p ** 2 + C * p + D);
    });
  }
  I.E50 = cell(() => {
    const key = Object.keys(Z_MODEL).find((g) => eq(g, I.B76 ?? null));
    if (!key) throw XL('#N/A');
    const z = N(I.Z[key]);
    return z > 0.0001 ? z : 0.0001;
  });
  I.F50 = cell(() => N(I.E50) / Math.sqrt(3));
  I.F53 = cell(() => Math.sqrt(sumsq(I.F50)));

  // 1 - Erreurs de justesse des étalons
  I.I61 = cell(() => {
    const a = div(N(I.H26) + N(I.I26), N(I.H35) + N(I.I35));
    const b = div(I.H26, I.H35);
    return div(a - b, b);
  });
  I.I62 = cell(() => {
    if (eq(I.H6, 'ABSOLUE')) {
      const a = div(N(I.H8) + N(I.I8), N(I.H35) + N(I.I35));
      const b = div(I.H8, I.H35);
      return div(a - b, b);
    }
    const a = div((N(I.H8) + N(I.I8)) + (N(I.H17) + N(I.I17)), N(I.H35) + N(I.I35));
    const b = div(N(I.H8) + N(I.H17), I.H35);
    return div(a - b, b);
  });

  // 3 - Incertitude sur le volume de référence
  const B75 = I.B75;
  const isPT = () => eq(B75, 'PT');
  const isPTZ = () => PTZ_TYPES.some((t) => eq(B75, t));
  const H69 = () => N(I.H69), E69 = () => N(I.E69), B72 = () => N(I.B72), E71 = () => N(I.E71);
  const E73 = () => N(I.E73), E74 = () => N(I.E74), B71 = () => N(I.B71), B73 = () => N(I.B73);
  const sens = (pt, ptz) => () => (isPT() ? pt() : isPTZ() ? ptz() : '-');
  const sq = (x) => num(x) ** 2;
  const c83 = sens(() => sq(div(H69() * E69(), B72() * E71())), () => sq(div(H69() * E69() * E73(), B72() * E71() * E74())));
  I.B83 = cell(() => N(I.F14) ** 2);
  I.C83 = cell(c83);
  I.D83 = cell(() => N(I.B83) * N(I.C83));
  I.B84 = cell(() => N(I.F23) ** 2);
  I.C84 = cell(c83);
  I.D84 = cell(() => N(I.B84) * N(I.C84));
  I.B85 = cell(() => N(I.F41) ** 2);
  I.C85 = cell(sens(() => sq(div(H69() * B71() * E69(), B72() * E71() ** 2)), () => sq(div(H69() * B71() * E69() * E73(), B72() * E71() ** 2 * E74()))));
  I.D85 = cell(() => N(I.B85) * N(I.C85));
  I.B86 = cell(() => N(I.F47) ** 2);
  I.C86 = cell(() => (isPT() ? 0 : isPTZ() ? sq(div(H69() * E69() * B71(), B72() * E71() * E74())) : '-'));
  I.D86 = cell(() => (ne(I.C86, 0) ? N(I.B86) * N(I.C86) : 0));
  I.B87 = cell(() => N(I.F53) ** 2);
  I.C87 = cell(() => (isPT() ? 0 : isPTZ() ? sq(div(H69() * E69() * B71() * E73(), B72() * E71() * E74() ** 2)) : '-'));
  I.D87 = cell(() => (ne(I.C87, 0) ? N(I.B87) * N(I.C87) : 0));
  I.D88 = cell(() => sqrt(sum(I.D83, I.D84, I.D85, I.D86, I.D87)));
  // Type T
  I.G83 = cell(() => N(I.F32) ** 2);
  I.H83 = cell(() => sq(div(H69() * E69(), B72() * E71())));
  I.I83 = cell(() => N(I.G83) * N(I.H83));
  I.G84 = cell(() => N(I.F41) ** 2);
  I.H84 = cell(() => sq(div(H69() * B73() * E69(), B72() * E71() ** 2)));
  I.I84 = cell(() => N(I.G84) * N(I.H84));
  I.I88 = cell(() => sqrt(sum(I.I83, I.I84)));

  // 4 - Incertitude finale sur l'erreur
  I.B95 = (I.B74 / Math.sqrt(6)) ** 2;
  I.C95 = cell(() => div(1, I.H71) ** 2);
  I.D95 = cell(() => I.B95 * N(I.C95));
  I.B96 = cell(() => N(I.D88) ** 2);
  I.C96 = cell(() => div(I.H70, N(I.H71) ** 2) ** 2);
  I.D96 = cell(() => N(I.B96) * N(I.C96));
  I.D98 = cell(() => sqrt(sum(I.D95, I.D96)));
  I.D99 = cell(() => 2 * N(I.D98));
  I.G95 = I.B95;
  I.H95 = cell(() => div(1, I.H73) ** 2);
  I.I95 = cell(() => I.G95 * N(I.H95));
  I.G96 = cell(() => N(I.I88) ** 2);
  I.H96 = cell(() => div(I.H72, N(I.H73) ** 2) ** 2);
  I.I96 = cell(() => N(I.G96) * N(I.H96));
  I.I98 = cell(() => sqrt(sum(I.I95, I.I96)));
  I.I99 = cell(() => 2 * N(I.I98));
  return I;
}

// ======================= Feuille « Saisie » =======================
// inputs : { C3: '...', C7: '2026-12-04', X146: '3.253', ... } (valeurs saisies)
// ctx    : { refs, lists }
export function compute(inputs, ctx) {
  const { refs, lists = {} } = ctx;
  const S = {};
  const types = (k) => fieldTypes[k];
  for (const [k, raw] of Object.entries(inputs || {})) {
    const t = types(k);
    if (raw === undefined) continue;
    if (t === 'date') S[k] = dateToSerial(raw === '' ? null : raw);
    else if (t === 'number' || t === 'int' || t === 'reading' || t === 'numsel') S[k] = parseNumber(raw);
    else S[k] = raw === '' ? null : raw;
  }
  const code = typeCode(S.B11);

  // C2 : numéro du document
  S.C2 = cell(() => {
    const y = String(YEAR(S.C7));
    const m = MONTH(S.C7);
    if (!code) throw XL('#N/A');
    return `${str(S.C5)}- ${code}- ${y.slice(-2)}- ${m < 10 ? '0' + m : m}- ${str(S.C32)}-${str(S.C9)}-${str(S.C10)}`;
  });
  const doc = () => String(V(S.C2));
  const mid = (n) => doc().substr(4, n);

  // Documents de référence (copiés depuis « Références » à la création)
  S.C66 = refs.procedure ?? null;
  S.C67 = refs.fichierParametres ?? null;
  S.C68 = refs.referenceTableur ?? null;

  // Essai de mesurage
  S.C73 = cell(() => (ne(S.C72, '') ? 1.01325 - 0.0001202 * N(S.C72) : ''));
  const pr = PRESSURE_KEYS.map((k) => S[k] ?? null);
  const tr = TEMP_KEYS.map((k) => S[k] ?? null);
  S.X158 = cell(() => average(pr));
  S.X157 = cell(() => (pr.filter(isBlank).length < 10 ? (max(...pr) - minOf(pr)) / 2 : 0));
  S.AD154 = cell(() => N(S.X158) * 0.05);
  S.Z157 = cell(() => (N(S.X157) > N(S.AD154) ? 'ALERTE, REFAIRE UN ESSAI' : 'OK'));
  S.X173 = cell(() => average(tr));
  S.X172 = cell(() => (tr.filter(isBlank).length < 10 ? (max(...tr) - minOf(tr)) / 2 : 0));
  S.Z172 = cell(() => (N(S.X172) > 2 ? 'ALERTE, REFAIRE UN ESSAI' : 'OK'));
  S.C86 = cell(() => N(S.X158));
  S.C87 = cell(() => (eq(S.C72, '') ? N(S.C85) + N(S.C86) : N(S.C86) + N(S.C73)));
  S.C88 = S.X157;
  S.C90 = cell(() => N(S.X173));
  S.C91 = S.X172;
  S.C93 = cell(() => (eq(S.C36 ?? null, '') || eq(S.C92 ?? null, '') ? '' : div(S.C36, S.C92)));

  // Point de fonctionnement
  S.C81 = cell(() => num(div(N(S.C78) * N(S.C33) * N(S.C36), N(S.C34) * (N(S.C79) + 273.15) * N(S.C80))));
  S.C82 = cell(() => div(N(S.C76) - N(S.C81), S.C81));
  S.C83 = cell(() => div(N(S.C77) - N(S.C78), S.C78));

  // Simulation
  S.C95 = cell(() => N(S.C97) - N(S.C96));
  S.C101 = iserror(() => div(N(S.C99) - N(S.C98), S.C95)) ? '' : cell(() => div(N(S.C99) - N(S.C98), S.C95));
  S.C102 = iserror(() => div(S.C87, S.C34) * div(S.C33, N(S.C33) + N(S.C90)) * N(S.C93))
    ? '' : cell(() => div(S.C87, S.C34) * div(S.C33, 273.15 + N(S.C90)) * N(S.C93));

  // Incertitudes (feuille Incert)
  const I = computeIncert(S, refs);

  // Résultats
  S.C110 = cell(() => (eq(S.B11 ?? null, 'Vérification périodique') ? 0.012 : eq(S.C29 ?? null, 'T') ? 0.007 : 0.01));
  const ptLike = () => ['PT', ...PTZ_TYPES].some((t) => eq(S.C29 ?? null, t));
  S.X111 = cell(() => (ptLike() ? -N(I.I62) : -N(I.I61)));
  S.C111 = cell(() => {
    if (iserror(() => div(N(S.C101) - N(S.C102), S.C102))) return '';
    return div(N(S.C101) - N(S.C102), S.C102) + N(S.X111);
  });
  S.C112 = cell(() => (ptLike() ? V(I.D99) : V(I.I99)));
  const tol = () => N(S.C110);

  // Contrôles (colonne F de Saisie)
  const F = {};
  F.F11 = cell(() => (N(S.C7) > N(dateToSerial(refs.dateFinValidite)) ? 'REFUS' : 'OK'));
  F.F13 = cell(() => (mid(2) === 'PE' ? (EDATE(S.C13, 12) < N(S.C7) ? 'ANOMALIE' : 'OK') : 'OK'));
  F.F14 = cell(() => ((mid(2) === 'PE' || mid(3) === 'PAR' || mid(2) === 'PR')
    ? ((EDATE(S.C7, -36) <= N(S.C14) || eq(S.C14, '')) ? 'OK' : 'ANOMALIE') : 'OK'));
  F.F15 = cell(() => {
    if (eq(S.C15, '')) return 'AJOURNEMENT';
    if (YEAR(S.C15) > YEAR(S.C7)) return 'OK';
    if (YEAR(S.C15) === YEAR(S.C7)) return MONTH(S.C15) >= MONTH(S.C7) ? 'OK' : 'AJOURNEMENT';
    return 'AJOURNEMENT';
  });
  F.F16 = cell(() => (eq(S.C16, 'OUI') ? 'OK' : eq(S.C16, 'MID') ? 'OK' : 'REFUS'));
  F.F17 = cell(() => (eq(S.C17, 'OUI') ? 'OK' : 'REFUS'));
  F.F19 = cell(() => (eq(S.C19, 'OUI') ? 'OK' : 'REFUS'));
  F.F37 = cell(() => (ne(S.C37, S.C63) ? 'REFUS' : 'OK'));
  F.F39 = cell(() => (ne(S.C39, S.C53) ? 'REFUS' : 'OK'));
  F.F53 = F.F39;
  F.F63 = F.F37;
  F.F82 = cell(() => (Math.abs(N(S.C82)) > tol() ? 'REFUS' : 'OK'));
  F.F89 = (() => {
    try {
      const rows = (lists.plagesTempAmb || []);
      const r = rows.find((x) => eq(x[0], S.C30 ?? null));
      if (!r) return 'Nom non trouvé';
      const t = N(S.C89);
      return t >= N(r[1] ?? null) && t <= N(r[2] ?? null) ? V(r[3] ?? null) ?? 0 : 'AJOURNEMENT';
    } catch { return 'Nom non trouvé'; }
  })();
  F.F95 = cell(() => (N(S.C95) === 1000 * N(S.C63) ? 'OK' : 'ALERTE'));
  F.F105 = cell(() => (eq(S.C105, 'CONFORME') ? 'OK' : 'REFUS'));
  F.F106 = cell(() => (eq(S.C106, 'CONFORME') ? 'OK' : 'REFUS'));
  const lp = () => String(S.C29 ?? '').slice(0, 2).toUpperCase() === 'PT';
  F.F107 = cell(() => ((lp() && eq(S.C107, 'CONFORME')) || eq(S.C29 ?? null, 'T') ? 'OK' : 'REFUS'));
  F.F108 = cell(() => ((lp() && eq(S.C108, 'CONFORME')) || eq(S.C29 ?? null, 'T') ? 'OK' : 'REFUS'));
  F.F111 = cell(() => (eq(S.C111, '') ? '' : Math.abs(N(S.C111)) > tol() ? 'REFUS' : 'OK'));
  F.F112 = cell(() => (Math.abs(N(S.C112)) >= 0.004 ? 'REFUS' : 'OK'));

  // C113 : sanction = aucune cellule « REFUS » dans F2:F111 (F112 n'est pas compté)
  const refusCount = ['F11', 'F13', 'F14', 'F15', 'F16', 'F17', 'F19', 'F37', 'F39', 'F53', 'F63', 'F82', 'F89', 'F95', 'F105', 'F106', 'F107', 'F108', 'F111']
    .filter((k) => F[k] === 'REFUS').length;
  S.C113 = cell(() => (refusCount === 0 && ne(S.C110, '') ? 'RECONNU CONFORME' : 'REFUSE'));
  const conforme = () => String(V(S.C113)).slice(0, 16) === 'RECONNU CONFORME';
  S.C115 = cell(() => (conforme() && (mid(2) === 'PE' || mid(3) === 'MES' || mid(3) === 'PAR') ? '1 Vignette verte' : '1 Vignette rouge'));
  S.C116 = cell(() => (conforme() && mid(3) === 'PAR' ? '1 Marque Réparateur' : ''));

  // Écarts sur les index
  const diff = (a, b) => iferror(() => N(S[a] ?? null) - N(S[b] ?? null), '');
  S.C134 = diff('C127', 'C120');
  S.C135 = diff('C128', 'C121');
  S.C136 = diff('C129', 'C122');
  S.C137 = diff('C130', 'C123');
  S.C138 = diff('C131', 'C124');

  const checks = buildChecks(F, S);
  return { S, F, I, checks, code, refusCount };
}

function minOf(vals) { let m = null; for (const v of vals) { V(v); if (typeof v === 'number') m = m === null ? v : Math.min(m, v); } return m === null ? 0 : m; }
function str(v) {
  if (isErr(v)) throw (v instanceof XlError ? v : XL(v.err));
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return fmtGeneral(v);
  return String(v);
}
// Format « Standard » d'Excel pour la concaténation
export function fmtGeneral(n) {
  if (Number.isInteger(n)) return String(n);
  const s = Number(n.toPrecision(15));
  return String(s);
}

function buildChecks(F, S) {
  const order = ['F11', 'F13', 'F14', 'F15', 'F16', 'F17', 'F19', 'F37', 'F39', 'F63', 'F82', 'F89', 'F95', 'F105', 'F106', 'F107', 'F108', 'F111', 'F112'];
  const out = [];
  for (const k of order) {
    const v = F[k];
    out.push({ id: k, value: isErr(v) ? errCode(v) : v });
  }
  out.push({ id: 'Z157', value: isErr(S.Z157) ? errCode(S.Z157) : S.Z157 === 'OK' ? 'OK' : 'ALERTE' });
  out.push({ id: 'Z172', value: isErr(S.Z172) ? errCode(S.Z172) : S.Z172 === 'OK' ? 'OK' : 'ALERTE' });
  return out;
}

const PRESSURE_KEYS = Array.from({ length: 11 }, (_, i) => 'X' + (146 + i));
const TEMP_KEYS = Array.from({ length: 11 }, (_, i) => 'X' + (161 + i));

// Types de saisie (pour convertir les chaînes du formulaire)
const fieldTypes = {};
export function registerFieldTypes(fields) {
  for (const f of fields) {
    fieldTypes[f.key] = f.numeric ? 'numsel' : f.type;
  }
  for (const k of [...PRESSURE_KEYS, ...TEMP_KEYS]) fieldTypes[k] = 'reading';
}

registerFieldTypes(ALL_FIELDS);

// Sérialise une valeur calculée pour le stockage JSON
export function toPlain(v) {
  if (isErr(v)) return { err: errCode(v) };
  return v === undefined ? null : v;
}
