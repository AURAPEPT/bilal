// Tournées : lecture d'un tableau d'interventions (Excel ou CSV), repérage des colonnes,
// ordre de passage proposé et liens Waze et Google Maps. Fonctions pures, utilisées par le serveur,
// l'interface et les tests.

export const TOUR_FIELDS = [
  // plusieurs colonnes « poste » : la désignation (nom) l'emporte sur le code
  { key: 'site', label: 'Poste / site', re: /\b(poste|site|lieu|installation|point de comptage|pdc|emplacement|nom du poste|libelle)s?\b/,
    prefer: /\b(designation|nom|libelle|raison sociale|enseigne)\b/ },
  // « N° rue » + « Rue » : le numéro est ajouté devant la rue
  { key: 'number', label: 'N° dans la rue', re: /\b(n rue|n de rue|n de la rue|num rue|numero de rue|numero rue|n voie|n de voie|numero de voie|no rue)\b/ },
  { key: 'address', label: 'Adresse', re: /\b(adresse|adr|rue|voie)s?\b/, not: /\b(mail|e-mail|email|courriel|ip)\b/ },
  { key: 'postcode', label: 'Code postal', re: /\b(code postal|cp|c p|postal)s?\b/ },
  { key: 'city', label: 'Commune', re: /\b(commune|ville|localite|city)s?\b/ },
  // plusieurs colonnes de dates : l'échéance ou la date prévue l'emporte ; une date passée (dernière visite,
  // mise en service…) n'est pas prise d'office
  // DLV : date limite de validité ; à défaut d'indication, celle du DCVG (convertisseur) avant celle du compteur
  { key: 'date', label: 'Date', re: /\b(date|jour|echeance|butoir|dlv|prevue?|planifiee?|rdv|passage|prochaine? (?:visite|verif\w*|vp|vpe|intervention|controle))s?\b/,
    best: /\b(dlv|echeances?|prochaine?) .*\b(convertisseur|conv|dcvg|vpe|vpec)\b/,
    prefer: /\b(echeances?|butoir|limite|dlv|prochaine?|prevues?|planifiees?|a faire|souhaitees?|rdv)\b/,
    not: /\b(derniere?|precedente?|realisee?|realisation|effectuee?|faite|creation|mise en service|installation|pose|fabrication|naissance|modification|mise a jour|saisie|maj)\b/ },
  { key: 'time', label: 'Heure de RDV', re: /\b(heure|horaire|creneau)s?\b/ },
  // durée prévue sur place : « Durée », « Durée d'intervention », « Temps sur place », « Temps d'intervention »
  { key: 'duration', label: 'Durée d’intervention (min)', re: /\b(durees?|temps sur place|temps d intervention|temps inter|temps passe)\b/ },
  // n° GI = n° d'intervention : « N° d'intervention », « Numéro de l'intervention », « Intervention N° », « Bon d'intervention »…
  // (« Type d'intervention » ou « Intervention » seul restent le type)
  { key: 'gi', label: 'N° GI (n° d’intervention)', re: /\b(gi|n gi|num gi|numero gi|pce|ordre de travail|ot|(?:n|num|numero|ref|reference|bon|code|id)(?: (?:de l|de la|de|du|d))? interventions?|interventions? n)s?\b/,
    prefer: /\b(gi|n gi|pce)\b/, not: /\b(statut|etat|status|date)\b/ },
  { key: 'serial', label: 'N° de série', re: /\b(serie|n serie|serial|sn|ns)s?\b/ },
  { key: 'type', label: 'Type d’intervention', re: /\b(type|nature|operation|intervention|prestation|motif)s?\b/ },
  { key: 'client', label: 'Client', re: /\b(client|demandeur|detenteur|donneur d ordre|exploitant)s?\b/ },
  { key: 'contact', label: 'Contact / téléphone', re: /\b(contact|tel|telephone|portable|gsm)s?\b/ },
  { key: 'note', label: 'Remarque', re: /\b(remarque|commentaire|observation|note|info|infos)s?\b/ },
  // « Coordonnées X / Y » en degrés : X = longitude, Y = latitude
  { key: 'lat', label: 'Latitude', re: /\b(lat|latitude|coordonnees? y|coord y|gps y)s?\b|^y\b/ },
  { key: 'lon', label: 'Longitude', re: /\b(lon|lng|long|longitude|coordonnees? x|coord x|gps x)s?\b|^x\b/ },
  { key: 'gps', label: 'Coordonnées GPS', re: /\b(gps|coordonnees|coord|coords|position)s?\b/ },
  // programmation annuelle seulement : technicien désigné dans le fichier
  { key: 'tech', label: 'Technicien (si déjà attribué)', re: /\b(technicien|intervenant|agent|operateur|tech|charge d affaires?)s?\b/, planOnly: true },
];
export const MAX_STOPS = 2000;

// valeur de cellule sans accents ni ponctuation (sans la règle « N° » des intitulés)
const plain = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/n[°ºo]\s*/g, 'n ').replace(/[^a-z0-9]+/g, ' ').trim();
const cell = (v) => (v === null || v === undefined ? '' : typeof v === 'object' ? (v.v ?? '') : v);
const text = (v) => { const x = cell(v); return typeof x === 'number' ? String(x) : String(x).replace(/\s+/g, ' ').trim(); };

// devine à quel champ correspond un intitulé de colonne
// (le mot reconnu le plus tôt l'emporte : « Adresse du poste » = adresse, « Nom du poste » = poste)
export function fieldOfHeader(h) {
  const n = norm(h);
  if (!n || n.length > 60) return null;
  let best = null;
  for (const f of TOUR_FIELDS) {
    if (f.not && f.not.test(n) && !(f.prefer && f.prefer.test(n))) continue;
    const m = f.re.exec(n);
    if (m && (!best || m.index < best.at)) best = { key: f.key, at: m.index };
  }
  return best?.key ?? null;
}

