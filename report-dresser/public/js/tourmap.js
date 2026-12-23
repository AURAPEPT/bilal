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
