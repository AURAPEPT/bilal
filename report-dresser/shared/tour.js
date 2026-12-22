// Tournées : lecture d'un tableau d'interventions (Excel ou CSV), repérage des colonnes,
// ordre de passage proposé et lien Waze. Fonctions pures, utilisées par le serveur,
// l'interface et les tests.

export const TOUR_FIELDS = [
  { key: 'site', label: 'Poste / site', re: /\b(poste|site|lieu|installation|point de comptage|pdc|pce|emplacement|nom du poste|libelle)s?\b/ },
  { key: 'address', label: 'Adresse', re: /\b(adresse|adr|rue|voie)s?\b/, not: /\b(mail|e-mail|email|courriel|ip)\b/ },
  { key: 'postcode', label: 'Code postal', re: /\b(code postal|cp|c p|postal)s?\b/ },
  { key: 'city', label: 'Commune', re: /\b(commune|ville|localite|city)s?\b/ },
  { key: 'date', label: 'Date', re: /\b(date|jour|echeance|prevue?|planifiee?|rdv|passage)s?\b/ },
  { key: 'time', label: 'Heure', re: /\b(heure|horaire|creneau)s?\b/ },
  { key: 'serial', label: 'N° de série', re: /\b(serie|n serie|serial|sn|ns)s?\b/ },
  { key: 'type', label: 'Type d’intervention', re: /\b(type|nature|operation|intervention|prestation|motif)s?\b/ },
  { key: 'client', label: 'Client', re: /\b(client|demandeur|detenteur|donneur d ordre|exploitant)s?\b/ },
  { key: 'contact', label: 'Contact / téléphone', re: /\b(contact|tel|telephone|portable|gsm)s?\b/ },
  { key: 'note', label: 'Remarque', re: /\b(remarque|commentaire|observation|note|info|infos)s?\b/ },
  { key: 'lat', label: 'Latitude', re: /\b(lat|latitude)s?\b/ },
  { key: 'lon', label: 'Longitude', re: /\b(lon|lng|long|longitude)s?\b/ },
  { key: 'gps', label: 'Coordonnées GPS', re: /\b(gps|coordonnees|coord|coords|position)s?\b/ },
];
export const MAX_STOPS = 2000;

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
    if (f.not && f.not.test(n)) continue;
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
    (rows[r] || []).forEach((v, c) => {
      if (typeof cell(v) !== 'string') return;
      const k = fieldOfHeader(v);
      if (k && map[k] === undefined) map[k] = c;
    });
    const score = Object.keys(map).length;
    if (score > best.score) best = { headerRow: r, map, score };
  }
  if (best.score < 2) return { headerRow: -1, map: {} };
  return { headerRow: best.headerRow, map: best.map };
}

// date Excel (numéro de série) ou texte jj/mm/aaaa, aaaa-mm-jj… -> AAAA-MM-JJ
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
const serialText = (v) => { const x = cell(v); return typeof x === 'number' ? (Number.isInteger(x) ? String(x) : String(x)) : text(x); };
function postcodeText(v) {
  const x = cell(v);
  if (typeof x === 'number' && Number.isInteger(x) && x >= 1000 && x < 100000) return String(x).padStart(5, '0');
  return text(x).slice(0, 10);
}