// ligne d'en-tête (parmi les 15 premières) et correspondance colonne -> champ
export function detectColumns(rows) {
  let best = { headerRow: -1, map: {}, score: 0 };
  for (let r = 0; r < Math.min(rows.length, 15); r++) {
    const map = {};
    const pref = {};
    (rows[r] || []).forEach((v, c) => {
      if (typeof cell(v) !== 'string') return;
      const k = fieldOfHeader(v);
      if (!k) return;
      const f = TOUR_FIELDS.find((x) => x.key === k), h = norm(v);
      const p = f.best?.test(h) ? 2 : f.prefer?.test(h) ? 1 : 0;
      if (map[k] === undefined || p > pref[k]) { map[k] = c; pref[k] = p; }
    });
    const score = Object.keys(map).length;
    if (score > best.score) best = { headerRow: r, map, score };
  }
  if (best.score < 2) return { headerRow: -1, map: {} };
  return { headerRow: best.headerRow, map: best.map };
}

// date Excel (numéro de série) ou texte jj/mm/aaaa, aaaa-mm-jj… -> AAAA-MM-JJ
// échéance donnée au mois : « 03/2027 », « 2027-03 », « mars 2027 », « mars-27 » -> « 2027-03 »
const MONTHS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'];
export function parseMonth(v) {
  const s = plain(text(v));
  let m = /^(\d{1,2}) (\d{4})$/.exec(s), y, mo;
  if (m) { mo = +m[1]; y = +m[2]; }
  else if ((m = /^(\d{4}) (\d{1,2})$/.exec(s))) { y = +m[1]; mo = +m[2]; }
  else if ((m = /^([a-z]{3,9}) (\d{4}|\d{2})$/.exec(s))) {
    const hits = MONTHS.filter((x) => x.startsWith(m[1])); // « juil » : juillet ; « jui » : ambigu
    if (hits.length !== 1) return null;
    mo = MONTHS.indexOf(hits[0]) + 1; y = m[2].length === 2 ? 2000 + +m[2] : +m[2];
  } else return null;
  return mo >= 1 && mo <= 12 && y >= 1990 && y <= 2100 ? `${y}-${String(mo).padStart(2, '0')}` : null;
}

// « 12 » + « RUE DES LILAS » -> « 12 RUE DES LILAS »
const withNumber = (no, street) => (no && street && !street.startsWith(no) && no.length <= 12 ? `${no} ${street}` : street);

// contact exporté en champs séparés par « ; » (nom;téléphone;…) : parties non vides, numéros au format français
export function contactText(v) {
  const t = text(v);
  if (!t.includes(';')) return t.slice(0, 120);
  const parts = t.split(';').map((x) => x.trim()).filter(Boolean)
    .map((x) => (/^33[1-9]\d{8}$/.test(x) ? ('0' + x.slice(2)).replace(/(\d{2})(?=\d)/g, '$1 ') : x));
  return [...new Set(parts)].join(' · ').slice(0, 120);
}

// lignes déjà traitées ou à ne pas faire : OT clôturé (CLOT, TCLO), intervention annulée, contrat inactif…
const CLOSED_VALUE = /^(clot|tclo|clos|close|cloture|cloturee?|termine|terminee|realise|realisee|annule|annulee|supprime|supprimee|resilie|resiliee|inactif|inactive)\b/;
function closingColumns(header) {
  const out = [];
  (header || []).forEach((h, c) => {
    const n = norm(text(h));
    if (/\bannul/.test(n)) out.push({ c, label: text(h), cancel: true });
    else if (/\b(statut|etat|status|contrat)\b/.test(n)) out.push({ c, label: text(h) });
  });
  return out;
}
function closedOf(row, cols) {
  for (const { c, label, cancel } of cols) {
    const v = text(row[c]);
    if (!v) continue;
    const n = plain(v);
    if (cancel ? !/^(non|n|0|faux|false|no)$/.test(n) && n !== '' : CLOSED_VALUE.test(n)) return `${label} : ${v}`.slice(0, 80);
  }
  return '';
}

export function parseDate(v) {
  const x = cell(v);
  const iso = (y, m, d) => {
    if (y < 100) y += 2000;
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? dt.toISOString().slice(0, 10) : null;
  };
  if (typeof x === 'number') {
    if (x < 20000 || x > 80000) return null; // 1954 – 2119
    return new Date(Date.UTC(1899, 11, 30) + Math.floor(x) * 86400000).toISOString().slice(0, 10);
  }
  const s = String(x).trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})\b/.exec(s);
  if (m) return iso(+m[3], +m[2], +m[1]);
  return null;
}

const num = (v) => {
  const x = cell(v);
  if (typeof x === 'number') return x;
  const n = Number(String(x).trim().replace(',', '.'));
  return String(x).trim() && Number.isFinite(n) ? n : null;
};
export function parseLatLon(v) {
  // « 49.25, 4.05 » · « 49,25 ; 4,05 » · « 49.25 4.05 » · « 49,25 4,05 »
  const s = text(v);
  if (!s) return null;
  const parts = /[;/]/.test(s) ? s.split(/[;/]/) : /\d\.\d/.test(s) ? s.split(/[,\s]+/) : s.split(/\s+/);
  if (parts.length !== 2) return null;
  const [lat, lon] = parts.map((x) => Number(x.trim().replace(',', '.')));
  return validLatLon(lat, lon) ? { lat, lon } : null;
}
export const validLatLon = (lat, lon) => Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && !(lat === 0 && lon === 0);

function excelTime(v) {
  const x = cell(v);
  if (typeof x === 'number' && x >= 0 && x < 1) { const m = Math.round(x * 1440); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; }
  const m = /(\d{1,2})\s*[:hH]\s*(\d{2})?/.exec(text(x));
  return m ? `${m[1].padStart(2, '0')}:${m[2] || '00'}` : '';
}
// durée en minutes : 45 · « 45 min » · « 1 h 30 » · « 1h » · « 01:30 » · « 1,5 h » · heure Excel (fraction de jour)
export function parseDuration(v) {
  const x = cell(v);
  let m;
  if (typeof x === 'number') m = x > 0 && x < 1 ? x * 1440 : x;
  else {
    const t = text(x).toLowerCase().replace(',', '.');
    if (!t) return null;
    let r;
    if ((r = /^(\d{1,2})\s*[:h]\s*(\d{1,2})?\s*(min|mn)?$/.exec(t))) m = +r[1] * 60 + +(r[2] || 0);
    else if ((r = /^(\d+(?:\.\d+)?)\s*(h|heures?)$/.exec(t))) m = +r[1] * 60;
    else if ((r = /^(\d+(?:\.\d+)?)\s*(min|mn|minutes?|m)?$/.exec(t))) m = +r[1];
    else return null;
  }
  m = Math.round(m);
  return Number.isFinite(m) && m >= 0 && m <= 600 ? m : null;
}

