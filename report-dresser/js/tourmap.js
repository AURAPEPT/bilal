// Carte des tournées : Leaflet (servi avec le site, sous vendor/leaflet) et fonds de carte
// de l'IGN (Géoplateforme, service public, sans clé). Géocodage des adresses : service
// de géocodage de la Géoplateforme (successeur de l'API Adresse). Temps et distances par la
// route : service d'itinéraire de la Géoplateforme (OSRM sur la BD TOPO, voiture, trajet le
// plus rapide ; vitesses moyennes, sans trafic en temps réel).
import { geocodeQuery, planTrails, decodePolyline, splitGeometry, hasPos } from '../shared/tour.js';

const VENDOR = new URL('../vendor/leaflet/', import.meta.url).href;
const GEOPF = 'https://data.geopf.fr';
let lp = null;
export function loadLeaflet() {
  return (lp ||= (async () => {
    if (!document.querySelector('link[data-leaflet]')) {
      const l = document.createElement('link');
      l.rel = 'stylesheet'; l.href = VENDOR + 'leaflet.css'; l.dataset.leaflet = '1';
      document.head.append(l);
    }
    return import(VENDOR + 'leaflet-src.esm.js');
  })().catch((e) => { lp = null; throw e; }));
}

const wmts = (layer, fmt) => `${GEOPF}/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${layer}&STYLE=normal&TILEMATRIXSET=PM&FORMAT=${fmt}&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}`;
export function baseLayers(L) {
  return {
    Plan: L.tileLayer(wmts('GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2', 'image/png'), { maxZoom: 19, maxNativeZoom: 19, className: 'tm-plan', attribution: '© IGN – Plan IGN' }),
    'Photo aérienne': L.tileLayer(wmts('ORTHOIMAGERY.ORTHOPHOTOS', 'image/jpeg'), { maxZoom: 19, maxNativeZoom: 19, attribution: '© IGN – Photographies aériennes' }),
  };
}

// ---------- géocodage ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export class OfflineError extends Error {}
async function search(params) {
  const url = `${GEOPF}/geocodage/search?` + new URLSearchParams({ limit: '1', ...params });
  for (let i = 0; i < 4; i++) {
    let res;
    try { res = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer' }); }
    catch { throw new OfflineError('Service de géocodage injoignable (pas de réseau ?).'); }
    if (res.status === 429 || res.status >= 500) { await sleep(800 * (i + 1)); continue; }
    if (!res.ok) return null; // requête refusée (texte trop court…)
    const j = await res.json();
    return j.features?.[0] || null;
  }
  throw new OfflineError('Service de géocodage saturé : réessayez dans un moment.');
}

// position d'un arrêt d'après son adresse : { lat, lon, geo: ok|approx|none, geoLabel }
// Un résultat situé hors du département du code postal indiqué est écarté (adresse inconnue
// ailleurs en France : mieux vaut « introuvable » qu'un point à 500 km).
export async function geocodeStop(s) {
  const none = { lat: null, lon: null, geo: 'none', geoLabel: '' };
  const q = geocodeQuery(s).slice(0, 200);
  if (q.replace(/\W/g, '').length < 3) return none;
  const pc = /^\d{5}$/.test(s.postcode) ? s.postcode : null;
  const dep = (code) => (code ? (code.startsWith('97') ? code.slice(0, 3) : code.slice(0, 2)) : null);
  const sameDep = (f) => !pc || !f?.properties?.postcode || dep(f.properties.postcode) === dep(pc);
  let f = await search(pc ? { q, postcode: pc } : { q });
  if (!f && pc) { f = await search({ q }); if (!sameDep(f)) f = null; }
  let approx = false;
  if (!f && (s.city || pc)) {
    f = await search({ q: [pc, s.city].filter(Boolean).join(' '), type: 'municipality' });
    if (!sameDep(f)) f = null;
    approx = !!f && !!s.address;
  }
  if (!f) return none;
  const p = f.properties || {};
  const [lon, lat] = f.geometry.coordinates;
  if (p.type === 'municipality' && s.address) approx = true;
  if ((p.score ?? 0) < 0.6) approx = true;
  return { lat, lon, geo: approx ? 'approx' : 'ok', geoLabel: String(p.label || '').slice(0, 200) };
}

// géocode une liste d'arrêts (4 requêtes à la fois, sous la limite du service)
export async function geocodeAll(stops, onStep, isCancelled = () => false) {
  const queue = [...stops];
  let n = 0;
  const worker = async () => {
    while (queue.length && !isCancelled()) {
      const s = queue.shift();
      Object.assign(s, await geocodeStop(s));
      onStep(++n, stops.length, s);
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, stops.length) }, worker));
}

