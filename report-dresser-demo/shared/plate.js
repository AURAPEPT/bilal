// Lecture d'une plaque signalétique : à partir du texte lu sur la photo (et des codes-barres
// éventuels), propose des valeurs pour les champs du rapport. Rien n'est enregistré sans
// confirmation : chaque proposition indique si elle est sûre (mot-clé ou valeur de la liste
// retrouvés) ou seulement probable (à vérifier).
import { FIELD } from './schema.js';

// champs proposés pour chaque plaque
export const PLATE_FIELDS = {
  dcvg: ['C29', 'C30', 'C31', 'C32', 'C33', 'C34', 'C35', 'C37', 'C38', 'C39'],
  compteur: ['C57', 'C58', 'C59', 'C61', 'C62', 'C63'],
};

const NUM = '(\\d+(?:[.,]\\d+)?)';
const strip = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
// comparaison tolérante aux confusions de lecture les plus courantes (O/0, I/1, S/5…)
const fold = (s) => strip(s).replace(/[^A-Z0-9]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1').replace(/S/g, '5').replace(/B/g, '8').replace(/Z/g, '2');
const dot = (s) => String(s).replace(',', '.');
const comma = (s) => String(s).replace('.', ',');
const numbers = (s) => (String(s).match(/[-+]?\d+(?:[.,]\d+)?/g) || []).map((x) => +dot(x));

// valeur d'une liste retrouvée dans le texte (la plus longue si plusieurs)
function fromList(text, list) {
  const t = fold(text);
  let best = null;
  for (const v of list || []) {
    const f = fold(v);
    if (f.length >= 3 && t.includes(f) && (!best || f.length > fold(best).length)) best = String(v);
  }
  return best;
}

// « N° de série » est souvent mal lu (N* séne, N° sene…) : on tolère ces variantes
const SERIAL_SURE = /(?:N\s*[°º.O0*"'’]?\s*(?:DE\s+)?SE[RN](?:[I1L]?E)?(?![A-Z])|NUMERO\s+(?:DE\s+)?SERIE|SERIAL\s*(?:N\s*[°º.O0]|NO\.?|NUMBER|#)?|S\s*\/\s*N\b|\bSN\b|\bNS\b)\s*[:.#=\-]?\s*([A-Z0-9][A-Z0-9\-/.]{3,30})/;
const SERIAL_MAYBE = /(?:\bN\s*[°º]|\bNO\.)\s*[:.#=\-]?\s*([A-Z0-9][A-Z0-9\-/.]{3,30})/;
const cleanSerial = (s) => s.replace(/[.\-/]+$/, '');
const hasDigit = (s) => /\d/.test(s);
// nombre lu ; la virgule est parfois perdue à la lecture : « 08 » → 0.8 (valeur alors à vérifier)
function readNum(s) {
  const v = dot(s);
  return /^0\d+$/.test(v) ? { v: '0.' + v.slice(1), fixed: true } : { v, fixed: false };
}
// unités de volume, y compris les lectures abîmées de « m³ » (m, mw, md)
const VOL = '(M3|M³|DM3|DM³|L|M|MW|MD)(?![A-Z0-9])';

/**
 * @param {string} text   texte lu sur la photo
 * @param {'dcvg'|'compteur'} kind
 * @param {object} lists  listes du classeur (cfg.lists)
 * @param {string[]} codes valeurs des codes-barres / QR codes lus sur la photo
 * @returns {{key:string,label:string,value:string,sure:boolean,seen:string}[]}
 */
export function parsePlate(text, kind, lists = {}, codes = []) {
  const T = strip(text).replace(/[ \t]+/g, ' ');
  const lines = T.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  const out = new Map();
  const put = (key, value, sure, seen) => {
    if (value === null || value === undefined || value === '' || !PLATE_FIELDS[kind].includes(key)) return;
    const prev = out.get(key);
    if (prev && (prev.sure || !sure)) return;
    out.set(key, { key, label: FIELD[key]?.label || key, value: String(value), sure, seen: String(seen || '').trim().slice(0, 60) });
  };
  const listOf = (key) => lists[FIELD[key]?.list] || FIELD[key]?.options || [];
  const keys = kind === 'dcvg'
    ? { ident: 'C30', fab: 'C31', serial: 'C32', pulse: 'C37' }
    : { ident: 'C57', fab: 'C58', serial: 'C59', pulse: 'C63' };

  // n° de série : après « N° de série », « S/N », « Serial »… ; sinon « N° » seul ou code-barres (à vérifier)
  for (const l of lines) {
    const m = l.match(SERIAL_SURE);
    if (m && hasDigit(m[1])) { put(keys.serial, cleanSerial(m[1]), true, m[0]); break; }
  }
  if (!out.has(keys.serial)) {
    for (const l of lines) {
      const m = l.match(SERIAL_MAYBE);
      if (m && hasDigit(m[1]) && !/^(?:19|20)\d\d$/.test(m[1])) { put(keys.serial, cleanSerial(m[1]), false, m[0]); break; }
    }
  }
  const code = codes.map((c) => String(c).trim()).find((c) => /^[A-Z0-9][A-Z0-9\-/.]{3,30}$/i.test(c) && hasDigit(c));
  if (code) {
    const s = out.get(keys.serial);
    if (s && fold(s.value) === fold(code)) s.sure = true; // le code-barres confirme la lecture
    else put(keys.serial, code.toUpperCase(), false, 'code-barres : ' + code);
  }

  // fabricant et identification (modèle) : valeurs des listes du classeur retrouvées sur la plaque
  for (const k of [keys.fab, keys.ident]) {
    const v = fromList(T, listOf(k));
    if (v) put(k, v, true, v);
  }

  // poids d'impulsion : « 1 imp = 0,1 m³ », « 0,1 m³/imp », « Imp. 10 dm³ »
  const P1 = T.match(new RegExp(`(?:[1LIT]\\s*)?(?:IMP|TMP)\\w*\\.?\\s*[=:]\\s*${NUM}\\s*${VOL}`));
  const P2 = T.match(new RegExp(`${NUM}\\s*${VOL}\\s*/\\s*IMP`));
  const P3 = T.match(new RegExp(`IMP\\w*\\.?\\s*${NUM}\\s*${VOL}`));
  const pm = P1 || P2 || P3;
  if (pm) {
    const n = readNum(pm[1]);
    const u = pm[2];
    const v = u.startsWith('D') || u === 'L' ? +n.v / 1000 : +n.v;
    put(keys.pulse, String(+v.toPrecision(6)), !n.fixed && /^(M3|M³|DM3|DM³|L)$/.test(u), pm[0]);
  }

  if (kind === 'dcvg') {
    // type de conversion
    const conv = listOf('C29');
    const cm = T.match(/\b(PTZ|PT)\b/) || T.match(/CONVERSION\s*[:=]?\s*(T)\b/);
    if (cm && (!conv.length || conv.includes(cm[1]))) put('C29', cm[1], true, cm[0]);
    // conditions de base
    // (« Tb » est parfois lu « Th » ou « ™h », et la virgule peut disparaître : 27315 → 273.15)
    const tb = T.match(/(?:T\W{0,2}|™\W?)[BH8]\W{0,2}\s*[=:]?\s*(\d{3}(?:[.,]\d{1,3})?|\d{5})\s*°?\s*K(?![A-Z])/);
    if (tb) {
      const fixed = /^\d{5}$/.test(tb[1]);
      const v = fixed ? `${tb[1].slice(0, 3)}.${tb[1].slice(3)}` : dot(tb[1]);
      if (+v >= 200 && +v <= 350) put('C33', v, !fixed, tb[0]);
    }
    const pb = T.match(/P\W{0,2}[B8H]\W{0,2}\s*[=:]?\s*(\d[.,]\d{1,6}|1\d{5}|1)\s*B/);
    if (pb) {
      const fixed = /^1\d{5}$/.test(pb[1]);
      const v = fixed ? `1.${pb[1].slice(1)}` : dot(pb[1]);
      if (+v >= 0.9 && +v <= 1.1) put('C34', v, !fixed, pb[0]);
    }
    // nature du gaz
    const gaz = listOf('C35');
    const g = fromList(T, gaz) || (/\bNATURAL\b|GAZ\s+NAT/.test(T) && gaz.includes('NATUREL') ? 'NATUREL' : null);
    if (g) put('C35', g, true, g);
    // plage de pression : « 0,8 - 5 bar », « 0,8...5 bar », « Pmin 0,8 bar … Pmax 5 bar »
    const pr = T.match(new RegExp(`${NUM}\\s*(?:\\.{2,3}|…|-|–|A|TO|/)\\s*${NUM}[A-Z]?\\s*B[A-Z]{0,2}(?![A-Z0-9])`))
      || T.match(new RegExp(`P\\s*MIN\\s*[=:]?\\s*${NUM}\\s*(?:BAR)?[\\s\\S]{0,40}?P\\s*MAX\\s*[=:]?\\s*${NUM}`));
    if (pr) {
      const a = readNum(pr[1]), b = readNum(pr[2]);
      const want = `${comma(a.v)}/${comma(b.v)}`;
      const hit = listOf('C39').find((v) => String(v).replace(/\s/g, '').replace(/\./g, ',') === want);
      put('C39', hit || want, !!hit && !a.fixed && !b.fixed, pr[0]);
    }
    // plage de température : « -25 / +55 °C », « -25...+55°C »
    // « -25 / +55 °C » ; si le signe moins est perdu (« 25 1 +55 °C »), la valeur est à vérifier
    const tr = T.match(/(-\s?\d{1,2})\s*°?\s*C?\s*(?:\.{2,3}|…|\/|A|TO|-|–)\s*\+?\s*(\d{2})\s*°\s*C/)
      || T.match(/(?:^|\s)(\d{2})\s*(?:[\/1I|]\s*)?\+\s*(\d{2})\s*°?\s*C(?![A-Z])/m);
    if (tr) {
      const fixed = !tr[1].includes('-');
      const a = -Math.abs(+tr[1].replace(/\s/g, '')), b = +tr[2];
      const hit = listOf('C38').find((v) => { const n = numbers(v); return n.length === 2 && n[0] === a && n[1] === b; });
      put('C38', hit || `${a} / +${b}`, !!hit && !fixed, tr[0]);
    }
  } else {
    // calibre : G4, G 65, G100…
    const cal = listOf('C61');
    for (const m of T.matchAll(/\bG\s?(\d{1,4}(?:[.,]\d)?)\b/g)) {
      const v = 'G' + comma(m[1]);
      const hit = cal.find((c) => strip(c).replace(/\s/g, '').replace('.', ',') === v);
      if (hit) { put('C61', hit, true, m[0]); break; }
      if (!cal.length) { put('C61', v, false, m[0]); break; }
    }
    // année de fabrication
    const ym = T.match(/(?:ANNEE|YEAR|FABR\w*|MFG|BUILT|CONSTR\w*)\D{0,15}((?:19|20)\d{2})\b/);
    if (ym) put('C62', ym[1], true, ym[0]);
    else {
      const yrs = [...T.matchAll(/(?:^|[\s·,;:])((?:19[6-9]|20[0-4])\d)(?=$|[\s·,;])/gm)].map((m) => m[1]);
      if (yrs.length) put('C62', yrs[yrs.length - 1], false, yrs[yrs.length - 1]);
    }
  }
  return PLATE_FIELDS[kind].filter((k) => out.has(k)).map((k) => out.get(k));
}