const serialText = (v) => { const x = cell(v); return typeof x === 'number' ? (Number.isInteger(x) ? String(x) : String(x)) : text(x); };
function postcodeText(v) {
  const x = cell(v);
  if (typeof x === 'number' && Number.isInteger(x) && x >= 1000 && x < 100000) return String(x).padStart(5, '0');
  return text(x).slice(0, 10);
}

// lignes du tableau -> arrêts de la tournée
export function rowsToStops(rows, headerRow, map) {
  const stops = [];
  const closers = closingColumns(rows[headerRow]);
  const at = (row, k) => (map[k] === undefined || map[k] === null || map[k] === '' ? '' : row[+map[k]]);
  for (let r = headerRow + 1; r < rows.length && stops.length < MAX_STOPS; r++) {
    const row = rows[r] || [];
    if (!row.some((v) => text(v) !== '')) continue;
    const s = {
      id: 's' + (stops.length + 1),
      site: text(at(row, 'site')).slice(0, 160),
      address: withNumber(text(at(row, 'number')), text(at(row, 'address'))).slice(0, 200),
      postcode: postcodeText(at(row, 'postcode')),
      city: text(at(row, 'city')).slice(0, 100),
      date: parseDate(at(row, 'date')),
      time: excelTime(at(row, 'time')),
      duration: parseDuration(at(row, 'duration')),
      gi: serialText(at(row, 'gi')).slice(0, 40),
      serial: serialText(at(row, 'serial')).slice(0, 40),
      type: text(at(row, 'type')).slice(0, 60),
      client: text(at(row, 'client')).slice(0, 100),
      contact: contactText(at(row, 'contact')),
      note: text(at(row, 'note')).slice(0, 300),
      ...(map.tech !== undefined && map.tech !== null && map.tech !== '' && text(at(row, 'tech')) ? { tech: text(at(row, 'tech')).slice(0, 80) } : {}),
      lat: null, lon: null, geo: 'pending', geoLabel: '', done: false,
    };
    if (!s.date && text(at(row, 'date'))) {
      s.dateText = text(at(row, 'date')).slice(0, 40);
      const mo = parseMonth(at(row, 'date'));
      if (mo) s.month = mo; // programmation : à faire dans le mois (ou avant, selon les règles)
    }
    const why = closedOf(row, closers);
    if (why) s.closed = why; // programmation : exclue d'office (affichée à part)
    const lat = num(at(row, 'lat')), lon = num(at(row, 'lon'));
    const gps = validLatLon(lat, lon) ? { lat, lon } : parseLatLon(at(row, 'gps'));
    if (gps) Object.assign(s, gps, { geo: 'file' });
    // ligne sans lieu ni adresse ni coordonnées : ignorée (totaux, lignes de séparation…)
    if (!s.site && !s.address && !s.city && !gps) continue;
    stops.push(s);
  }
  return stops;
}

// texte envoyé au service de géocodage
export function geocodeQuery(s) {
  const q = [s.address, s.postcode, s.city].filter(Boolean).join(' ').trim();
  if (s.address && (s.postcode || s.city || /\b\d{5}\b/.test(s.address))) return q;
  if (s.address) return [s.address, s.site].filter(Boolean).join(' ');
  return [s.postcode, s.city].filter(Boolean).join(' ') || s.site;
}