// adresse libre (point de départ) -> position
export async function geocodeText(q) {
  const f = await search({ q: String(q).slice(0, 200) });
  if (!f) return null;
  const [lon, lat] = f.geometry.coordinates;
  return { lat, lon, label: f.properties?.label || q };
}

// ---------- itinéraires routiers ----------
// Limite du service : 10 requêtes/s par adresse IP (cartes.gouv.fr, « Limites d'usage » ;
// 5/s selon data.gouv.fr) : on reste à 4 requêtes/s au plus.
export class RouteError extends Error {}
const legs = new Map(); // "lat,lon>lat,lon" -> { d: mètres, t: secondes }
const geoms = new Map(); // même clé -> [[lat, lon], …] (mémoire seulement)
const tried = new Set(); // trajets déjà demandés avec leur tracé (pas de nouvel essai en boucle)
const LS = 'rd-route-legs-v1', MAX_LEGS = 6000, MAX_GEOMS = 800;
try { for (const [k, v] of JSON.parse(sessionStorage.getItem(LS) || '[]')) legs.set(k, { d: v[0], t: v[1] }); } catch { /* cache illisible */ }
let persistT = null;
function persist() {
  clearTimeout(persistT);
  persistT = setTimeout(() => {
    while (legs.size > MAX_LEGS) legs.delete(legs.keys().next().value);
    try { sessionStorage.setItem(LS, JSON.stringify([...legs].map(([k, v]) => [k, [Math.round(v.d), Math.round(v.t)]]))); } catch { /* stockage plein */ }
  }, 500);
}
const r5 = (x) => (+x).toFixed(5);
const legKey = (a, b) => `${r5(a.lat)},${r5(a.lon)}>${r5(b.lat)},${r5(b.lon)}`;
const same = (a, b) => r5(a.lat) === r5(b.lat) && r5(a.lon) === r5(b.lon);
// trajet a -> b déjà connu : { d, t } ou null
export const roadLeg = (a, b) => (hasPos(a) && hasPos(b) ? (same(a, b) ? { d: 0, t: 0 } : legs.get(legKey(a, b)) || null) : null);
export const roadGeom = (a, b) => (hasPos(a) && hasPos(b) ? geoms.get(legKey(a, b)) || null : null);