// lignes du tableau -> arrêts de la tournée
export function rowsToStops(rows, headerRow, map) {
  const stops = [];
  const at = (row, k) => (map[k] === undefined || map[k] === null || map[k] === '' ? '' : row[+map[k]]);
  for (let r = headerRow + 1; r < rows.length && stops.length < MAX_STOPS; r++) {
    const row = rows[r] || [];
    if (!row.some((v) => text(v) !== '')) continue;
    const s = {
      id: 's' + (stops.length + 1),
      site: text(at(row, 'site')).slice(0, 160),
      address: text(at(row, 'address')).slice(0, 200),
      postcode: postcodeText(at(row, 'postcode')),
      city: text(at(row, 'city')).slice(0, 100),
      date: parseDate(at(row, 'date')),
      time: excelTime(at(row, 'time')),
      serial: serialText(at(row, 'serial')).slice(0, 40),
      type: text(at(row, 'type')).slice(0, 60),
      client: text(at(row, 'client')).slice(0, 100),
      contact: text(at(row, 'contact')).slice(0, 120),
      note: text(at(row, 'note')).slice(0, 300),
      lat: null, lon: null, geo: 'pending', geoLabel: '', done: false,
    };
    if (!s.date && text(at(row, 'date'))) s.dateText = text(at(row, 'date')).slice(0, 40);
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

// Ordre de passage court : plus proche voisin, puis améliorations « 2-opt » et déplacement
// d'un arrêt. Distances à vol d'oiseau. Renvoie les indices de `points` dans l'ordre proposé ;
// les points sans position restent à la fin, dans leur ordre d'origine.
export function optimizeOrder(points, { start = null, roundTrip = false } = {}) {
  const idx = points.map((p, i) => i).filter((i) => hasPos(points[i]));
  const rest = points.map((p, i) => i).filter((i) => !hasPos(points[i]));
  if (idx.length < 2) return [...idx, ...rest];
  const fixed = hasPos(start);
  const nodes = [...(fixed ? [start] : []), ...idx.map((i) => points[i])];
  const n = nodes.length;
  const D = Array.from({ length: n }, (_, a) => Array.from({ length: n }, (_, b) => (a === b ? 0 : haversine(nodes[a], nodes[b]))));
  const ret = fixed && roundTrip;
  const cost = (seq) => { let c = 0; for (let i = 1; i < seq.length; i++) c += D[seq[i - 1]][seq[i]]; return ret ? c + D[seq[seq.length - 1]][seq[0]] : c; };
  const nearest = (first) => {
    const seq = [first], used = new Set(seq);
    while (seq.length < n) {
      const last = seq[seq.length - 1];
      let bj = -1;
      for (let j = 0; j < n; j++) if (!used.has(j) && (bj < 0 || D[last][j] < D[last][bj])) bj = j;
      seq.push(bj); used.add(bj);
    }
    return seq;
  };
  // départ imposé : 0 ; sinon on essaie plusieurs points de départ (petites tournées)
  const firsts = fixed ? [0] : n <= 150 ? [...Array(n).keys()] : [0];
  let best = null;
  for (const f of firsts) { const s = improve(nearest(f)); const c = cost(s); if (!best || c < best.c - 1e-9) best = { s, c }; }
  return [...best.s.filter((k) => !(fixed && k === 0)).map((k) => idx[k - (fixed ? 1 : 0)]), ...rest];

  function improve(seq) {
    const lo = fixed ? 1 : 0;
    const d = (a, b) => (a === undefined || b === undefined ? 0 : D[a][b]);
    const after = (s, j) => (j + 1 < s.length ? s[j + 1] : ret ? s[0] : undefined);
    for (let pass = 0, better = true; better && pass < 60; pass++) {
      better = false;
      // 2-opt : inverse le tronçon i..j
      for (let i = lo; i < n - 1; i++) {
        for (let j = i + 1; j < n; j++) {
          const a = seq[i - 1], b = seq[i], c = seq[j], e = after(seq, j);
          if (d(a, c) + d(b, e) < d(a, b) + d(c, e) - 1e-9) {
            seq = [...seq.slice(0, i), ...seq.slice(i, j + 1).reverse(), ...seq.slice(j + 1)];
            better = true;
          }
        }
      }
      // déplace un arrêt à un meilleur endroit
      for (let i = lo; i < n; i++) {
        const without = [...seq.slice(0, i), ...seq.slice(i + 1)];
        const base = cost(seq);
        for (let k = lo; k <= without.length; k++) {
          if (k === i) continue;
          const cand = [...without.slice(0, k), seq[i], ...without.slice(k)];
          if (cost(cand) < base - 1e-9) { seq = cand; better = true; break; }
        }
      }
    }
    return seq;
  }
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

// contrôle et nettoyage d'une tournée envoyée par l'interface
export function sanitizeTour(data) {
  const d = data && typeof data === 'object' ? data : {};
  const str = (v, n) => String(v ?? '').slice(0, n);
  const pos = (o) => (o && validLatLon(+o.lat, +o.lon) ? { lat: +o.lat, lon: +o.lon } : { lat: null, lon: null });
  const stops = (Array.isArray(d.stops) ? d.stops : []).slice(0, MAX_STOPS).map((s, i) => ({
    id: /^[\w-]{1,20}$/.test(s?.id) ? s.id : 's' + (i + 1),
    site: str(s?.site, 160), address: str(s?.address, 200), postcode: str(s?.postcode, 10), city: str(s?.city, 100),
    date: /^\d{4}-\d{2}-\d{2}$/.test(s?.date) ? s.date : null, ...(s?.dateText ? { dateText: str(s.dateText, 40) } : {}),
    time: /^\d{2}:\d{2}$/.test(s?.time) ? s.time : '',
    serial: str(s?.serial, 40), type: str(s?.type, 60), client: str(s?.client, 100), contact: str(s?.contact, 120), note: str(s?.note, 300),
    ...pos(s), geo: ['pending', 'file', 'ok', 'approx', 'manual', 'none'].includes(s?.geo) ? s.geo : 'pending', geoLabel: str(s?.geoLabel, 200),
    done: !!s?.done, day: Number.isInteger(s?.day) && s.day > 0 && s.day < 1000 ? s.day : null,
  }));
  const start = d.start && validLatLon(+d.start.lat, +d.start.lon) ? { label: str(d.start.label, 200), lat: +d.start.lat, lon: +d.start.lon } : null;
  return { stops, start, roundTrip: !!d.roundTrip, source: { file: str(d.source?.file, 160), sheet: str(d.source?.sheet, 80) } };
}