// ---------- distances et ordre de passage ----------
export function haversine(a, b) {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
export const hasPos = (p) => p && validLatLon(p.lat, p.lon);

// longueur (km à vol d'oiseau) d'un parcours
export function routeLength(points, { start = null, roundTrip = false } = {}) {
  const seq = [...(hasPos(start) ? [start] : []), ...points.filter(hasPos)];
  let km = 0;
  for (let i = 1; i < seq.length; i++) km += haversine(seq[i - 1], seq[i]);
  if (roundTrip && hasPos(start) && seq.length > 1) km += haversine(seq[seq.length - 1], start);
  return km;
}

// ---------- ordre de passage sur une matrice de coûts ----------
// C : tableau plat n×n, C[a*n+b] = coût du trajet a -> b (temps ou distance, peut être
// asymétrique). Avec `fixedStart`, le nœud 0 est le point de départ (toujours en tête) ;
// `roundTrip` (avec départ) ajoute le retour au départ. Renvoie l'ordre des nœuds.
// Jusqu'à EXACT_MAX arrêts : ordre optimal exact (programmation dynamique de Held-Karp) ;
// au-delà : plus proche voisin puis améliorations locales (2-opt, déplacement de 1 à 3 arrêts).
export const EXACT_MAX = 15;
export function solveOrder(C, n, { fixedStart = false, roundTrip = false, timeBudget = 1500 } = {}) {
  const lo = fixedStart ? 1 : 0;
  if (n - lo <= 1) return [...Array(n).keys()];
  const ret = fixedStart && roundTrip;
  return n - lo <= EXACT_MAX ? heldKarp(C, n, lo, ret) : localSearch(C, n, lo, ret, timeBudget);
}

// recherche locale seule (au-delà de EXACT_MAX ; exportée pour les tests)
export const approxOrder = (C, n, { fixedStart = false, roundTrip = false, timeBudget = 1500 } = {}) =>
  localSearch(C, n, fixedStart ? 1 : 0, fixedStart && roundTrip, timeBudget);

// coût d'un ordre (nœuds) sur la matrice
export function seqCost(C, n, seq, { roundTrip = false } = {}) {
  let c = 0;
  for (let i = 1; i < seq.length; i++) c += C[seq[i - 1] * n + seq[i]];
  return roundTrip && seq.length > 1 ? c + C[seq[seq.length - 1] * n + seq[0]] : c;
}

function heldKarp(C, n, lo, ret) {
  const m = n - lo, full = (1 << m) - 1;
  const node = (k) => k + lo;
  const dp = new Float64Array((full + 1) * m).fill(Infinity);
  const par = new Int8Array((full + 1) * m).fill(-1);
  for (let k = 0; k < m; k++) dp[(1 << k) * m + k] = lo ? C[node(k)] : 0; // C[0*n + node]
  for (let mask = 1; mask <= full; mask++) {
    for (let k = 0; k < m; k++) {
      if (!(mask & (1 << k))) continue;
      const v = dp[mask * m + k];
      if (v === Infinity) continue;
      const row = node(k) * n;
      for (let j = 0; j < m; j++) {
        if (mask & (1 << j)) continue;
        const nm = mask | (1 << j), w = v + C[row + node(j)];
        if (w < dp[nm * m + j]) { dp[nm * m + j] = w; par[nm * m + j] = k; }
      }
    }
  }
  let best = Infinity, last = 0;
  for (let k = 0; k < m; k++) {
    const w = dp[full * m + k] + (ret ? C[node(k) * n] : 0);
    if (w < best) { best = w; last = k; }
  }
  const out = [];
  for (let mask = full, k = last; k >= 0;) { out.push(node(k)); const pk = par[mask * m + k]; mask &= ~(1 << k); k = pk; }
  out.reverse();
  return lo ? [0, ...out] : out;
}

function localSearch(C, n, lo, ret, budget) {
  const t0 = Date.now();
  const c = (a, b) => C[a * n + b];
  const nearest = (first) => {
    const seq = lo ? (first === null ? [0] : [0, first]) : [first];
    const used = new Uint8Array(n); for (const x of seq) used[x] = 1;
    while (seq.length < n) {
      const last = seq[seq.length - 1];
      let bj = -1;
      for (let j = 0; j < n; j++) if (!used[j] && (bj < 0 || c(last, j) < c(last, bj))) bj = j;
      seq.push(bj); used[bj] = 1;
    }
    return seq;
  };
  const cost = (seq) => seqCost(C, n, seq, { roundTrip: ret });
  // plusieurs premiers arrêts essayés (petites tournées), sinon plus proche voisin depuis le départ
  const firsts = n <= 150 ? [...Array(n).keys()].slice(lo) : [lo ? null : 0];
  let best = null;
  for (const f of firsts) {
    if (best && Date.now() - t0 > budget / 2) break;
    const s = improve(nearest(f)); const v = cost(s);
    if (!best || v < best.v - 1e-9) best = { s, v };
  }
  return best.s;

  function improve(seq) {
    const N = seq.length;
    // coût du trajet seq[i] -> seq[i+1] (et retour éventuel)
    const nxt = (i) => (i + 1 < N ? seq[i + 1] : ret ? seq[0] : -1);
    const cc = (a, b) => (a < 0 || b < 0 ? 0 : c(a, b));
    for (let pass = 0, better = true; better && pass < 50 && Date.now() - t0 < budget; pass++) {
      better = false;
      // 2-opt : inverse le tronçon i..j (coûts asymétriques : sommes avant / arrière)
      const fw = new Float64Array(N), bw = new Float64Array(N);
      const prefix = () => { for (let k = 1; k < N; k++) { fw[k] = fw[k - 1] + c(seq[k - 1], seq[k]); bw[k] = bw[k - 1] + c(seq[k], seq[k - 1]); } };
      prefix();
      for (let i = Math.max(lo, 1); i < N - 1; i++) {
        for (let j = i + 1; j < N; j++) {
          const a = seq[i - 1], b = seq[i], d = seq[j], e = nxt(j);
          const delta = cc(a, d) + (bw[j] - bw[i]) + cc(b, e) - (cc(a, b) + (fw[j] - fw[i]) + cc(d, e));
          if (delta < -1e-9) {
            seq = [...seq.slice(0, i), ...seq.slice(i, j + 1).reverse(), ...seq.slice(j + 1)];
            prefix(); better = true;
          }
        }
      }
      // sans départ imposé, le tout premier arrêt peut aussi changer : rotation par inversion du début
      if (!lo) {
        for (let j = 1; j < N; j++) {
          const e = nxt(j), d = seq[j], b = seq[0];
          const delta = (bw[j] - bw[0]) + cc(b, e) - ((fw[j] - fw[0]) + cc(d, e));
          if (delta < -1e-9) { seq = [...seq.slice(0, j + 1).reverse(), ...seq.slice(j + 1)]; prefix(); better = true; }
        }
      }
      // déplace un groupe de 1 à 3 arrêts consécutifs à un meilleur endroit
      for (let len = 1; len <= 3; len++) {
        for (let i = lo; i + len <= N; i++) {
          const p = i > 0 ? seq[i - 1] : -1, f = seq[i], l = seq[i + len - 1], q = i + len < N ? seq[i + len] : ret ? seq[0] : -1;
          const gain = cc(p, f) + cc(l, q) - cc(p, q);
          const rest = [...seq.slice(0, i), ...seq.slice(i + len)];
          const R = rest.length;
          let bk = -1, bd = -1e-9;
          for (let k = lo; k <= R; k++) {
            if (k === i) continue;
            const a = k > 0 ? rest[k - 1] : -1, b = k < R ? rest[k] : ret ? rest[0] : -1;
            const d = cc(a, f) + cc(l, b) - cc(a, b) - gain;
            if (d < bd) { bd = d; bk = k; }
          }
          if (bk >= 0) { seq = [...rest.slice(0, bk), ...seq.slice(i, i + len), ...rest.slice(bk)]; better = true; }
        }
      }
    }
    return seq;
  }
}

// Compromis temps / km : on part de l'ordre le plus rapide, puis on cherche l'ordre qui fait le
// moins de kilomètres sans dépasser ce temps de plus de `tolerance` (5 %, 3 min au moins), en
// essayant plusieurs pondérations temps + λ × distance. T en secondes, D en mètres.
export function solveBalanced(T, D, n, opts = {}, { ratio = 0.05, minSec = 180 } = {}) {
  const rt = { roundTrip: !!(opts.fixedStart && opts.roundTrip) };
  const budget = n > EXACT_MAX + 1 ? 300 : undefined;
  const fast = solveOrder(T, n, { ...opts, ...(budget ? { timeBudget: budget * 2 } : {}) });
  const tBest = seqCost(T, n, fast, rt), limit = tBest + Math.max(ratio * tBest, minSec);
  let best = { seq: fast, t: tBest, d: seqCost(D, n, fast, rt) };
  const C = new Float64Array(n * n);
  for (const lambda of [0.01, 0.02, 0.04, 0.08, 0.15, 0.3, 0.6, 1.2, 5]) { // secondes par mètre
    for (let k = 0; k < n * n; k++) C[k] = T[k] + lambda * D[k];
    const seq = solveOrder(C, n, { ...opts, ...(budget ? { timeBudget: budget } : {}) });
    const t = seqCost(T, n, seq, rt), d = seqCost(D, n, seq, rt);
    if (t <= limit && (d < best.d - 1e-6 || (Math.abs(d - best.d) < 1e-6 && t < best.t))) best = { seq, t, d };
  }
  return best.seq;
}

// Découpe en `ceil(n / perDay)` journées de `perDay` arrêts au plus un parcours global déjà
// ordonné (`order`), en coupant aux meilleurs endroits : chaque journée part du départ (s'il y en
// a un) et y revient si `roundTrip`. dist(a, b) : distance entre deux points.
export function splitTour(order, perDay, { start = null, roundTrip = false, dist = haversine } = {}) {
  const n = order.length, per = Math.max(1, Math.floor(perDay) || 1), K = Math.ceil(n / per);
  if (n === 0) return [];
  const st = hasPos(start) ? start : null;
  const P = new Float64Array(n);
  for (let i = 1; i < n; i++) P[i] = P[i - 1] + dist(order[i - 1], order[i]);
  const day = (i, j) => (st ? dist(st, order[i]) : 0) + P[j - 1] - P[i] + (st && roundTrip ? dist(order[j - 1], st) : 0);
  // f[k][i] : coût minimal des i premiers arrêts en k journées
  const f = Array.from({ length: K + 1 }, () => new Float64Array(n + 1).fill(Infinity));
  const cut = Array.from({ length: K + 1 }, () => new Int32Array(n + 1).fill(-1));
  f[0][0] = 0;
  for (let k = 1; k <= K; k++) {
    for (let j = k; j <= n; j++) {
      for (let i = Math.max(k - 1, j - per); i < j; i++) {
        if (f[k - 1][i] === Infinity) continue;
        const v = f[k - 1][i] + day(i, j);
        if (v < f[k][j]) { f[k][j] = v; cut[k][j] = i; }
      }
    }
  }
  const out = [];
  for (let k = K, j = n; k > 0; k--) { const i = cut[k][j]; out.unshift(order.slice(i, j)); j = i; }
  return out;
}

// matrice des distances à vol d'oiseau (km)
export function haversineMatrix(nodes) {
  const n = nodes.length, C = new Float64Array(n * n);
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) C[a * n + b] = C[b * n + a] = haversine(nodes[a], nodes[b]);
  return C;
}