let nextSlot = 0;
async function slot() {
  const now = Date.now(), at = Math.max(now, nextSlot);
  nextSlot = at + 250;
  if (at > now) await sleep(at - now);
}
// allège un tracé (garde un sommet tous les ≈ 10 m) pour la mémoire
function thin(g) {
  if (g.length < 3) return g;
  const out = [g[0]];
  for (let i = 1; i < g.length - 1; i++) { const p = out[out.length - 1]; if (Math.abs(g[i][0] - p[0]) + Math.abs(g[i][1] - p[1]) > 0.0001) out.push(g[i]); }
  out.push(g[g.length - 1]);
  return out;
}
// un trajet passant par les points `pts` (2 à 17) : mémorise distance, durée et tracé de chaque tronçon
async function routeThrough(pts) {
  const ll = (p) => `${(+p.lon).toFixed(6)},${(+p.lat).toFixed(6)}`;
  const q = new URLSearchParams({ resource: 'bdtopo-osrm', profile: 'car', optimization: 'fastest', getSteps: 'false', getBbox: 'false',
    geometryFormat: 'polyline', start: ll(pts[0]), end: ll(pts[pts.length - 1]) });
  if (pts.length > 2) q.set('intermediates', pts.slice(1, -1).map(ll).join('|'));
  for (let i = 0; i < 5; i++) {
    await slot();
    let res;
    try { res = await fetch(`${GEOPF}/navigation/itineraire?${q}`, { credentials: 'omit', referrerPolicy: 'no-referrer' }); }
    catch { throw new OfflineError("Service d'itinéraire injoignable (pas de réseau ?)."); }
    if (res.status === 429 || res.status >= 500) {
      const wait = Math.min(10, +res.headers.get('retry-after') || 0) * 1000;
      await sleep(Math.max(wait, 1200 * (i + 1)));
      continue;
    }
    if (!res.ok) throw new RouteError(`Itinéraire impossible à calculer (erreur ${res.status}).`);
    const j = await res.json();
    const portions = Array.isArray(j.portions) ? j.portions : [];
    if (portions.length !== pts.length - 1 || !portions.every((p) => Number.isFinite(+p.distance) && Number.isFinite(+p.duration))) throw new RouteError('Réponse du service d’itinéraire inattendue.');
    let parts = [];
    try {
      const g = typeof j.geometry === 'string' ? decodePolyline(j.geometry) : [];
      if (g.length > 1) parts = splitGeometry(g, portions.map((p) => String(p.end).split(',').map(Number).reverse()));
    } catch { parts = []; }
    portions.forEach((p, k) => {
      const key = legKey(pts[k], pts[k + 1]);
      legs.delete(key); legs.set(key, { d: +p.distance, t: +p.duration });
      tried.add(key);
      if (parts[k]?.length > 1) { geoms.delete(key); geoms.set(key, thin(parts[k])); }
    });
    while (geoms.size > MAX_GEOMS) { const k = geoms.keys().next().value; geoms.delete(k); tried.delete(k); }
    persist();
    return;
  }
  throw new OfflineError("Service d'itinéraire saturé : réessayez dans un moment.");
}
// demande les trajets manquants (paires [a, b] de points), 2 requêtes à la fois
async function fetchLegs(pairs, { geometry = false, onStep, isCancelled = () => false } = {}) {
  const uniq = new Map();
  for (const [a, b] of pairs) {
    if (!hasPos(a) || !hasPos(b) || same(a, b)) continue;
    const k = legKey(a, b);
    if ((legs.has(k) && (!geometry || geoms.has(k) || tried.has(k))) || uniq.has(k)) continue;
    uniq.set(k, [a, b]);
  }
  if (!uniq.size) return 0;
  // points distincts -> indices, puis chaînes de trajets (16 tronçons par requête au plus)
  const pts = [], idx = new Map();
  const id = (p) => { const k = `${r5(p.lat)},${r5(p.lon)}`; if (!idx.has(k)) { idx.set(k, pts.length); pts.push(p); } return idx.get(k); };
  const trails = planTrails([...uniq.values()].map(([a, b]) => [id(a), id(b)]));
  let done = 0;
  const queue = [...trails];
  const worker = async () => {
    while (queue.length && !isCancelled()) {
      await routeThrough(queue.shift().map((k) => pts[k]));
      onStep?.(++done, trails.length);
    }
  };
  await Promise.all([worker(), worker()]);
  return trails.length;
}

