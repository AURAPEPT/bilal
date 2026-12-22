// Carte des tournées : Leaflet (servi avec le site, sous vendor/leaflet) et fonds de carte
// de l'IGN (Géoplateforme, service public, sans clé). Géocodage des adresses : service
// de géocodage de la Géoplateforme (successeur de l'API Adresse).
import { geocodeQuery } from '../shared/tour.js';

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
    Plan: L.tileLayer(wmts('GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2', 'image/png'), { maxZoom: 19, maxNativeZoom: 19, attribution: '© IGN – Plan IGN' }),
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