// Ordre de passage court à vol d'oiseau. Renvoie les indices de `points` dans l'ordre proposé ;
// les points sans position restent à la fin, dans leur ordre d'origine.
export function optimizeOrder(points, { start = null, roundTrip = false } = {}) {
  const idx = points.map((p, i) => i).filter((i) => hasPos(points[i]));
  const rest = points.map((p, i) => i).filter((i) => !hasPos(points[i]));
  if (idx.length < 2) return [...idx, ...rest];
  const fixed = hasPos(start);
  const nodes = [...(fixed ? [start] : []), ...idx.map((i) => points[i])];
  const seq = solveOrder(haversineMatrix(nodes), nodes.length, { fixedStart: fixed, roundTrip });
  return [...seq.filter((k) => !(fixed && k === 0)).map((k) => idx[k - (fixed ? 1 : 0)]), ...rest];
}

// ---------- itinéraires routiers ----------
// Trajets à demander au service d'itinéraire : chaque requête suit une chaîne de points
// (départ, étapes, arrivée ; au plus `maxPts` points) et renvoie la distance et la durée de chaque
// tronçon. On enchaîne les trajets manquants pour en couvrir un maximum par requête.
// arcs : liste de [a, b] (indices de points, a ≠ b). Renvoie des chaînes d'indices.
export function planTrails(arcs, maxPts = 17) {
  const out = new Map();
  for (const [a, b] of arcs) { if (a === b) continue; if (!out.has(a)) out.set(a, new Set()); out.get(a).add(b); }
  let left = [...out.values()].reduce((x, s) => x + s.size, 0);
  const deg = (v) => out.get(v)?.size || 0;
  const trails = [];
  let cur = null;
  while (left > 0) {
    if (cur === null || !deg(cur)) cur = [...out.keys()].find((v) => deg(v) > 0);
    const trail = [cur];
    while (trail.length < maxPts && deg(cur)) {
      let nx = null;
      for (const b of out.get(cur)) if (nx === null || deg(b) > deg(nx)) nx = b;
      out.get(cur).delete(nx); left--;
      trail.push(nx); cur = nx;
    }
    trails.push(trail);
  }
  return trails;
}

// décode une géométrie « polyline » (précision 5) en [[lat, lon], …]
export function decodePolyline(str, prec = 5) {
  const f = 10 ** prec, out = [];
  let i = 0, lat = 0, lon = 0;
  while (i < str.length) {
    for (let k = 0; k < 2; k++) {
      let r = 0, sh = 0, b;
      do { b = str.charCodeAt(i++) - 63; r |= (b & 31) << sh; sh += 5; } while (b >= 32 && i <= str.length);
      const v = r & 1 ? ~(r >> 1) : r >> 1;
      if (k === 0) lat += v; else lon += v;
    }
    out.push([lat / f, lon / f]);
  }
  return out;
}

// découpe la géométrie d'un trajet à étapes en tronçons, aux points d'arrivée de chaque tronçon
export function splitGeometry(geom, ends) {
  const parts = [];
  let from = 0;
  ends.forEach(([lat, lon], k) => {
    let bi = from, bd = Infinity;
    if (k === ends.length - 1) bi = geom.length - 1;
    else {
      for (let j = from; j < geom.length; j++) {
        const d = (geom[j][0] - lat) ** 2 + (geom[j][1] - lon) ** 2;
        if (d < bd) { bd = d; bi = j; }
        if (d < 1e-10) break; // sommet confondu avec l'étape (≈ 1 m)
      }
    }
    parts.push(geom.slice(from, bi + 1));
    from = bi;
  });
  return parts;
}

// « HH:MM » -> minutes depuis minuit (null si invalide)
export const hhmm = (v) => { const m = /^(\d{1,2}):(\d{2})$/.exec(v || ''); return m ? +m[1] * 60 + +m[2] : null; };