// matrices des durées (s) et distances (m) par la route entre `points` (tableaux plats n×n)
export async function roadMatrix(points, opts = {}) {
  const n = points.length, pairs = [];
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) if (a !== b) pairs.push([points[a], points[b]]);
  await fetchLegs(pairs, opts);
  if (opts.isCancelled?.()) return null;
  const T = new Float64Array(n * n), D = new Float64Array(n * n);
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
    if (a === b) continue;
    const l = roadLeg(points[a], points[b]);
    if (!l) throw new RouteError('Trajet manquant dans la réponse du service.');
    T[a * n + b] = l.t; D[a * n + b] = l.d;
  }
  return { T, D };
}

// trajets (avec tracé) d'un parcours dans l'ordre : pour l'affichage
export const fetchPath = (seq, opts = {}) => fetchLegs(seq.slice(1).map((p, i) => [seq[i], p]), { ...opts, geometry: true });

// ---------- carte fixe pour l'impression ----------
// Image du parcours sur le Plan IGN : tuiles assemblées sur un canevas (le service les autorise en
// CORS), tracé, flèches de sens et numéros dessinés par-dessus. Renvoie une data URL, ou null.
const TILE = 256;
const worldPx = (lat, lon, z) => {
  const n = TILE * 2 ** z, s = Math.sin((lat * Math.PI) / 180);
  return [((lon + 180) / 360) * n, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n];
};
function loadTile(url, ms) {
  return new Promise((resolve) => {
    const img = new Image();
    const t = setTimeout(() => { img.onload = img.onerror = null; resolve(null); }, ms);
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => { clearTimeout(t); resolve(img); };
    img.onerror = () => { clearTimeout(t); resolve(null); };
    img.src = url;
  });
}
// lines : [{ pts: [[lat, lon]…], back, straight }] ; stops : [{ lat, lon, label }] ; start : { lat, lon }
export async function staticMap({ width = 720, height = 380, scale = 2, start = null, stops = [], lines = [], pad = 30, maxZoom = 15 } = {}) {
  const all = [...(start ? [[start.lat, start.lon]] : []), ...stops.map((s) => [s.lat, s.lon]), ...lines.flatMap((l) => l.pts)];
  if (!all.length) return null;
  const box = (z) => {
    const p = all.map(([la, lo]) => worldPx(la, lo, z));
    const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]);
    return { x1: Math.min(...xs), x2: Math.max(...xs), y1: Math.min(...ys), y2: Math.max(...ys) };
  };
  let z = maxZoom, b = box(z);
  while (z > 3 && (b.x2 - b.x1 > width - 2 * pad || b.y2 - b.y1 > height - 2 * pad)) b = box(--z);
  const x0 = (b.x1 + b.x2) / 2 - width / 2, y0 = (b.y1 + b.y2) / 2 - height / 2;
  const canvas = document.createElement('canvas');
  canvas.width = width * scale; canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  ctx.fillStyle = '#eef1f5'; ctx.fillRect(0, 0, width, height);
  // fond de plan (atténué comme à l'écran)
  const n = 2 ** z, jobs = [];
  for (let tx = Math.floor(x0 / TILE); tx <= Math.floor((x0 + width) / TILE); tx++) {
    for (let ty = Math.floor(y0 / TILE); ty <= Math.floor((y0 + height) / TILE); ty++) {
      if (ty < 0 || ty >= n) continue;
      const url = wmts('GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2', 'image/png').replace('{z}', z).replace('{y}', ty).replace('{x}', ((tx % n) + n) % n);
      jobs.push(loadTile(url, 15000).then((img) => img && { img, x: tx * TILE - x0, y: ty * TILE - y0 }));
    }
  }
  const tiles = (await Promise.all(jobs)).filter(Boolean);
  ctx.filter = 'grayscale(0.7) contrast(0.92) brightness(1.05)';
  for (const t of tiles) ctx.drawImage(t.img, t.x, t.y, TILE, TILE);
  ctx.filter = 'none';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.15)'; ctx.fillRect(0, 0, width, height);
  const xy = ([la, lo]) => { const q = worldPx(la, lo, z); return [q[0] - x0, q[1] - y0]; };
  const path = (pts) => { ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p))); };
  const BLUE = '#2d60a2';
  const lp = lines.map((l) => ({ ...l, px: l.pts.map(xy) }));
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  for (const l of lp) { if (l.straight) continue; path(l.px); ctx.setLineDash([]); ctx.strokeStyle = '#fff'; ctx.lineWidth = 8; ctx.stroke(); }
  for (const l of lp) {
    path(l.px);
    ctx.strokeStyle = BLUE;
    if (l.straight) { ctx.setLineDash([2, 7]); ctx.lineWidth = 3; ctx.globalAlpha = 0.8; }
    else if (l.back) { ctx.setLineDash([8, 7]); ctx.lineWidth = 3.5; ctx.globalAlpha = 0.8; ctx.lineCap = 'butt'; }
    else { ctx.setLineDash([]); ctx.lineWidth = 4.5; ctx.globalAlpha = 1; }
    ctx.stroke(); ctx.globalAlpha = 1; ctx.lineCap = 'round';
  }
  ctx.setLineDash([]);
  // flèche de sens au milieu de chaque trajet assez long
  for (const l of lp) {
    const p = l.px, len = [0];
    for (let i = 1; i < p.length; i++) len.push(len[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
    const total = len[len.length - 1];
    if (!(total > 60)) continue;
    const at = (f) => {
      const d = total * f;
      let i = 1;
      while (i < p.length - 1 && len[i] < d) i++;
      const r = (d - len[i - 1]) / (len[i] - len[i - 1] || 1);
      return [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * r, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * r];
    };
    const [mx, my] = at(0.5), a = at(0.45), c = at(0.55), ang = Math.atan2(c[1] - a[1], c[0] - a[0]);
    const col = l.back ? '#7d93b3' : BLUE;
    ctx.beginPath(); ctx.arc(mx, my, 7.5, 0, 2 * Math.PI); ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = col; ctx.stroke();
    ctx.save(); ctx.translate(mx, my); ctx.rotate(ang);
    ctx.beginPath(); ctx.moveTo(-3.2, -3.6); ctx.lineTo(4.2, 0); ctx.lineTo(-3.2, 3.6); ctx.lineTo(-1.6, 0); ctx.closePath(); ctx.fillStyle = col; ctx.fill();
    ctx.restore();
  }
  // départ, puis arrêts numérotés
  const font = getComputedStyle(document.body).fontFamily || 'sans-serif';
  const dot = ([x, y], fill, r = 11) => { ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI); ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = '#fff'; ctx.stroke(); };
  if (start) {
    const [x, y] = xy([start.lat, start.lon]);
    dot([x, y], '#0f2a4a', 12);
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.moveTo(x - 6, y - 0.5); ctx.lineTo(x, y - 6); ctx.lineTo(x + 6, y - 0.5); ctx.closePath(); ctx.fill();
    ctx.fillRect(x - 4.2, y - 1, 8.4, 6.5);
    ctx.fillStyle = '#0f2a4a'; ctx.fillRect(x - 1.3, y + 1.8, 2.6, 3.7);
  }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const s of stops) {
    const p = xy([s.lat, s.lon]);
    dot(p, s.done ? '#1d7a4a' : BLUE);
    ctx.fillStyle = '#fff'; ctx.font = `700 ${String(s.label).length > 2 ? 9.5 : 11.5}px ${font}`;
    ctx.fillText(String(s.label), p[0], p[1] + 0.5);
  }
  // attribution
  ctx.font = `10px ${font}`; ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
  const att = '© IGN – Plan IGN';
  const w = ctx.measureText(att).width;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)'; ctx.fillRect(width - w - 10, height - 16, w + 10, 16);
  ctx.fillStyle = '#334155'; ctx.fillText(att, width - 5, height - 4.5);
  try { return { url: canvas.toDataURL('image/jpeg', 0.9), tiles: tiles.length, wanted: jobs.length }; } catch { return null; }
}
