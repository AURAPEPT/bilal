// Lecture d'une plaque signalétique : à partir du texte lu sur la photo (et des codes-barres
// éventuels), propose des valeurs pour les champs du rapport. Rien n'est enregistré sans
// confirmation : chaque proposition indique si elle est sûre (mot-clé ou valeur de la liste
// retrouvés) ou seulement probable (à vérifier).
import { FIELD } from './schema.js';

// champs proposés pour chaque plaque (dans l'ordre d'affichage)
export const PLATE_FIELDS = {
  dcvg: ['C29', 'C30', 'C31', 'C32', 'C33', 'C34', 'C35', 'C37', 'C38', 'C39', 'C54', 'C23'],
  compteur: ['C57', 'C58', 'C59', 'C61', 'C62', 'C63'],
};

const NUM = '(\\d+(?:[.,]\\d+)?)';
const strip = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
// comparaison tolérante aux confusions de lecture les plus courantes (O/0, I/1, S/5…)
const fold = (s) => strip(s).replace(/[^A-Z0-9]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1').replace(/S/g, '5').replace(/B/g, '8').replace(/Z/g, '2');
const dot = (s) => String(s).replace(',', '.');
const comma = (s) => String(s).replace('.', ',');
const numbers = (s) => (String(s).match(/[-+]?\d+(?:[.,]\d+)?/g) || []).map((x) => +dot(x));
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const SHORT = /^[A-Z]{2,3}$/;

// valeurs d'une liste retrouvées dans le texte. Un mot court de la liste peut aussi être
// le sigle de mots écrits en entier sur la plaque (« XX US » ↔ « XX Utility Solutions ») :
// la valeur est alors seulement probable. Plusieurs valeurs différentes trouvées : à vérifier.
function fromList(text, list) {
  const t = fold(text);
  const T = strip(text);
  const found = [];
  for (const v of list || []) {
    const f = fold(v);
    if (f.length < 3) continue;
    if (t.includes(f)) { found.push({ v: String(v), f, direct: true }); continue; }
    const words = strip(v).split(/[\s-]+/).filter(Boolean);
    if (words.length < 2 || !words.slice(1).some((w) => SHORT.test(w))) continue;
    const re = words.map((w, i) => (i && SHORT.test(w) ? [...w].map((c) => `${c}[A-Z]+`).join('\\s+') : reEsc(w))).join('[\\s-]+');
    const m = T.match(new RegExp(`(?:^|[^A-Z])(${re})(?![A-Z])`));
    if (m) found.push({ v: String(v), f, direct: false, seen: m[1] });
  }
  // « CORUS » est déjà compris dans « CORUS EVO+ » : on garde la plus complète
  const keep = found.filter((a) => !found.some((b) => b !== a && b.f.length > a.f.length && b.f.includes(a.f)));
  if (!keep.length) return null;
  keep.sort((a, b) => b.f.length - a.f.length);
  return { value: keep[0].v, sure: keep.length === 1 && keep[0].direct, seen: keep.map((k) => k.seen || k.v).join(' / ') };
}

// « N° de série » est souvent mal lu (N* séne, N° sene…) : on tolère ces variantes
const SERIAL_LABEL = /(?:N\s*[°º.O0*"'’]?\s*(?:DE\s+)?SE[RN](?:[I1L]?E)?(?![A-Z])|NUMERO\s+(?:DE\s+)?SE[RN]\w*|SERIAL\s*(?:N\s*[°º.O0]|NO\.?|NUMBER|#)?|S\s*\/\s*N\b|\bSN\b|\bNS\b)/;
const SERIAL_SURE = new RegExp(SERIAL_LABEL.source + /\s*[:.#=-]?\s*([A-Z0-9][A-Z0-9\-/.]{3,30})/.source);
const SERIAL_MAYBE = /(?:\bN\s*[°º]|\bNO\.)\s*[:.#=-]?\s*([A-Z0-9][A-Z0-9\-/.]{3,30})/;
// numéros qui ne sont pas celui de l'appareil : sonde, certificat, ATEX…
const OTHER_NUMBER = /SONDE|CAPTEUR|CERTIF|\bCET\b|EXAMINATION|ATEX|IECEX|\bTCM\b|\bPTB\b|\bLCIE\b|\bTEL\b|PHONE|FAX/;
const cleanSerial = (s) => s.replace(/^[^A-Z0-9]+/, '').replace(/[^A-Z0-9]+$/, '');
const hasDigit = (s) => /\d/.test(s);
const isDate = (s) => /^\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}$/.test(s) || /^(?:19|20)\d\d$/.test(s);
// nombre lu ; la virgule est parfois perdue à la lecture : « 08 » → 0.8 (valeur alors à vérifier)
function readNum(s) {
  const v = dot(s);
  return /^0\d+$/.test(v) ? { v: '0.' + v.slice(1), fixed: true } : { v, fixed: false };
}
// n° déjà connu qui correspond à un n° lu imparfaitement : identique aux confusions de lecture
// près (O/0, S/5, B/8…), ou avec seulement des caractères perdus ou en trop (lecture qui saute
// un des zéros d'une suite, bord de case lu comme un caractère…) : 1 au plus, 2 pour un n° de
// 10 caractères ou plus. Un chiffre différent n'est jamais toléré : deux appareils d'une même
// série ont souvent des n° qui ne diffèrent que d'un chiffre.
// null si aucun, ou si plusieurs n° connus conviennent.
export function nearSerial(read, known) {
  const a = fold(read);
  if (a.length < 6) return null;
  const max = a.length >= 10 ? 2 : 1;
  const hits = new Map();
  for (const s of known || []) {
    const b = fold(s);
    if (!b) continue;
    const d = Math.abs(a.length - b.length);
    if (d > max) continue;
    if (b === a || (d && (a.length < b.length ? within(a, b) : within(b, a)))) {
      const prev = hits.get(b);
      if (!prev || d < prev.distance) hits.set(b, { serial: String(s), distance: d });
    }
  }
  if (!hits.size) return null;
  const best = [...hits.values()].sort((x, y) => x.distance - y.distance);
  return best.length === 1 || best[0].distance < best[1].distance ? best[0] : null;
}
// a se lit dans b en sautant des caractères de b
function within(a, b) {
  let i = 0;
  for (const c of b) if (c === a[i]) i++;
  return i === a.length;
}
// unités de volume, y compris les lectures abîmées de « m³ » (m, mw, md)
const VOL = '(M3|M³|DM3|DM³|L|M|MW|MD)(?![A-Z0-9])';

/**
 * @param {string} text   texte lu sur la photo
 * @param {'dcvg'|'compteur'} kind
 * @param {object} lists  listes du classeur (cfg.lists)
 * @param {string[]} codes valeurs des codes-barres / QR codes lus sur la photo
 * @param {{weak?:string[]}} opts  weak : mots lus avec peu de certitude (un n° lu dedans reste à vérifier)
 * @returns {{key:string,label:string,value:string,sure:boolean,seen:string}[]}
 */
export function parsePlate(text, kind, lists = {}, codes = [], { weak = [] } = {}) {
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
  const weakF = weak.map(fold).filter((w) => w.length >= 3);
  const clear = (v) => { const f = fold(v); return !weakF.some((w) => w.includes(f) || f.includes(w)); };

  // n° de série : après « N° de série », « S/N », « Serial »… ou sur la ligne d'en dessous quand
  // l'étiquette est au-dessus de la case ; sinon « N° » seul, long numéro isolé ou code-barres
  // (à vérifier)
  for (let i = 0; i < lines.length && !out.has(keys.serial); i++) {
    const m = lines[i].match(SERIAL_SURE);
    const v = m && cleanSerial(m[1]);
    if (v && hasDigit(v) && !isDate(v)) { put(keys.serial, v, clear(v), m[0]); break; }
    if (SERIAL_LABEL.test(lines[i]) && lines[i + 1]) {
      const tok = lines[i + 1].split(' ').map(cleanSerial).find((t) => t.length >= 6 && hasDigit(t) && !isDate(t));
      if (tok) put(keys.serial, tok, clear(tok), tok);
    }
  }
  if (!out.has(keys.serial)) {
    for (const l of lines) {
      const m = l.match(SERIAL_MAYBE);
      if (!m || OTHER_NUMBER.test(l.slice(0, m.index + m[0].length))) continue;
      const v = cleanSerial(m[1]);
      if (hasDigit(v) && !isDate(v)) { put(keys.serial, v, false, m[0]); break; }
    }
  }
  if (!out.has(keys.serial)) {
    // long numéro sans étiquette (souvent à côté du code-barres)
    for (const l of lines) {
      const toks = l.split(' ');
      const at = toks.findIndex((t) => { const c = cleanSerial(t); return c.length >= 8 && (c.match(/\d/g) || []).length >= 6 && !isDate(c) && !/[/.]/.test(c); });
      if (at < 0 || OTHER_NUMBER.test(toks.slice(0, at + 1).join(' '))) continue;
      put(keys.serial, cleanSerial(toks[at]), false, toks[at]);
      break;
    }
  }
  const code = codes.map((c) => String(c).trim()).find((c) => /^[A-Z0-9][A-Z0-9\-/.]{3,30}$/i.test(c) && hasDigit(c));
  if (code) {
    const s = out.get(keys.serial);
    if (s && fold(s.value) === fold(code)) s.sure = true; // le code-barres confirme la lecture
    else if (s && !s.sure) out.set(keys.serial, { ...s, value: code.toUpperCase(), seen: `code-barres : ${code} (texte : ${s.value})`.slice(0, 60) });
    else put(keys.serial, code.toUpperCase(), false, 'code-barres : ' + code);
  }

  // fabricant et identification (modèle) : valeurs des listes du classeur retrouvées sur la plaque
  for (const k of [keys.fab, keys.ident]) {
    const r = fromList(T, listOf(k));
    if (r) put(k, r.value, r.sure, r.seen);
  }

  // poids d'impulsion : « 1 imp = 0,1 m³ », « 0,1 m³/imp », « Imp. 10 dm³ », « Impulsion ≙ 1 m³ »
  const P1 = T.match(new RegExp(`(?:[1LIT]\\s*)?(?:IMP|TMP)\\w*\\.?\\s*[=:]\\s*${NUM}\\s*${VOL}`));
  const P2 = T.match(new RegExp(`${NUM}\\s*${VOL}\\s*/\\s*IMP`));
  const P3 = T.match(new RegExp(`IMP\\w*\\.?\\s*(?:[^\\sA-Z0-9]{1,3}|[A-Z](?![A-Z0-9]))?\\s*${NUM}\\s*${VOL}`));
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
    const g = fromList(T, gaz)?.value || (/\bNATURAL\b|GAZ\s+NAT/.test(T) && gaz.includes('NATUREL') ? 'NATUREL' : null);
    if (g) put('C35', g, true, g);
    // plage de pression : « 0,8 - 5 bar », « (0.8 ... 20) bar », « Pmin 0,8 bar … Pmax 5 bar »
    const pr = T.match(new RegExp(`${NUM}\\s*(?:\\.{2,3}|…|-|–|A|TO|/)\\s*${NUM}[A-Z]?\\s*\\)?\\s*B[A-Z]{0,2}(?![A-Z0-9])`))
      || T.match(new RegExp(`P\\s*MIN\\s*[=:]?\\s*${NUM}\\s*(?:BAR)?[\\s\\S]{0,40}?P\\s*MAX\\s*[=:]?\\s*${NUM}`));
    if (pr) {
      const a = readNum(pr[1]), b = readNum(pr[2]);
      const want = `${comma(a.v)}/${comma(b.v)}`;
      const hit = listOf('C39').find((v) => String(v).replace(/\s/g, '').replace(/\./g, ',') === want);
      put('C39', hit || want, !!hit && !a.fixed && !b.fixed, pr[0]);
    }
    // plage de température de mesure : « -25 / +55 °C », « (-25 ... +70) °C », « T (-40°C;+70°C) ».
    // La température ambiante (« Température ambiante », « Tamb ») est une autre plage : ignorée.
    // Signe moins perdu (« 25 1 +55 °C », « (40°C:+70°C) ») ou chiffre douteux : à vérifier.
    const pairs = listOf('C38').map((v) => [v, numbers(v)]).filter(([, n]) => n.length === 2);
    for (const l of lines) {
      if (/AMB/.test(l)) continue;
      const tr = l.match(/(-\s?\d{1,2})\s*°?\s*C?\s*(?:\.{2,3}|…|\/|;|:|A|TO|-|–)\s*\+?\s*(\d{2})\s*\)?\s*°?\s*C(?![A-Z])/)
        || l.match(/(?:^|[\s([])(\d{2})\s*°?\s*C?\s*[;:/1I|.]{0,3}\s*\+\s*(\d{2})\s*\)?\s*°?\s*C(?![A-Z])/);
      if (!tr) continue;
      const fixed = !tr[1].includes('-');
      const a = -Math.abs(+tr[1].replace(/\s/g, '')), b = +tr[2];
      const hit = pairs.find(([, n]) => n[0] === a && n[1] === b)?.[0];
      const near = hit ? null : pairs.find(([, n]) => n[1] === b && Math.abs(n[0] - a) === 1)?.[0];
      put('C38', hit || near || `${a} / +${b}`, !!hit && !fixed, tr[0]);
      break;
    }
    // n° de la sonde de température (convertisseurs à sonde intégrée)
    const sm = T.match(/SONDE[^=:\n]{0,30}[=:]\s*([A-Z0-9][A-Z0-9\-/.]{4,30})/);
    if (sm && hasDigit(sm[1])) { const v = cleanSerial(sm[1]); put('C54', v, clear(v), sm[0]); }
    // certificat d'examen de type : valeur de la liste retrouvée telle quelle sur la plaque ;
    // si seul le n° est lu (sans date ni révision) et qu'une seule valeur y correspond : à vérifier
    const appro = listOf('C23').map(String);
    const tf = fold(T);
    const full = appro.filter((v) => fold(v).length >= 6 && tf.includes(fold(v)));
    if (full.length) {
      full.sort((a, b) => fold(b).length - fold(a).length);
      put('C23', full[0], full.length === 1, full[0]);
    } else {
      const core = (v) => fold(strip(v).split(/\s+(?:DU|REV|DATED|OF)\b/)[0]);
      const part = appro.filter((v) => core(v).length >= 6 && tf.includes(core(v)));
      if (part.length === 1) put('C23', part[0], false, part[0]);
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