// Durée prévue sur place pour un arrêt : la sienne (colonne « Durée » ou saisie), sinon celle de son
// type d'intervention, sinon 60 min pour une mise en service (MES), sinon la durée par défaut de la tournée (45 min).
export const typeKey = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim().slice(0, 60);
const MES_MIN = 60;
const isMes = (key) => /\b(MES|MISE EN SERVICE)\b/.test(key);
// Type affiché : simplement « MES » ou « VPE », quelle que soit l'écriture du fichier (« MES DCVG », « Mise en service »…).
// Les autres types, ou les deux à la fois, restent tels quels ; la donnée d'origine n'est pas modifiée.
export function typeLabel(type) {
  const k = typeKey(type), mes = isMes(k), vpe = /\b(VPE|VERIFICATION PERIODIQUE)\b/.test(k);
  return mes !== vpe ? (mes ? 'MES' : 'VPE') : String(type ?? '').trim();
}
export const typeGroup = (type) => typeKey(typeLabel(type)); // clé commune : « MES DCVG » et « MES » partagent la même durée
export const typesIn = (stops) => [...new Map(stops.filter((s) => typeGroup(s.type)).map((s) => [typeGroup(s.type), typeLabel(s.type)])).entries()];
// durées réglées avant le regroupement : « MES DCVG » devient « MES » (un réglage « MES » existant est prioritaire)
export const groupDurations = (byType) => Object.fromEntries(Object.entries(byType || {}).sort(([a], [b]) => (a === typeGroup(a)) - (b === typeGroup(b))).map(([k, v]) => [typeGroup(k), v]));
export function onsiteOf(s, plan = {}) {
  if (Number.isInteger(s?.duration)) return s.duration;
  const byType = plan.onsiteByType || {};
  const k = typeKey(s?.type);
  const g = typeGroup(s?.type);
  if (k && Number.isInteger(byType[k])) return byType[k];
  if (g && Number.isInteger(byType[g])) return byType[g];
  const base = Number.isInteger(plan.onsite) ? plan.onsite : 45;
  return isMes(k) && base > 0 ? Math.max(MES_MIN, base) : base; // 0 : temps sur place non compté
}

// Horaires d'une journée : départ à `startTime` (HH:MM) ; legs[i] = durée (s) du trajet vers
// l'arrêt i (null si inconnue : calcul arrêté) ; onsite[i] = minutes sur place ; rdv[i] = heure de
// rendez-vous en minutes (ou null). En avance sur un rendez-vous, on attend l'heure prévue.
// Renvoie pour chaque arrêt { arrive, start, end, wait, late } (minutes ; null si inconnu).
export function schedule(legs, startTime, onsite, rdv = []) {
  const t0 = hhmm(startTime);
  const svc = (i) => (Array.isArray(onsite) ? onsite[i] ?? 0 : onsite ?? 0);
  const out = [];
  let t = t0, ok = t0 != null;
  for (let i = 0; i < legs.length; i++) {
    if (!ok || legs[i] == null) { ok = false; out.push({ arrive: null, start: null, end: null, wait: 0, late: 0 }); continue; }
    const arrive = t + legs[i] / 60;
    const r = rdv[i] ?? null;
    const start = r != null && arrive < r ? r : arrive;
    const end = start + svc(i);
    out.push({ arrive: Math.round(arrive), start: Math.round(start), end: Math.round(end), wait: Math.round(start - arrive), late: r != null && arrive > r ? Math.round(arrive - r) : 0 });
    t = end;
  }
  return out;
}

// heures d'arrivée estimées (sans rendez-vous) : `onsite` minutes sur place par arrêt (nombre ou tableau)
export function arrivalTimes(legs, startTime, onsite) {
  return schedule(legs, startTime, onsite).map((x) => x.arrive);
}

// ---------- ordre de passage avec heures de rendez-vous ----------
// Même matrice de coût C que solveOrder, plus T (durées en s), l'heure de départ (min), le temps sur
// place (min) et l'heure de RDV (min ou null) de chaque nœud. On cherche d'abord à ne pas arriver en
// retard aux rendez-vous (retard total le plus faible, 5 min de marge), puis le coût le plus faible.
// Jusqu'à 9 arrêts : tous les ordres sont essayés ; au-delà : améliorations locales.
// Renvoie { seq, late: [{ node, min }] } (late : rendez-vous qu'il reste impossible de tenir).
export function solveTimed(C, T, n, { fixedStart = false, roundTrip = false, startMin = 480, service = [], rdv = [], timeBudget = 1500, init = null } = {}) {
  const lo = fixedStart ? 1 : 0, ret = fixedStart && roundTrip;
  const lateOf = (seq) => {
    let t = startMin, late = 0;
    const list = [];
    for (let i = 0; i < seq.length; i++) {
      const k = seq[i];
      if (fixedStart && i === 0) continue;
      if (i > 0) t += T[seq[i - 1] * n + k] / 60;
      const r = rdv[k];
      if (r != null) { if (t > r + 5) { late += t - r; list.push({ node: k, min: Math.round(t - r) }); } else if (t < r) t = r; }
      t += service[k] || 0;
    }
    return { late, list };
  };
  const score = (seq) => { const l = lateOf(seq); return { late: Math.round(l.late), cost: seqCost(C, n, seq, { roundTrip: ret }), list: l.list }; };
  const better = (a, b) => a.late < b.late || (a.late === b.late && a.cost < b.cost - 1e-9);
  const m = n - lo;
  const base = [...Array(n).keys()];
  // points de départ : ordre déjà calculé sans rendez-vous, ordre des rendez-vous
  const starts = [];
  if (init && init.length === n) starts.push(init);
  const byRdv = base.slice(lo).sort((a, b) => (rdv[a] ?? 1e9) - (rdv[b] ?? 1e9));
  starts.push([...base.slice(0, lo), ...byRdv]);
  let best = null;
  for (const s of starts) { const v = score(s); if (!best || better(v, best.v)) best = { seq: s, v }; }
  if (m <= 9) {
    // essai de tous les ordres (permutations de Heap)
    const a = base.slice(lo), c = new Array(m).fill(0);
    const test = () => { const seq = [...base.slice(0, lo), ...a]; const v = score(seq); if (better(v, best.v)) best = { seq, v }; };
    test();
    for (let i = 0; i < m;) {
      if (c[i] < i) { if (i % 2 === 0) [a[0], a[i]] = [a[i], a[0]]; else [a[c[i]], a[i]] = [a[i], a[c[i]]]; test(); c[i]++; i = 0; } else { c[i] = 0; i++; }
    }
  } else {
    const t0 = Date.now();
    for (let pass = 0, improved = true; improved && pass < 60 && Date.now() - t0 < timeBudget; pass++) {
      improved = false;
      // déplacement d'un arrêt, puis échange de deux arrêts
      for (let i = lo; i < n && Date.now() - t0 < timeBudget; i++) {
        for (let j = lo; j < n; j++) {
          if (i === j) continue;
          const seq = best.seq.slice(); const [x] = seq.splice(i, 1); seq.splice(j, 0, x);
          const v = score(seq); if (better(v, best.v)) { best = { seq, v }; improved = true; }
        }
      }
      for (let i = lo; i < n - 1 && Date.now() - t0 < timeBudget; i++) {
        for (let j = i + 1; j < n; j++) {
          const seq = best.seq.slice(); [seq[i], seq[j]] = [seq[j], seq[i]];
          const v = score(seq); if (better(v, best.v)) { best = { seq, v }; improved = true; }
        }
      }
    }
  }
  return { seq: best.seq, late: best.v.list };
}
export const fmtMinutes = (min) => (min == null ? '' : `${Math.floor(min / 60) % 24} h ${String(Math.round(min % 60)).padStart(2, '0')}`);
export function fmtDuration(sec) {
  const min = Math.round(sec / 60);
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`;
}

// découpe un ordre de passage en journées de `perDay` arrêts au plus
export function splitDays(order, perDay) {
  const n = Math.max(1, Math.floor(perDay) || 1);
  const out = [];
  for (let i = 0; i < order.length; i += n) out.push(order.slice(i, i + n));
  return out;
}

// lien Waze : ouvre l'application (ou le site waze.com) et lance le guidage vers le point
export const wazeUrl = (p) => `https://waze.com/ul?ll=${(+p.lat).toFixed(6)},${(+p.lon).toFixed(6)}&navigate=yes`;
// lien Google Maps : itinéraire en voiture depuis la position actuelle (format officiel « Maps URLs », sans clé ni compte)
export const gmapsUrl = (p) => `https://www.google.com/maps/dir/?api=1&destination=${(+p.lat).toFixed(6)}%2C${(+p.lon).toFixed(6)}&travelmode=driving&dir_action=navigate`;
// arrêts restants de la même journée que « next » (même date, ou même journée du découpage si pas de date), dans l'ordre de la tournée
export const restOfDay = (stops, next) => stops.filter((s) => s && !s.done && hasPos(s) && (next.date ? s.date === next.date : !s.date && (s.day || 0) === (next.day || 0)));
// trajet Google Maps à plusieurs étapes, dans l'ordre donné, depuis la position actuelle ; back : point de retour éventuel.
// Google accepte 9 étapes avant l'arrivée : au-delà, on envoie les 10 premiers arrêts (left : ceux qui restent).
// Sans départ immédiat du guidage : Google Maps montre d'abord la liste des étapes, à valider avec « Démarrer ».
const GMAPS_WAYPOINTS = 9;
export function gmapsRoute(stops, back = null) {
  const home = !!hasPos(back) && stops.length <= GMAPS_WAYPOINTS;
  const list = stops.slice(0, GMAPS_WAYPOINTS + 1);
  const info = { count: list.length, left: stops.length - list.length, home };
  if (!list.length) return { url: null, ...info };
  const pts = (home ? [...list, back] : list).map((p) => `${(+p.lat).toFixed(6)}%2C${(+p.lon).toFixed(6)}`);
  if (pts.length === 1) return { url: gmapsUrl(list[0]), ...info };
  return { url: `https://www.google.com/maps/dir/?api=1&destination=${pts.pop()}&waypoints=${pts.join('%7C')}&travelmode=driving`, ...info };
}

// ---------- appeler, prévenir par SMS ----------
// numéros français écrits dans un texte (contact, à défaut remarque) : [{ label, tel, mobile }]
export function phonesOf(...texts) {
  for (const t of texts) {
    const out = new Map();
    for (const m of String(t ?? '').matchAll(/(^|[^\d+])(?:(?:\+|00)33[\s.]?(?:\(0\)[\s.]?)?|0)([1-9])((?:[\s.-]?\d{2}){4})(?!\d)/g)) {
      const d = m[2] + m[3].replace(/\D/g, '');
      out.set(d, { label: ('0' + d).replace(/(\d{2})(?=\d)/g, '$1 '), tel: '+33' + d, mobile: /^[67]/.test(d) });
    }
    if (out.size) return [...out.values()];
  }
  return [];
}
// « ?& » : le texte est repris aussi bien par Android que par l'iPhone
export const smsUrl = (tel, body) => `sms:${tel}?&body=${encodeURIComponent(body)}`;
// texte proposé au contact ; e : horaires estimés de l'arrêt (schedule), now : { date: AAAA-MM-JJ, min: minutes depuis minuit }
export function arrivalSms(s, e, now) {
  const what = `pour l'intervention${s.site ? ` « ${s.site} »` : ''}${s.gi ? ` (${s.gi})` : ''}. Merci.`;
  const rdv = hhmm(s.time), at = e?.start ?? rdv;
  const hour = at == null ? '' : rdv != null && at <= rdv + 5 ? ` à ${fmtMinutes(rdv)}` : ` vers ${fmtMinutes(Math.round(at / 5) * 5)}`;
  if (s.date && s.date > now.date) {
    const day = new Date(s.date + 'T12:00:00Z').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
    return `Bonjour, technicien Dresser. Je passerai ${day}${hour} ${what}`;
  }
  if (hour && s.date === now.date && at > now.min) return `Bonjour, technicien Dresser. J'arrive${hour} ${what}`;
  return `Bonjour, technicien Dresser. Je suis en route ${what}`;
}

// ---------- reporter une intervention non faite ----------
export const POSTPONE_WHY = ['Client absent', 'Accès impossible', 'Manque de temps', 'Matériel ou pièce manquant', 'À la demande du client'];
// échéance connue de l'arrêt : posée par la planification, sinon lue dans la remarque (« Échéance : 15/03/2027 » ou « 03/2027 »)
export function dueOf(s) {
  if (s.due) return s.due;
  const m = /[ée]ch[ée]ance\s*:\s*(?:(\d{2})\/)?(\d{2})\/(\d{4})/i.exec(s.note || '');
  if (!m || +m[2] < 1 || +m[2] > 12) return null;
  return `${m[3]}-${m[2]}-${m[1] || String(new Date(Date.UTC(+m[3], +m[2], 0)).getUTCDate()).padStart(2, '0')}`;
}
// range l'arrêt avec ceux de sa date : après le dernier du même jour, sinon avant la première date suivante, sinon à la fin
function placeByDate(stops, s) {
  stops.splice(stops.indexOf(s), 1);
  let k = -1;
  if (s.date) {
    k = stops.findLastIndex ? stops.findLastIndex((x) => x.date === s.date) + 1 : stops.map((x) => x.date).lastIndexOf(s.date) + 1;
    if (!k) k = stops.findIndex((x) => x.date && x.date > s.date);
  }
  stops.splice(k < 0 ? stops.length : k, 0, s);
}
// change la date des arrêts non faits `ids` et garde la trace du report ; date null : à reprogrammer plus tard
export function postpone(stops, ids, { date = null, time = '', why = '', at = '' } = {}) {
  const moved = stops.filter((s) => ids.includes(s.id) && !s.done);
  for (const s of moved) {
    s.moves = [...(s.moves || []), { from: s.date || null, time: s.time || '', to: date, why, at }].slice(-10);
    s.date = date; s.time = time; s.day = null;
    if (date) delete s.dateText;
    placeByDate(stops, s);
  }
  return moved;
}
export function unpostpone(stops, s) {
  const m = s.moves?.[s.moves.length - 1];
  if (!m) return false;
  s.moves = s.moves.slice(0, -1);
  if (!s.moves.length) delete s.moves;
  s.date = m.from; s.time = m.time || ''; s.day = null;
  placeByDate(stops, s);
  return true;
}
// « Reportée du 24/12/2026 : client absent » (dernier report)
export function moveText(s, fmt) {
  const m = s.moves?.[s.moves.length - 1];
  if (!m) return '';
  const n = s.moves.length;
  return `Reportée${m.from ? ` du ${fmt(m.from)}` : ''}${m.why ? ` : ${m.why.charAt(0).toLowerCase()}${m.why.slice(1)}` : ''}${n > 1 ? ` (${n}e report)` : ''}`;
}

// contrôle et nettoyage d'une tournée envoyée par l'interface
const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
const isoDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
export function sanitizeTour(data) {
  const d = data && typeof data === 'object' ? data : {};
  const str = (v, n) => String(v ?? '').slice(0, n);
  const pos = (o) => (o && validLatLon(+o.lat, +o.lon) ? { lat: +o.lat, lon: +o.lon } : { lat: null, lon: null });
  const stops = (Array.isArray(d.stops) ? d.stops : []).slice(0, MAX_STOPS).map((s, i) => ({
    id: /^[\w-]{1,20}$/.test(s?.id) ? s.id : 's' + (i + 1),
    site: str(s?.site, 160), address: str(s?.address, 200), postcode: str(s?.postcode, 10), city: str(s?.city, 100),
    date: /^\d{4}-\d{2}-\d{2}$/.test(s?.date) ? s.date : null, ...(s?.dateText ? { dateText: str(s.dateText, 40) } : {}),
    time: /^([01]\d|2[0-3]):[0-5]\d$/.test(s?.time) ? s.time : '',
    duration: Number.isInteger(s?.duration) && s.duration >= 0 && s.duration <= 600 ? s.duration : null,
    gi: str(s?.gi, 40), serial: str(s?.serial, 40), type: str(s?.type, 60), client: str(s?.client, 100), contact: str(s?.contact, 120), note: str(s?.note, 300),
    ...(isoDay(s?.due) ? { due: s.due } : {}),
    ...(Array.isArray(s?.moves) && s.moves.length ? { moves: s.moves.slice(-10).map((m) => ({ from: isoDay(m?.from) ? m.from : null, time: HM.test(m?.time) ? m.time : '', to: isoDay(m?.to) ? m.to : null, why: str(m?.why, 120), at: isoDay(m?.at) ? m.at : '' })) } : {}),
    ...pos(s), geo: ['pending', 'file', 'ok', 'approx', 'manual', 'none'].includes(s?.geo) ? s.geo : 'pending', geoLabel: str(s?.geoLabel, 200),
    done: !!s?.done, ...(s?.done && isoDay(s?.doneAt) ? { doneAt: s.doneAt } : {}), day: Number.isInteger(s?.day) && s.day > 0 && s.day < 1000 ? s.day : null,
    ...(s?.report && Number.isInteger(s.report.id) && s.report.id > 0 ? { report: { id: s.report.id, status: ['brouillon', 'valide', 'annule'].includes(s.report.status) ? s.report.status : 'brouillon', doc: str(s.report.doc, 60) } } : {}),
  }));
  const start = d.start && validLatLon(+d.start.lat, +d.start.lon) ? { label: str(d.start.label, 200), lat: +d.start.lat, lon: +d.start.lon } : null;
  const pl = d.plan || {};
  const plan = {
    objective: ['time', 'distance', 'balanced'].includes(pl.objective) ? pl.objective : 'balanced',
    startTime: /^([01]\d|2[0-3]):[0-5]\d$/.test(pl.startTime) ? pl.startTime : '08:00',
    onsite: Number.isInteger(pl.onsite) && pl.onsite >= 0 && pl.onsite <= 600 ? pl.onsite : 45,
    onsiteByType: Object.fromEntries(Object.entries(pl.onsiteByType && typeof pl.onsiteByType === 'object' ? pl.onsiteByType : {})
      .map(([k, v]) => [typeKey(k), v]).filter(([k, v]) => k && Number.isInteger(v) && v >= 0 && v <= 600).slice(0, 40)),
  };
  // bilan de journée : kilomètres relevés au compteur et observations, par date
  const days = Object.fromEntries(Object.entries(d.days && typeof d.days === 'object' ? d.days : {}).filter(([k, v]) => isoDay(k) && v && typeof v === 'object').slice(-400)
    .map(([k, v]) => [k, { ...(Number.isInteger(v.km) && v.km >= 0 && v.km <= 5000 ? { km: v.km } : {}), ...(v.note ? { note: str(v.note, 600) } : {}) }]).filter(([, v]) => Object.keys(v).length));
  return { stops, start, roundTrip: !!d.roundTrip, plan, ...(Object.keys(days).length ? { days } : {}), source: { file: str(d.source?.file, 160), sheet: str(d.source?.sheet, 80) } };
}
