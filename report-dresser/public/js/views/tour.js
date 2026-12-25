// Tournée : carte des postes, ordre de passage proposé et modifiable, guidage Waze ou Google Maps
import { get, put } from '../api.js';
import { $, esc, icon, toast, fmtDate, modal, debounce, download, gmapsLabel, gmapsHint } from '../util.js';
import { navigate, setLeaveGuard, state } from '../main.js';
import { optimizeOrder, routeLength, wazeUrl, gmapsUrl, gmapsRoute, restOfDay, hasPos, haversine, solveOrder, solveBalanced, splitTour, seqCost, haversineMatrix, fmtMinutes, fmtDuration, EXACT_MAX, schedule, onsiteOf, typeLabel, typeGroup, typesIn, groupDurations, hhmm, solveTimed, phonesOf, smsUrl, arrivalSms, POSTPONE_WHY, postpone, unpostpone, moveText, dueOf } from '../../shared/tour.js';
import { nextWorkday, isDayOff } from '../../shared/planning.js';
import { dayReport, reportDays } from '../../shared/progress.js';
import { loadLeaflet, baseLayers, geocodeAll, geocodeStop, geocodeText, OfflineError, RouteError, roadLeg, roadGeom, roadMatrix, fetchPath, staticMap } from '../tourmap.js';
import { deleteTour } from './tours.js';

let current = null; // carte affichée (libérée à l'ouverture d'une autre tournée)
const km = (x) => (x < 10 ? x.toFixed(1).replace('.', ',') : Math.round(x).toLocaleString('fr-FR'));
const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const nowAt = () => { const d = new Date(); return { date: today(), min: d.getHours() * 60 + d.getMinutes() }; };
const title = (s) => s.site || s.address || [s.postcode, s.city].filter(Boolean).join(' ') || 'Arrêt sans nom';
const place = (s) => [s.address, [s.postcode, s.city].filter(Boolean).join(' ')].filter(Boolean).join(', ');
const norm = (x) => String(x ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const coarse = () => matchMedia('(pointer: coarse)').matches;
const kmOf = (m) => km(m / 1000);
const ROAD_MAX = 25; // points (départ compris) au plus pour un calcul d'ordre par la route

export default async function tour(main, [id], query) {
  current?.map?.remove(); current = null;
  const t = await get(`/tours/${id}`);
  let name = t.name;
  const data = t.data;
  const S = () => data.stops;
  data.plan ||= { objective: 'balanced', startTime: '08:00', onsite: 45 };
  data.plan.onsiteByType = groupDurations(data.plan.onsiteByType);
  const dur = (s) => onsiteOf(s, data.plan);
  const ui = { filter: 'all', q: '', hideDone: false, selected: null, placing: null, undo: null, geocoding: false, roads: 'idle', roadsRetryAt: 0 };
  const wanted = query?.get?.('jour'); // lien du tableau de bord : la journée de l'intervention
  const setDone = (s, on) => { s.done = on; if (on) s.doneAt = today(); else delete s.doneAt; };
  const isLate = (s) => !s.done && !!s.date && s.date < today(); // date passée, non faite
  if (query?.get?.('retard') && S().some(isLate)) ui.filter = 'late';
  else if (wanted && S().some((s) => s.date === wanted)) ui.filter = 'd:' + wanted;
  else if (S().some((s) => s.date === today())) ui.filter = 'd:' + today();
  else if (S().some((s) => s.day)) ui.filter = 'g:' + Math.min(...S().filter((s) => s.day).map((s) => s.day));
  else if (S().length > 25) {
    // tournée sur plusieurs semaines (programmation annuelle) : prochaine journée prévue
    const next = S().filter((s) => s.date && s.date >= today() && !s.done).map((s) => s.date).sort()[0];
    if (next) ui.filter = 'd:' + next;
  }

  main.innerHTML = `<div class="tour-page">
  <div class="page-head">
    <div><a class="back" href="/tournees">${icon('back')}Tournées</a><h1 id="tname"></h1><div class="sub muted" id="tsub"></div></div>
    <div class="actions">
      <button class="btn primary" id="opt">${icon('route')}<span>Proposer l'ordre</span></button>
      <button class="btn" id="print" title="Imprimer la feuille de route d'une journée">${icon('printer')}<span>Imprimer</span></button>
      <button class="btn" id="more" aria-label="Autres actions">${icon('more')}<span>Plus</span></button>
    </div>
  </div>
  <div id="geo-banner"></div>
  <div class="card filters tour-filters">
    <select id="flt" aria-label="Arrêts affichés"></select>
    <div class="search inline grow">${icon('search')}<input id="q" type="search" placeholder="Poste, commune, n° de série…" aria-label="Rechercher un arrêt"></div>
    <label class="check"><input type="checkbox" id="hide-done"><span>Masquer les arrêts faits</span></label>
  </div>
  <div class="tour-grid">
    <div class="card no-pad tour-mapcard">
      <div id="tmap" class="tour-map" aria-label="Carte de la tournée"></div>
      <div class="tour-hint" id="place-hint" hidden>${icon('map')}<span>Touchez la carte à l'emplacement du poste</span><button class="btn small" id="place-cancel">Annuler</button></div>
    </div>
    <div class="card no-pad tour-listcard">
      <div class="tour-next" id="next"></div>
      <div class="tour-list-head" id="lhead"></div>
      <ol class="tour-stops" id="stops"></ol>
    </div>
  </div></div>`;

  // ---------- enregistrement ----------
  let inflight = null, again = false, unsaved = false;
  setLeaveGuard(() => unsaved);
  function save() {
    unsaved = true;
    if (inflight) { again = true; return; }
    inflight = put(`/tours/${id}`, { name, data })
      .then(() => { if (!again) unsaved = false; })
      .catch((e) => toast(`Tournée non enregistrée : ${e.message}`, 'error', 6000))
      .finally(() => { inflight = null; if (again) { again = false; save(); } });
  }
  const changed = ({ fit = false } = {}) => { save(); draw({ fit }); };

  // ---------- filtres ----------
  const geoIssue = (s) => s.geo === 'approx' || s.geo === 'none';
  const inFilter = (s, f = ui.filter) => {
    if (f === 'all') return true;
    if (f === 'nd') return !s.date;
    if (f === 'chk') return geoIssue(s);
    if (f === 'late') return isLate(s);
    const v = f.slice(2);
    if (f.startsWith('g:')) return s.day === +v;
    if (f.startsWith('m:')) return (s.date || '').startsWith(v);
    if (f.startsWith('d:')) return s.date === v;
    return true;
  };
  const visible = () => {
    const q = norm(ui.q);
    return S().filter((s) => inFilter(s) && (!ui.hideDone || !s.done)
      && (!q || [s.gi, s.site, s.address, s.city, s.postcode, s.serial, s.client, s.type, s.note].some((x) => norm(x).includes(q))));
  };
  const jour = (iso) => new Date(iso + 'T12:00:00Z').toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });
  function filterOptions() {
    const count = (fn) => S().filter(fn).length;
    const months = [...new Set(S().map((s) => s.date?.slice(0, 7)).filter(Boolean))].sort();
    const dates = [...new Set(S().map((s) => s.date).filter(Boolean))].sort();
    const days = [...new Set(S().map((s) => s.day).filter(Boolean))].sort((a, b) => a - b);
    const nd = count((s) => !s.date), chk = count(geoIssue), late = count(isLate);
    const o = (v, l) => `<option value="${v}" ${ui.filter === v ? 'selected' : ''}>${esc(l)}</option>`;
    return o('all', `Tous les arrêts (${S().length})`)
      + (late ? o('late', `Non faites, date passée (${late})`) : '')
      + (chk ? o('chk', `À vérifier sur la carte (${chk})`) : '')
      + (days.length ? `<optgroup label="Journées proposées">${days.map((d) => o('g:' + d, `Journée ${d} (${count((s) => s.day === d)})`)).join('')}</optgroup>` : '')
      + (months.length > 1 ? `<optgroup label="Par mois">${months.map((m) => o('m:' + m, `${fmtDate(m + '-01', { month: true })} (${count((s) => (s.date || '').startsWith(m))})`)).join('')}</optgroup>` : '')
      + (dates.length ? `<optgroup label="Par date">${dates.map((d) => o('d:' + d, `${d === today() ? "Aujourd'hui · " : ''}${jour(d)} (${count((s) => s.date === d)})`)).join('')}</optgroup>` : '')
      + (nd && dates.length ? o('nd', `Sans date (${nd})`) : '');
  }
  $('#flt', main).addEventListener('change', (e) => { ui.filter = e.target.value; ui.undo = null; draw({ fit: true }); });
  $('#q', main).addEventListener('input', debounce((e) => { ui.q = e.target.value.trim(); draw({ fit: true }); }, 200));
  $('#hide-done', main).addEventListener('change', (e) => { ui.hideDone = e.target.checked; draw({ fit: true }); });

  // ---------- carte ----------
  const mapEl = $('#tmap', main);
  let L = null, map = null, layer = null, legend = null;
  const markers = new Map();
  try {
    L = await loadLeaflet();
    map = L.map(mapEl, { zoomSnap: 0.5 }).setView([46.6, 2.4], 6);
    map.attributionControl.setPrefix('<a href="https://leafletjs.com" target="_blank" rel="noopener">Leaflet</a>');
    const base = baseLayers(L);
    base.Plan.addTo(map);
    L.control.layers(base, null, { position: 'topright' }).addTo(map);
    layer = L.layerGroup().addTo(map);
    legend = L.control({ position: 'bottomleft' });
    legend.onAdd = () => {
      const d = L.DomUtil.create('div', 'tp-legend');
      d.innerHTML = '<span><i class="go"></i>Trajet</span><span><i class="back"></i>Retour au départ</span>';
      d.hidden = true;
      return d;
    };
    legend.addTo(map);
    for (const ev of ['pointerdown', 'wheel', 'keydown']) mapEl.addEventListener(ev, () => { ui.fitPending = false; }, { passive: true });
    current = { map };
    map.on('click', (e) => {
      if (!ui.placing) return;
      const s = S().find((x) => x.id === ui.placing);
      stopPlacing();
      if (!s) return;
      Object.assign(s, { lat: +e.latlng.lat.toFixed(6), lon: +e.latlng.lng.toFixed(6), geo: 'manual', geoLabel: 'Placé à la main sur la carte' });
      toast(`« ${title(s)} » placé sur la carte`, 'success');
      changed();
    });
  } catch (e) {
    mapEl.innerHTML = `<div class="empty small">${icon('alert')}<p>Carte indisponible : ${esc(e.message)}</p></div>`;
  }
  const pin = (cls, label) => L.divIcon({ className: 'tp-pin-wrap', html: `<span class="tp-pin ${cls}">${label}</span>`, iconSize: [30, 30], iconAnchor: [15, 15] });
  // flèche de sens, tournée vers la direction du trajet (angle à l'écran, nord en haut)
  const arrow = (deg, back) => L.divIcon({ className: 'tp-arrow-wrap', html: `<span class="tp-arrow${back ? ' back' : ''}" style="transform:rotate(${deg.toFixed(0)}deg)"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5 13 8l-9 5.5 2.2-5.5z"/></svg></span>`, iconSize: [18, 18], iconAnchor: [9, 9] });
  // point au milieu d'un tracé ([lat, lon]…) et direction du trajet à cet endroit
  function midDir(line) {
    const xy = (p) => [p[1] * Math.cos((p[0] * Math.PI) / 180), p[0]];
    const len = [0];
    for (let i = 1; i < line.length; i++) { const a = xy(line[i - 1]), b = xy(line[i]); len.push(len[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
    const total = len[len.length - 1];
    if (!(total > 0)) return null;
    const at = (f) => {
      const d = total * f;
      let i = 1;
      while (i < line.length - 1 && len[i] < d) i++;
      const r = (d - len[i - 1]) / (len[i] - len[i - 1] || 1);
      return [line[i - 1][0] + (line[i][0] - line[i - 1][0]) * r, line[i - 1][1] + (line[i][1] - line[i - 1][1]) * r];
    };
    const a = xy(at(0.44)), b = xy(at(0.56));
    return { at: at(0.5), deg: (Math.atan2(-(b[1] - a[1]), b[0] - a[0]) * 180) / Math.PI };
  }
  function drawMap(vis, next, fit, path) {
    if (!map) return;
    layer.clearLayers(); markers.clear();
    const pts = [];
    if (hasPos(data.start)) {
      L.marker([data.start.lat, data.start.lon], { icon: pin('start', icon('home')), keyboard: false, zIndexOffset: -100 })
        .bindTooltip('Départ : ' + esc(data.start.label || ''), { direction: 'top', offset: [0, -14] }).addTo(layer);
      pts.push([data.start.lat, data.start.lon]);
    }
    vis.forEach((s, i) => {
      if (!hasPos(s)) return;
      pts.push([s.lat, s.lon]);
      const cls = [s.done ? 'done' : s === next ? 'next' : '', geoIssue(s) ? 'approx' : '', ui.selected === s.id ? 'sel' : ''].join(' ');
      const m = L.marker([s.lat, s.lon], { icon: pin(cls, s.done ? '✓' : i + 1), zIndexOffset: s === next ? 500 : ui.selected === s.id ? 600 : 0 })
        .bindTooltip(`<b>${i + 1}. ${esc(title(s))}</b>${s.city ? '<br>' + esc(s.city) : ''}`, { direction: 'top', offset: [0, -14] })
        .on('click', () => select(s.id, { from: 'map' }))
        .addTo(layer);
      markers.set(s.id, m);
    });
    // trajets : tracé par la route quand il est connu, sinon trait pointillé (vol d'oiseau) ;
    // le retour au point de départ est tireté, une flèche au milieu de chaque trajet donne le sens
    const back = data.roundTrip && hasPos(data.start) && path.length > 2 ? path.length - 1 : 0;
    const go = [], ret = [], straight = [];
    for (let k = 1; k < path.length; k++) {
      const g = roadGeom(path[k - 1], path[k]);
      const line = g || [[path[k - 1].lat, path[k - 1].lon], [path[k].lat, path[k].lon]];
      if (!g) straight.push(line); else (k === back ? ret : go).push(g);
      const dir = midDir(line);
      if (dir) L.marker(dir.at, { icon: arrow(dir.deg, k === back), interactive: false, keyboard: false, zIndexOffset: -300 }).addTo(layer);
    }
    if (go.length || ret.length) L.polyline([...go, ...ret], { color: '#ffffff', weight: 9, opacity: 0.95, interactive: false }).addTo(layer);
    if (go.length) L.polyline(go, { color: '#2d60a2', weight: 5, opacity: 0.95, interactive: false }).addTo(layer);
    if (ret.length) L.polyline(ret, { color: '#2d60a2', weight: 4, opacity: 0.8, dashArray: '9 9', interactive: false }).addTo(layer);
    if (straight.length) L.polyline(straight, { color: '#2d60a2', weight: 3, opacity: 0.75, dashArray: '2 9', lineCap: 'round', interactive: false }).addTo(layer);
    if (legend) legend.getContainer().hidden = !(go.length && ret.length);
    layer.eachLayer((l) => { if (l instanceof L.Marker) l.setZIndexOffset?.(l.options.zIndexOffset); });
    // cadrage : arrêts et tracés routiers ; refait une fois les tracés arrivés, tant que la carte n'a pas été touchée
    if (fit) ui.fitPending = true;
    if (ui.fitPending && pts.length) {
      if (pts.length === 1) map.setView(pts[0], 13);
      else map.fitBounds(L.latLngBounds([...pts, ...go.flat(), ...ret.flat()]), { padding: [40, 40], maxZoom: 14 });
      if (!straight.length || ui.roads === 'error') ui.fitPending = false;
    }
  }

  // PC : carte et liste à la hauteur de l'écran
  const grid = $('.tour-grid', main);
  function fitLayout() {
    if (!main.contains(grid)) { window.removeEventListener('resize', onResize); return; }
    if (innerWidth > 1100) grid.style.setProperty('--tour-h', `${Math.max(460, Math.round(innerHeight - (grid.getBoundingClientRect().top + scrollY) - 18))}px`);
    map?.invalidateSize();
  }
  const onResize = debounce(fitLayout, 150);
  window.addEventListener('resize', onResize);

  // ---------- liste ----------
  // parcours affiché : départ, arrêts placés dans l'ordre, retour éventuel
  function pathOf(vis) {
    const path = [...(hasPos(data.start) ? [data.start] : []), ...vis.filter(hasPos)];
    if (data.roundTrip && hasPos(data.start) && path.length > 1) path.push(data.start);
    return path;
  }
  // trajets routiers manquants du parcours affiché : demandés en arrière-plan, puis réaffichage
  const fetchRoads = debounce(async (path) => {
    if (!main.contains(mapEl) || path.length < 2 || Date.now() < ui.roadsRetryAt) return;
    ui.roads = 'loading';
    try {
      const n = await fetchPath(path, { isCancelled: () => !main.contains(mapEl) });
      ui.roads = 'ok';
      if (n && main.contains(mapEl)) draw();
    } catch (e) {
      ui.roads = 'error'; ui.roadsRetryAt = Date.now() + 60000;
      if (main.contains(mapEl)) draw();
    }
  }, 350);

  function draw({ fit = false } = {}) {
    fitLayout();
    $('#tname', main).textContent = name;
    const all = S();
    const located = all.filter(hasPos).length, done = all.filter((s) => s.done).length;
    const vis = visible();
    const todo = vis.filter((s) => !s.done);
    const path = pathOf(vis);
    const pathLegs = path.slice(1).map((p, k) => roadLeg(path[k], p));
    const roadOk = path.length > 1 && pathLegs.every(Boolean);
    const dist = routeLength(vis.filter(hasPos), { start: data.start, roundTrip: data.roundTrip });
    // heures d'arrivée : vue d'une seule journée, trajets routiers connus
    const dayView = /^[dg]:/.test(ui.filter);
    const sameDay = ui.filter.startsWith('d:'); // vue d'une date : la date de chaque arrêt est déjà dans le filtre
    const posVis = vis.filter(hasPos);
    const legTo = new Map(posVis.map((s, k) => [s.id, pathLegs[k - (hasPos(data.start) ? 0 : 1)] ?? null]));
    const eta = new Map(); // id -> { arrive, start, end, wait, late } (minutes)
    let endOfDay = null;
    if (dayView && roadOk && posVis.length) {
      const sch = schedule(posVis.map((s, k) => (k === 0 && !hasPos(data.start) ? 0 : legTo.get(s.id)?.t ?? null)), data.plan.startTime, posVis.map(dur), posVis.map((s) => hhmm(s.time)));
      posVis.forEach((s, k) => { if (sch[k].arrive != null) eta.set(s.id, sch[k]); });
      const last = sch[sch.length - 1];
      if (last?.end != null) endOfDay = last.end + (data.roundTrip && hasPos(data.start) ? pathLegs[pathLegs.length - 1].t / 60 : 0);
    }
    $('#tsub', main).innerHTML = `<span>${all.length} arrêt${all.length > 1 ? 's' : ''}</span><span>·</span><span>${done} fait${done > 1 ? 's' : ''}</span>`
      + (located < all.length ? `<span>·</span><span class="txt-warn">${all.length - located} à placer</span>` : '');
    $('#flt', main).innerHTML = filterOptions();
    if (![...$('#flt', main).options].some((o) => o.value === ui.filter)) { ui.filter = 'all'; $('#flt', main).value = 'all'; }
    const next = todo.find(hasPos) || null;
    // prochain arrêt ; Google Maps reçoit d'un coup tous les arrêts restants de la journée
    const gm = next && gmapsRoute(restOfDay(vis, next), data.roundTrip ? data.start : null);
    $('#next', main).innerHTML = next ? `
      <div class="tn-txt"><small><span class="tn-long">Prochain arrêt · </span>n° ${vis.indexOf(next) + 1}${next.gi ? ` · ${esc(next.gi)}` : ''}${eta.get(next.id) ? ` · ≈ ${fmtMinutes(eta.get(next.id).arrive)}` : ''}${next.time ? ` · RDV ${esc(next.time.replace(':', ' h '))}` : ''}</small><b>${esc(title(next))}</b><span class="muted small">${esc(place(next))}</span></div>
      <a class="btn primary tn-waze" href="${wazeUrl(next)}" target="_blank" rel="noopener">${icon('nav')}Waze</a>
      <a class="btn tn-gmaps" href="${gm.url}" target="_blank" rel="noopener" title="${esc(gmapsHint(gm))}">${icon('map')}${gmapsLabel(gm)}</a>
      ${tels(next, eta.get(next.id), { short: true })}
      <button class="btn tn-done" data-done="${esc(next.id)}" aria-label="Marquer comme fait">${icon('check')}<span>Fait</span></button>`
      : vis.length && !todo.length ? `<div class="tn-txt"><b>${icon('check')} Tous les arrêts affichés sont faits</b></div>${reportDays(data).length ? `<button class="btn" data-report-day>${icon('list')}Bilan de la journée</button>` : ''}` : '';
    $('#next', main).hidden = !$('#next', main).innerHTML;
    $('#next', main).classList.toggle('has-tel', !!$('#next .tn-tel', main));
    const tot = roadOk ? pathLegs.reduce((a, l) => ({ d: a.d + l.d, t: a.t + l.t }), { d: 0, t: 0 }) : null;
    const onsite = endOfDay != null ? posVis.reduce((a, s) => a + dur(s), 0) : 0;
    const summary = tot ? ` · <b>${kmOf(tot.d)} km</b> · <b>${fmtDuration(tot.t)}</b> <span class="muted">de route</span>${onsite ? ` · <b>${fmtDuration(onsite * 60)}</b> <span class="muted">d'intervention</span>` : ''}${endOfDay != null ? ` · <span class="muted">fin ≈</span> ${fmtMinutes(endOfDay)}` : ''}`
      : dist ? ` · ≈ ${km(dist)} km <span class="muted">à vol d'oiseau${ui.roads === 'loading' ? ' · calcul des trajets…' : ui.roads === 'error' ? ' (trajets routiers indisponibles)' : ''}</span>` : '';
    $('#lhead', main).innerHTML = `<span><b>${vis.length}</b> arrêt${vis.length > 1 ? 's' : ''} affiché${vis.length > 1 ? 's' : ''}${summary}</span>
      <span class="lh-act">${toMove(vis).length ? `<button class="btn small" id="move-all">${icon('calendar')}Reporter ${toMove(vis).length > 1 ? `les ${toMove(vis).length} non faites` : 'la non faite'}</button>` : ''}${ui.undo ? `<button class="btn small ghost" id="undo">${icon('history')}Ordre précédent</button>` : ''}</span>`;
    // arrêts
    let prev = hasPos(data.start) ? data.start : null;
    const items = [];
    const legTxt = (a, b) => {
      const l = roadLeg(a, b);
      return l ? `${kmOf(l.d)} km · ${fmtDuration(l.t)}` : `<span title="à vol d'oiseau">≈ ${km(haversine(a, b))} km</span>`;
    };
    vis.forEach((s, i) => {
      if (hasPos(s) && prev && i > 0) items.push(`<li class="tp-leg" aria-hidden="true">${icon('chevron')}${legTxt(prev, s)}</li>`);
      else if (hasPos(s) && prev && i === 0) items.push(`<li class="tp-leg first" aria-hidden="true">${icon('home')}Départ → ${legTxt(prev, s)}</li>`);
      if (hasPos(s)) prev = s;
      const warn = s.geo === 'none' ? `<span class="tp-warn">${icon('alert')}Adresse introuvable : placez le poste sur la carte</span>`
        : s.geo === 'approx' ? `<span class="tp-warn">${icon('alert')}Position approximative${s.geoLabel ? ` (${esc(s.geoLabel)})` : ''}</span>`
          : s.geo === 'pending' ? '<span class="tp-warn muted">Placement en cours…</span>' : '';
      const e = eta.get(s.id);
      const os = dur(s);
      const late = e && e.late > 5;
      const rdvTxt = s.time ? s.time.replace(':', ' h ') : '';
      items.push(`<li class="tp-stop ${s.done ? 'done' : ''} ${ui.selected === s.id ? 'sel' : ''} ${s === next ? 'is-next' : ''}" data-id="${esc(s.id)}" ${coarse() ? '' : 'draggable="true"'}>
        <span class="tp-num ${s.done ? 'done' : s === next ? 'next' : ''} ${geoIssue(s) ? 'approx' : ''}">${s.done ? icon('check') : i + 1}</span>
        <div class="tp-body">
          <b class="tp-title">${esc(title(s))}</b>
          ${place(s) && place(s) !== title(s) ? `<span class="tp-addr">${esc(place(s))}</span>` : ''}
          <span class="tp-tags">${s.gi ? `<span class="tag tag-gi" title="N° GI">${esc(s.gi)}</span>` : ''}${s.report ? reportTag(s.report) : ''}${e ? `<span class="pill ${late ? 'pill-warn' : 'pill-eta'}" title="Arrivée estimée ≈ ${fmtMinutes(e.arrive)}${e.wait > 0 ? ` · attente du RDV jusqu'à ${fmtMinutes(e.start)}` : ''} · ${os} min d'intervention · départ ≈ ${fmtMinutes(e.end)}">${icon('clock')}${fmtMinutes(e.arrive)} → ${fmtMinutes(e.end)}</span><span class="pill pill-onsite" title="${s.duration != null ? 'Durée propre à ce poste' : data.plan.onsiteByType[typeGroup(s.type)] != null ? `Durée prévue pour le type « ${esc(typeLabel(s.type))} »` : 'Durée par défaut de la tournée'}">${os} min sur place</span>` : ''}${s.time && (dayView || sameDay) ? `<span class="pill ${late ? 'pill-warn' : e ? 'pill-valid' : ''}" title="${late ? `Retard estimé ≈ ${e.late} min sur le rendez-vous` : e?.wait > 0 ? `En avance : attente ≈ ${e.wait} min` : 'Heure de rendez-vous'}">${icon('calendar')}RDV ${esc(rdvTxt)}${late ? ` · retard ≈ ${e.late} min` : e?.wait >= 5 ? ` · attente ${e.wait} min` : ''}</span>` : ''}${sameDay ? '' : s.date ? `<span class="pill ${s.date < today() && !s.done ? 'pill-warn' : ''}">${icon('calendar')}${esc(fmtDate(s.date))}${s.time && !dayView ? ' · ' + esc(s.time) : ''}</span>` : s.dateText ? `<span class="pill">${esc(s.dateText)}</span>` : ''}
            ${s.type ? `<span class="tag">${esc(typeLabel(s.type))}</span>` : ''}${s.serial ? `<span class="mono small">${esc(s.serial)}</span>` : ''}${s.day && ui.filter.startsWith('g:') === false ? `<span class="pill pill-valid">J${s.day}</span>` : ''}${s.client ? `<span class="small muted">${esc(s.client)}</span>` : ''}${!e && !dayView && s.duration != null ? `<span class="pill pill-onsite">${s.duration} min sur place</span>` : ''}</span>
          ${s.contact ? `<span class="small">${icon('user')}${esc(s.contact)}</span>` : ''}
          ${s.done ? '' : tels(s, e)}
          ${s.moves ? `<span class="small tp-moved">${icon('calendar')}${esc(moveText(s, fmtDate))}</span>` : ''}
          ${s.note ? `<span class="small muted tp-note">${esc(s.note)}</span>` : ''}
          ${warn}
        </div>
        <div class="tp-act">
          ${hasPos(s) ? `<a class="btn small tp-waze" href="${wazeUrl(s)}" target="_blank" rel="noopener" title="Lancer le guidage Waze">Waze</a><a class="btn small tp-gmaps" href="${gmapsUrl(s)}" target="_blank" rel="noopener" title="Lancer le guidage Google Maps vers cet arrêt" aria-label="Google Maps">Maps</a>` : `<button class="btn small" data-place="${esc(s.id)}">${icon('map')}<span>Placer</span></button>`}
          <span class="tp-move"><button class="icon-btn" data-up aria-label="Monter" ${i === 0 ? 'disabled' : ''}>${icon('up')}</button><button class="icon-btn" data-down aria-label="Descendre" ${i === vis.length - 1 ? 'disabled' : ''}>${icon('down')}</button></span>
          <button class="icon-btn" data-menu aria-label="Actions sur l'arrêt">${icon('more')}</button>
        </div></li>`);
    });
    if (data.roundTrip && prev && prev !== data.start && hasPos(data.start)) items.push(`<li class="tp-leg first" aria-hidden="true">${icon('home')}Retour → ${legTxt(prev, data.start)}</li>`);
    $('#stops', main).innerHTML = items.join('') || `<li class="empty small">${icon('route')}<p>Aucun arrêt avec ce filtre.</p></li>`;
    drawMap(vis, next, fit, path);
    if (!roadOk || path.slice(1).some((p, k) => !roadGeom(path[k], p))) fetchRoads(path);
  }

  // appeler le contact, ou le prévenir par SMS (texte prêt, modifiable avant l'envoi)
  function tels(s, e, { short = false } = {}) {
    const list = phonesOf(s.contact, s.note).slice(0, short ? 1 : 2);
    if (!list.length) return '';
    if (short) return `<a class="btn tn-tel" href="tel:${list[0].tel}" aria-label="Appeler ${esc(s.contact || list[0].label)}" title="${esc(s.contact || list[0].label)}">${icon('phone')}<span>Appeler</span></a>`;
    return `<span class="tp-tel">${list.map((p) => `<a class="btn small" href="tel:${p.tel}" title="${esc(p.label)}">${icon('phone')}Appeler${list.length > 1 ? ` ${esc(p.label)}` : ''}</a>${p.mobile ? `<a class="btn small" href="${esc(smsUrl(p.tel, arrivalSms(s, e, nowAt())))}" data-sms title="Texte prêt, à relire avant l'envoi">${icon('chat')}SMS</a>` : ''}`).join('')}</span>`;
  }
  // interventions à proposer au report : date passée, ou journée du jour déjà commencée
  const toMove = (vis) => vis.filter((s) => isLate(s) || (!s.done && s.date === today() && ui.filter === 'd:' + today() && vis.some((x) => x.done)));

  // rapport rattaché à un arrêt (créé depuis la tournée)
  function reportTag(r) {
    const st = r.status === 'valide' ? ['ok', 'validé'] : r.status === 'annule' ? ['ko', 'annulé'] : ['draft', 'brouillon'];
    return `<a class="tag tag-rep ${st[0]}" href="/rapports/${r.id}" title="Ouvrir le rapport">${icon('file')}${r.doc ? esc(r.doc) : `Rapport #${r.id}`} · ${st[1]}</a>`;
  }
  // durées d'intervention : par défaut et selon le type (types présents dans la tournée)
  const typesOf = () => typesIn(S()).slice(0, 12);
  const clampMin = (v) => Math.min(600, Math.max(0, Math.round(+v || 0)));
  function durationFields(P) {
    const types = typesOf();
    const usual = (k) => onsiteOf({ type: k }, { onsite: P.onsite }); // sans réglage : 60 min pour une MES, sinon le temps par défaut
    const set = Object.keys(P.onsiteByType || {}).length || types.some(([k]) => usual(k) !== P.onsite);
    return {
      field: `<label class="field"><span class="lbl">Temps sur place</span><span class="row tight"><input name="onsite" type="number" min="0" max="600" step="5" inputmode="numeric" value="${P.onsite}"> <span class="muted small">min par poste${set ? ' (par défaut)' : ''}</span></span></label>`,
      more: types.length ? `<details class="tour-durs" ${set ? 'open' : ''}><summary>Durée selon le type d'intervention</summary>
        <div class="tour-durs-grid">${types.map(([k, label]) => `<label class="field"><span class="lbl">${esc(label)}</span><span class="row tight"><input data-type="${esc(k)}" type="number" min="0" max="600" step="5" inputmode="numeric" placeholder="${usual(k)}" value="${P.onsiteByType?.[k] ?? ''}"> <span class="muted small">min</span></span></label>`).join('')}</div>
        <p class="small muted">Vide : la durée indiquée en gris (60 min pour une mise en service, sinon le temps par défaut). Une durée propre à un poste (colonne « Durée » du fichier ou « Modifier l'intervention ») reste prioritaire.</p></details>` : '',
    };
  }
  function readDurations(w) {
    const byType = {};
    w.querySelectorAll('[data-type]').forEach((i) => { if (i.value.trim() !== '') byType[i.dataset.type] = clampMin(i.value); });
    return { onsite: clampMin($('[name=onsite]', w).value), onsiteByType: byType };
  }
  const sameDurations = (a, b) => a.onsite === b.onsite && JSON.stringify(Object.entries(a.onsiteByType || {}).sort()) === JSON.stringify(Object.entries(b.onsiteByType || {}).sort());

  // ---------- actions sur la liste ----------
  const stopById = (sid) => S().find((s) => s.id === sid);
  function moveStop(sid, targetId, after) {
    const arr = S();
    const from = arr.findIndex((s) => s.id === sid);
    if (from < 0 || sid === targetId) return;
    const [s] = arr.splice(from, 1);
    const to = arr.findIndex((x) => x.id === targetId);
    arr.splice(after ? to + 1 : to, 0, s);
    ui.undo = null;
    changed();
  }
  function select(sid, { from } = {}) {
    ui.selected = sid;
    ui.fitPending = false;
    draw();
    const s = stopById(sid);
    if (from === 'map') $(`.tp-stop[data-id="${CSS.escape(sid)}"]`, main)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    else if (map && hasPos(s)) { map.panTo([s.lat, s.lon]); markers.get(sid)?.openTooltip(); if (coarse()) mapEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  }
  const list = $('#stops', main);
  list.addEventListener('click', async (e) => {
    const li = e.target.closest('.tp-stop');
    if (!li) return;
    const s = stopById(li.dataset.id);
    const vis = visible();
    const i = vis.indexOf(s);
    if (e.target.closest('[data-up]')) return moveStop(s.id, vis[i - 1]?.id, false);
    if (e.target.closest('[data-down]')) return moveStop(s.id, vis[i + 1]?.id, true);
    if (e.target.closest('[data-place]')) return startPlacing(s);
    if (e.target.closest('[data-menu]')) return stopMenu(s);
    if (e.target.closest('a')) return;
    select(s.id);
  });
  // glisser-déposer (souris)
  let dragId = null;
  list.addEventListener('dragstart', (e) => { const li = e.target.closest('.tp-stop'); if (!li) return; dragId = li.dataset.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', dragId); li.classList.add('dragging'); });
  list.addEventListener('dragend', () => { dragId = null; list.querySelectorAll('.dragging, .drop-before, .drop-after').forEach((x) => x.classList.remove('dragging', 'drop-before', 'drop-after')); });
  list.addEventListener('dragover', (e) => {
    const li = e.target.closest('.tp-stop');
    if (!dragId || !li) return;
    e.preventDefault();
    const after = e.clientY > li.getBoundingClientRect().top + li.offsetHeight / 2;
    list.querySelectorAll('.drop-before, .drop-after').forEach((x) => x.classList.remove('drop-before', 'drop-after'));
    li.classList.add(after ? 'drop-after' : 'drop-before');
  });
  list.addEventListener('drop', (e) => {
    const li = e.target.closest('.tp-stop');
    if (!dragId || !li) return;
    e.preventDefault();
    moveStop(dragId, li.dataset.id, li.classList.contains('drop-after'));
  });
  $('.tour-page', main).addEventListener('click', (e) => {
    const d = e.target.closest('[data-done]');
    if (d) { const s = stopById(d.dataset.done); if (s) { setDone(s, true); toast(`« ${title(s)} » : fait`, 'success'); changed(); } }
    if (e.target.closest('[data-report-day]')) { reportDialog(); return; }
    if (e.target.closest('#move-all')) { postponeDialog(toMove(visible())); return; }
    if (e.target.closest('#undo') && ui.undo) {
      const pos = new Map(ui.undo.order.map((sid, k) => [sid, k]));
      data.stops.sort((a, b) => pos.get(a.id) - pos.get(b.id));
      for (const s of data.stops) s.day = ui.undo.days.get(s.id) ?? null;
      ui.undo = null;
      toast("Retour à l'ordre précédent", 'info');
      changed({ fit: true });
    }
  });

  function startPlacing(s) {
    if (!map) return;
    ui.placing = s.id;
    $('#place-hint', main).hidden = false;
    $('#place-hint span', main).textContent = `Touchez la carte à l'emplacement de « ${title(s)} »`;
    mapEl.classList.add('placing');
    mapEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  function stopPlacing() { ui.placing = null; $('#place-hint', main).hidden = true; mapEl.classList.remove('placing'); }
  $('#place-cancel', main).onclick = stopPlacing;

  async function menu(titleText, items) {
    let chosen = null;
    await modal({
      title: titleText,
      body: `<div class="menu-list">${items.filter(Boolean).map((it) => `<button class="menu-item ${it.danger ? 'danger' : ''}" data-act="${it.act}">${icon(it.icon)}<span>${esc(it.label)}${it.help ? `<small>${esc(it.help)}</small>` : ''}</span></button>`).join('')}</div>`,
      actions: [{ label: 'Fermer' }],
      onOpen: (w) => w.querySelectorAll('[data-act]').forEach((b) => { b.onclick = () => { chosen = b.dataset.act; w.querySelector('[data-close]').click(); }; }),
    });
    return chosen;
  }

  async function stopMenu(s) {
    const act = await menu(title(s), [
      { act: 'done', icon: 'check', label: s.done ? 'Remettre « à faire »' : 'Marquer comme fait' },
      s.report && s.report.status !== 'annule'
        ? { act: 'report', icon: 'file', label: s.report.status === 'valide' ? 'Voir le rapport' : 'Reprendre le rapport', help: `${s.report.doc || 'Rapport #' + s.report.id} · ${s.report.status === 'valide' ? 'validé' : 'brouillon'}` }
        : { act: 'report', icon: 'file', label: 'Commencer le rapport', help: [s.gi && 'N° GI', s.serial && 'n° de série', s.client && 'client'].filter(Boolean).join(', ') ? `${[s.gi && 'N° GI', s.serial && 'n° de série', s.client && 'client'].filter(Boolean).join(', ')} déjà remplis${s.serial ? ' · fiche de l\'appareil reprise de son dernier rapport' : ''}` : 'Nouveau rapport' },
      hasPos(s) && { act: 'waze', icon: 'nav', label: 'Ouvrir dans Waze' },
      hasPos(s) && { act: 'gmaps', icon: 'map', label: 'Ouvrir dans Google Maps', help: 'Cet arrêt seulement' },
      !s.done && { act: 'move', icon: 'calendar', label: 'Reporter', help: 'Autre date, avec le motif' },
      !s.done && s.moves && { act: 'unmove', icon: 'history', label: 'Annuler le report', help: s.moves[s.moves.length - 1].from ? `Remettre au ${fmtDate(s.moves[s.moves.length - 1].from)}` : 'Remettre sans date' },
      { act: 'edit', icon: 'edit', label: "Modifier l'intervention", help: 'N° GI, heure de RDV, durée, contact, poste, adresse' },
      map && { act: 'place', icon: 'map', label: 'Placer sur la carte', help: 'Touchez ensuite la carte au bon endroit' },
      { act: 'remove', icon: 'trash', label: 'Retirer de la tournée', danger: true },
    ]);
    if (act === 'done') { setDone(s, !s.done); changed(); }
    else if (act === 'report') startReport(s);
    else if (act === 'waze') window.open(wazeUrl(s), '_blank', 'noopener');
    else if (act === 'gmaps') window.open(gmapsUrl(s), '_blank', 'noopener');
    else if (act === 'move') postponeDialog([s]);
    else if (act === 'unmove') { if (unpostpone(S(), s)) { toast(s.date ? `« ${title(s)} » remise au ${fmtDate(s.date)}` : `« ${title(s)} » remise sans date`, 'success'); changed(); } }
    else if (act === 'edit') editStop(s);
    else if (act === 'place') startPlacing(s);
    else if (act === 'remove') {
      data.stops.splice(data.stops.indexOf(s), 1);
      toast(`« ${title(s)} » retiré de la tournée`, 'info');
      changed();
    }
  }

  // ---------- reporter ----------
  const dayName = (iso) => new Date(iso + 'T12:00:00Z').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  async function postponeDialog(list) {
    if (!list.length) return;
    const one = list.length === 1 ? list[0] : null;
    const last = list.map((s) => s.date || '').sort().pop();
    const def = nextWorkday(last > today() ? last : today());
    const r = await modal({
      title: one ? 'Reporter l\'intervention' : `Reporter ${list.length} interventions`,
      body: `<div class="stack">
        ${one ? `<p><b>${esc(title(one))}</b>${one.gi ? ` · ${esc(one.gi)}` : ''}${one.date ? `<br><span class="muted small">Prévue ${esc(dayName(one.date))}${one.time ? ` à ${esc(one.time.replace(':', ' h '))}` : ''}</span>` : ''}</p>`
        : `<div class="mv-list">${list.map((s) => `<label class="check"><input type="checkbox" name="st" value="${esc(s.id)}" checked><span>${esc(title(s))}${s.gi ? ` <span class="muted small">${esc(s.gi)}</span>` : ''}${s.date ? ` <span class="muted small">prévue le ${esc(fmtDate(s.date))}</span>` : ''}</span></label>`).join('')}</div>`}
        <fieldset class="radio-row"><legend>Motif</legend>
          ${POSTPONE_WHY.map((w, i) => `<label class="check"><input type="radio" name="why" value="${esc(w)}" ${i === 0 ? 'checked' : ''}><span>${esc(w)}</span></label>`).join('')}
          <label class="check"><input type="radio" name="why" value=""><span>Autre motif</span></label>
          <input class="tour-start" name="other" maxlength="120" placeholder="Précisez (facultatif)" aria-label="Autre motif" disabled>
        </fieldset>
        <div class="grid-2"><label class="field"><span class="lbl">Nouvelle date</span><input name="date" type="date" min="${today()}" value="${def}"></label>
        ${one ? '<label class="field"><span class="lbl">Heure de RDV</span><input name="time" type="time"><small class="help">Vide : pas d\'heure imposée</small></label>' : ''}</div>
        <label class="check"><input type="checkbox" name="nodate"><span>Pas encore de date : à reprogrammer plus tard</span></label>
        <p class="small mv-info" aria-live="polite"></p></div>`,
      actions: [{ label: 'Annuler', value: null }, {
        label: 'Reporter', kind: 'primary', onClick: (w) => {
          const ids = one ? [one.id] : [...w.querySelectorAll('[name=st]:checked')].map((x) => x.value);
          if (!ids.length) throw new Error('Cochez au moins une intervention.');
          const none = $('[name=nodate]', w).checked, date = $('[name=date]', w).value;
          if (!none && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Choisissez la nouvelle date, ou cochez « Pas encore de date ».');
          if (!none && date < today()) throw new Error('La nouvelle date est déjà passée.');
          const t = $('[name=time]', w)?.value || '';
          return { ids, date: none ? null : date, time: !none && /^\d{2}:\d{2}$/.test(t) ? t : '', why: $('[name=why]:checked', w).value || $('[name=other]', w).value.trim() };
        },
      }],
      onOpen: (w) => {
        const sync = () => {
          const other = $('[name=other]', w), none = $('[name=nodate]', w).checked, date = $('[name=date]', w).value;
          other.disabled = $('[name=why]:checked', w).value !== '';
          $('[name=date]', w).disabled = none;
          if ($('[name=time]', w)) $('[name=time]', w).disabled = none;
          const ids = one ? [one.id] : [...w.querySelectorAll('[name=st]:checked')].map((x) => x.value);
          const n = date ? S().filter((s) => s.date === date && !s.done && !ids.includes(s.id)).length : 0;
          const over = date ? list.filter((s) => ids.includes(s.id) && dueOf(s) && date > dueOf(s)) : [];
          $('.mv-info', w).innerHTML = none ? 'À retrouver dans le filtre « Sans date ».' : !date ? '' : [
            `<span class="muted">${esc(dayName(date).replace(/^./, (c) => c.toUpperCase()))} : ${n ? `${n} intervention${n > 1 ? 's' : ''} déjà prévue${n > 1 ? 's' : ''}` : 'rien de prévu dans cette tournée'}.</span>`,
            isDayOff(date) ? `<span class="tp-warn">${icon('alert')}Week-end ou jour férié</span>` : '',
            over.length ? `<span class="tp-warn">${icon('alert')}${one ? `Après l'échéance du ${fmtDate(dueOf(one))}` : `${over.length} intervention${over.length > 1 ? 's' : ''} après l'échéance : ${esc(over.slice(0, 3).map(title).join(', '))}${over.length > 3 ? '…' : ''}`}</span>` : '',
          ].filter(Boolean).join(' ');
        };
        w.addEventListener('change', (e) => { sync(); if (e.target.name === 'why' && e.target.value === '') $('[name=other]', w).focus(); });
        sync();
      },
    });
    if (!r) return;
    const undo = { order: S().map((s) => s.id), days: new Map(S().map((s) => [s.id, s.day ?? null])) };
    const moved = postpone(S(), r.ids, { date: r.date, time: r.time, why: r.why, at: today() });
    ui.undo = null; ui.selected = null;
    changed({ fit: true });
    const what = moved.length > 1 ? `${moved.length} interventions reportées` : `« ${title(moved[0])} » reportée`;
    if (!r.date) { toast(`${what} : à reprogrammer`, 'success', 5000); return; }
    // ordre de la nouvelle journée recalculé avec l'intervention en plus (par la route si possible)
    const res = await orderDay(r.date).catch(() => null);
    if (!main.contains(mapEl)) return;
    if (!res) { toast(`${what} au ${dayName(r.date)}`, 'success', 5000); return; }
    ui.undo = undo;
    toast(`${what} au ${dayName(r.date)}. Ordre de cette journée recalculé : ${res.n} arrêts, ${res.road ? `${fmtDuration(res.after.t)} de route, ${kmOf(res.after.d)} km` : `≈ ${km(res.after.km)} km à vol d'oiseau`}.`, 'success', 8000);
    if (res.late.length) toast(`Rendez-vous impossible à tenir ce jour-là : ${res.late.slice(0, 3).map((x) => `« ${title(x.stop)} » (≈ ${x.min} min de retard)`).join(', ')}.`, 'error', 12000);
    changed();
  }
  // remet dans le meilleur ordre les arrêts non faits d'une date ; ne touche pas aux autres jours
  async function orderDay(date) {
    const target = S().filter((s) => s.date === date && !s.done), loc = target.filter(hasPos);
    if (loc.length < 2) return null;
    const P = data.plan;
    const res = await planOrder(loc, { start: data.start, roundTrip: data.roundTrip, per: 0, objective: P.objective, plan: P }, () => {}, () => !main.contains(mapEl));
    if (!res) return null;
    const seq = [...res.groups.flat(), ...target.filter((s) => !hasPos(s))];
    const slots = target.map((s) => S().indexOf(s)).sort((a, b) => a - b);
    if (slots.some((k) => k < 0)) return null; // arrêt retiré pendant le calcul
    slots.forEach((k, j) => { data.stops[k] = seq[j]; });
    return { ...res, n: target.length };
  }

  // rapport de l'intervention : celui déjà commencé depuis la tournée, sinon un nouveau rapport
  // pré-rempli (n° GI, n° de série, client, type) et, si l'appareil est connu, la fiche de son dernier rapport
  async function startReport(s) {
    if (s.report && s.report.status !== 'annule') { navigate(s.report.status === 'valide' ? `/rapports/${s.report.id}` : `/rapports/${s.report.id}/modifier`); return; }
    if (inflight) await inflight.catch(() => {});
    const q = new URLSearchParams({ tour: String(id), stop: s.id });
    if (s.serial) {
      try {
        const e = await get(`/equipment/dcvg/${encodeURIComponent(s.serial)}`);
        const last = e.history.find((h) => h.status !== 'annule');
        if (last) q.set('from', String(last.id));
      } catch { /* appareil jamais vérifié */ }
    }
    navigate(`/rapports/nouveau?${q}`);
  }

  async function editStop(s) {
    const ok = await modal({
      title: "Modifier l'intervention",
      body: `<div class="stack">
        <label class="field"><span class="lbl">N° GI</span><input name="gi" maxlength="40" autocapitalize="characters" placeholder="GI0000" value="${esc(s.gi || '')}"></label>
        <div class="grid-2"><label class="field"><span class="lbl">Heure de RDV</span><input name="time" type="time" value="${esc(s.time || '')}"><small class="help">Vide : pas d'heure imposée</small></label>
        <label class="field"><span class="lbl">Durée d'intervention</span><span class="row tight"><input name="duration" type="number" min="0" max="600" step="5" inputmode="numeric" placeholder="${onsiteOf({ ...s, duration: null }, data.plan)}" value="${s.duration ?? ''}"> <span class="muted small">min</span></span><small class="help">Vide : durée du type ou par défaut</small></label></div>
        <label class="field"><span class="lbl">Type d'intervention</span><input name="type" maxlength="60" value="${esc(s.type || '')}"></label>
        <label class="field"><span class="lbl">Contact</span><input name="contact" maxlength="120" placeholder="Nom et téléphone" value="${esc(s.contact || '')}"></label>
        <label class="field"><span class="lbl">Remarque</span><input name="note" maxlength="300" placeholder="Accès, consignes…" value="${esc(s.note || '')}"></label>
        <label class="field"><span class="lbl">Poste / site</span><input name="site" maxlength="160" value="${esc(s.site)}"></label>
        <label class="field"><span class="lbl">Adresse</span><input name="address" maxlength="200" value="${esc(s.address)}"></label>
        <div class="grid-2"><label class="field"><span class="lbl">Code postal</span><input name="postcode" maxlength="10" inputmode="numeric" value="${esc(s.postcode)}"></label>
        <label class="field"><span class="lbl">Commune</span><input name="city" maxlength="100" value="${esc(s.city)}"></label></div>
        <p class="small muted">Si l'adresse change, elle est recherchée auprès du service de géocodage de l'IGN.</p></div>`,
      actions: [{ label: 'Annuler', value: false }, {
        label: 'Enregistrer', kind: 'primary', onClick: async (w) => {
          const v = Object.fromEntries(['site', 'address', 'postcode', 'city'].map((k) => [k, $(`[name=${k}]`, w).value.trim()]));
          s.gi = $('[name=gi]', w).value.trim().slice(0, 40);
          s.time = /^\d{2}:\d{2}$/.test($('[name=time]', w).value) ? $('[name=time]', w).value : '';
          s.duration = $('[name=duration]', w).value.trim() === '' ? null : clampMin($('[name=duration]', w).value);
          s.type = $('[name=type]', w).value.trim().slice(0, 60);
          s.contact = $('[name=contact]', w).value.trim().slice(0, 120);
          s.note = $('[name=note]', w).value.trim().slice(0, 300);
          const moved = ['address', 'postcode', 'city'].some((k) => v[k] !== (s[k] || '')) || (v.site !== (s.site || '') && !s.address && !s.city);
          Object.assign(s, v);
          if (moved) Object.assign(s, await geocodeStop(v));
          return moved ? 'moved' : 'same';
        },
      }],
    });
    if (!ok) return;
    if (ok === 'same') { toast('Intervention modifiée', 'success'); changed(); return; }
    toast(s.geo === 'none' ? 'Adresse toujours introuvable : placez le poste sur la carte.' : s.geo === 'approx' ? 'Position approximative : vérifiez sur la carte.' : 'Adresse trouvée', s.geo === 'ok' ? 'success' : 'info', 5000);
    ui.selected = s.id;
    changed();
    if (hasPos(s) && map) map.setView([s.lat, s.lon], 15);
  }

  // ---------- ordre de passage ----------
  // Calcule l'ordre des arrêts `stops` (placés sur la carte) : par la route (temps ou km) quand
  // c'est possible, sinon à vol d'oiseau. Renvoie { groups: [[arrêts]…], road, exact, before, after, why }
  async function planOrder(stops, { start, roundTrip, per, objective, plan }, progress, isCancelled) {
    const opts = { start, roundTrip };
    // journées : parcours global à vol d'oiseau, découpé aux meilleurs endroits, puis chaque journée par la route
    const chunks = per > 0 && stops.length > per
      ? splitTour(optimizeOrder(stops, { start, roundTrip: hasPos(start) }).map((k) => stops[k]), per, { start, roundTrip })
      : [stops];
    const res = { groups: [], road: true, exact: true, before: null, after: { d: 0, t: 0 }, why: '', timed: false, late: [], rdvSkipped: false };
    for (let g = 0; g < chunks.length; g++) {
      const c = chunks[g];
      const nodes = [...(hasPos(start) ? [start] : []), ...c];
      const n = nodes.length, fixedStart = hasPos(start);
      let M = null;
      if (res.road && n <= ROAD_MAX) {
        try {
          M = await roadMatrix(nodes, { isCancelled, onStep: (d, t) => progress(`Temps de trajet par la route${chunks.length > 1 ? ` (journée ${g + 1}/${chunks.length})` : ''} : ${Math.round((100 * d) / t)} %`) });
          if (isCancelled()) return null;
        } catch (e) {
          if (!(e instanceof OfflineError || e instanceof RouteError)) throw e;
          res.road = false; res.why = e.message;
        }
      } else if (n > ROAD_MAX) { res.road = false; res.why ||= `plus de ${ROAD_MAX - 1} arrêts par journée`; }
      if (!M) res.road = false;
      if (n - (fixedStart ? 1 : 0) > EXACT_MAX) res.exact = false;
      progress('Recherche du meilleur ordre…');
      await new Promise((r) => setTimeout(r, 0));
      const so = { fixedStart, roundTrip };
      let seq = !M ? solveOrder(haversineMatrix(nodes), n, so)
        : objective === 'balanced' ? solveBalanced(M.T, M.D, n, so) : solveOrder(objective === 'distance' ? M.D : M.T, n, so);
      // heures de rendez-vous : on arrive à l'heure (ou on attend), en gardant le trajet le plus court possible
      const rdv = nodes.map((p, k) => (fixedStart && k === 0 ? null : hhmm(p.time)));
      if (rdv.some((r) => r != null)) {
        if (!M) res.rdvSkipped = true;
        else {
          progress('Prise en compte des heures de rendez-vous…');
          await new Promise((r) => setTimeout(r, 0));
          let C = objective === 'distance' ? M.D : M.T;
          if (objective === 'balanced') { C = new Float64Array(n * n); for (let k = 0; k < n * n; k++) C[k] = M.T[k] + 0.04 * M.D[k]; } // 40 s par km
          const r = solveTimed(C, M.T, n, { ...so, startMin: hhmm(plan.startTime) ?? 480, service: nodes.map((p, k) => (fixedStart && k === 0 ? 0 : onsiteOf(p, plan))), rdv, init: seq });
          seq = r.seq;
          res.timed = true;
          if (n - (fixedStart ? 1 : 0) > 9) res.exact = false;
          res.late.push(...r.late.map((x) => ({ stop: nodes[x.node], min: x.min })));
        }
      }
      const ordered = seq.filter((k) => !(fixedStart && k === 0)).map((k) => nodes[k]);
      res.groups.push(ordered);
      if (M) {
        res.after.d += seqCost(M.D, n, seq, { roundTrip: fixedStart && roundTrip });
        res.after.t += seqCost(M.T, n, seq, { roundTrip: fixedStart && roundTrip });
        if (chunks.length === 1) {
          const old = [...Array(n).keys()];
          res.before = { d: seqCost(M.D, n, old, { roundTrip: fixedStart && roundTrip }), t: seqCost(M.T, n, old, { roundTrip: fixedStart && roundTrip }) };
        }
      }
    }
    if (!res.road) {
      res.after = { km: res.groups.reduce((a, c) => a + routeLength(c, opts), 0) };
      res.before = chunks.length === 1 ? { km: routeLength(stops, opts) } : null;
    }
    return res;
  }

  $('#opt', main).onclick = async () => {
    const target = visible().filter((s) => !s.done);
    const nPos = target.filter(hasPos).length;
    if (nPos < 2) { toast("Il faut au moins 2 arrêts placés sur la carte (et pas encore faits) pour proposer un ordre.", 'error', 5000); return; }
    const st = data.start, P = data.plan;
    const stGps = st?.label === 'Ma position';
    const durs = durationFields(P);
    const nRdv = target.filter((s) => s.time && hasPos(s)).length;
    const r = await modal({
      title: "Proposer un ordre de passage",
      body: `<p>Meilleur ordre pour les <b>${target.length} arrêt${target.length > 1 ? 's' : ''} affiché${target.length > 1 ? 's' : ''}</b>${visible().length > target.length ? ' (hors arrêts faits)' : ''}, calculé <b>par la route</b> (voiture, trajet le plus rapide, service d'itinéraire de l'IGN).</p>
      <fieldset class="radio-row"><legend>Optimiser</legend>
        <label class="check"><input type="radio" name="obj" value="balanced" ${!['time', 'distance'].includes(P.objective) ? 'checked' : ''}><span>Temps et kilomètres <span class="muted small">(recommandé : le moins de km sans rallonger le trajet de plus de 5 %)</span></span></label>
        <label class="check"><input type="radio" name="obj" value="time" ${P.objective === 'time' ? 'checked' : ''}><span>Le temps de trajet seulement</span></label>
        <label class="check"><input type="radio" name="obj" value="distance" ${P.objective === 'distance' ? 'checked' : ''}><span>Les kilomètres seulement</span></label>
      </fieldset>
      <fieldset class="radio-row"><legend>Point de départ</legend>
        <label class="check"><input type="radio" name="from" value="gps" ${!st || stGps ? 'checked' : ''}><span>Ma position actuelle</span></label>
        <label class="check"><input type="radio" name="from" value="addr" ${st && !stGps ? 'checked' : ''}><span>Une adresse (agence, domicile…)</span></label>
        <input class="tour-start" name="addr" maxlength="200" placeholder="Ex. 1 rue de l'Exemple 51100 Reims" value="${esc(stGps ? '' : st?.label || '')}">
        <label class="check"><input type="radio" name="from" value="none"><span>Sans point de départ</span></label>
      </fieldset>
      <label class="check"><input type="checkbox" name="back" ${data.roundTrip ? 'checked' : ''}><span>Revenir au point de départ en fin de journée</span></label>
      <div class="tour-plan">
        <label class="field"><span class="lbl">Départ à</span><input name="t0" type="time" value="${esc(P.startTime)}"></label>
        ${durs.field}
        <label class="field"><span class="lbl">Découper en journées</span><span class="row tight"><input name="per" type="number" min="0" max="50" placeholder="—" inputmode="numeric"> <span class="muted small">postes par jour</span></span></label>
      </div>
      ${durs.more}
      ${nRdv ? `<p class="small banner info">${icon('calendar')}<span><b>${nRdv} heure${nRdv > 1 ? 's' : ''} de rendez-vous</b> prise${nRdv > 1 ? 's' : ''} en compte : l'ordre proposé arrive à l'heure (en avance, attente de l'heure prévue). Un rendez-vous impossible à tenir est signalé.</span></p>` : ''}
      <p class="small muted">Départ et temps sur place servent aux heures d'arrivée estimées. Au-delà de ${ROAD_MAX - 1} arrêts par journée, l'ordre est calculé à vol d'oiseau : choisissez une date ou découpez en journées.</p>
      <p class="small tour-opt-prog" aria-live="polite" hidden></p>`,
      actions: [{ label: 'Annuler', value: null }, {
        label: "Proposer l'ordre", kind: 'primary', onClick: async (w) => {
          const prog = $('.tour-opt-prog', w);
          const say = (txt) => { prog.hidden = false; prog.textContent = txt; };
          const from = $('[name=from]:checked', w).value;
          let start = null;
          if (from === 'gps') { say('Recherche de votre position…'); start = await myPosition(); }
          else if (from === 'addr') {
            const q = $('[name=addr]', w).value.trim();
            if (!q) throw new Error('Indiquez l’adresse de départ.');
            start = st && st.label === q ? st : await geocodeText(q);
            if (!start) throw new Error('Adresse de départ introuvable.');
          }
          const d = readDurations(w);
          const t0 = /^\d{2}:\d{2}$/.test($('[name=t0]', w).value) ? $('[name=t0]', w).value : P.startTime;
          const o = { start: start ? { label: start.label || 'Départ', lat: start.lat, lon: start.lon } : null, roundTrip: !!($('[name=back]', w).checked && start),
            per: Math.max(0, Math.floor(+$('[name=per]', w).value || 0)), objective: $('[name=obj]:checked', w).value, plan: { ...P, ...d, startTime: t0 } };
          const res = await planOrder(target.filter(hasPos), o, say, () => !document.body.contains(w));
          if (!res) return null;
          return { ...o, ...d, t0, res };
        },
      }],
      onOpen: (w) => {
        const sync = () => { $('[name=addr]', w).disabled = $('[name=from]:checked', w).value !== 'addr'; };
        w.querySelectorAll('[name=from]').forEach((x) => x.addEventListener('change', () => { sync(); if (x.value === 'addr' && x.checked) $('[name=addr]', w).focus(); }));
        sync();
      },
    });
    if (!r) return;
    data.start = r.start;
    data.roundTrip = r.roundTrip;
    Object.assign(data.plan, { objective: r.objective, startTime: r.t0, onsite: r.onsite, onsiteByType: r.onsiteByType });
    const { res } = r;
    ui.undo = { order: S().map((s) => s.id), days: new Map(S().map((s) => [s.id, s.day ?? null])) };
    const split = res.groups.length > 1 || r.per > 0;
    res.groups.forEach((c, d) => c.forEach((s) => { s.day = split ? d + 1 : s.day; }));
    // les arrêts concernés reprennent leurs places dans la liste, dans le nouvel ordre ; non placés à la fin
    const seq = [...res.groups.flat(), ...target.filter((s) => !hasPos(s))];
    const slots = target.map((s) => S().indexOf(s)).sort((a, b) => a - b);
    slots.forEach((k, j) => { data.stops[k] = seq[j]; });
    if (split) ui.filter = 'g:1';
    const fmt = (x) => `${fmtDuration(x.t)} de route, ${kmOf(x.d)} km`;
    let msg;
    if (!res.road) msg = `Ordre calculé à vol d'oiseau (${res.why || 'itinéraire routier indisponible'}) : ≈ ${km(res.after.km)} km${res.before ? ` (avant : ${km(res.before.km)} km)` : ''}`;
    else if (res.groups.length > 1) msg = `${res.groups.length} journées proposées · au total ${fmt(res.after)}`;
    else msg = `${res.exact && r.objective !== 'balanced' && !res.timed ? 'Meilleur ordre possible' : 'Ordre proposé'}${res.timed ? ' (heures de RDV prises en compte)' : ''} : ${fmt(res.after)}${res.before ? ` (avant : ${fmt(res.before)})` : ''}`;
    if (res.late.length) {
      const l = res.late.slice(0, 3).map((x) => `« ${title(x.stop)} » (RDV ${x.stop.time.replace(':', ' h ')}, ≈ ${x.min} min de retard)`).join(', ');
      toast(`Rendez-vous impossible${res.late.length > 1 ? 's' : ''} à tenir avec ce départ : ${l}${res.late.length > 3 ? '…' : ''}. Partez plus tôt ou déplacez un rendez-vous.`, 'error', 12000);
    } else if (res.rdvSkipped) toast("Heures de RDV non prises en compte : temps de trajet par la route indisponibles. Vérifiez l'ordre à la main.", 'info', 9000);
    toast(msg, res.road ? 'success' : 'info', 8000);
    changed({ fit: true });
  };

  function myPosition() {
    return new Promise((ok, ko) => {
      if (!navigator.geolocation) { ko(new Error('Position indisponible sur cet appareil : choisissez une adresse de départ.')); return; }
      navigator.geolocation.getCurrentPosition(
        (p) => ok({ label: 'Ma position', lat: +p.coords.latitude.toFixed(6), lon: +p.coords.longitude.toFixed(6) }),
        () => ko(new Error('Position refusée ou indisponible : autorisez la localisation ou choisissez une adresse de départ.')),
        { enableHighAccuracy: false, timeout: 12000, maximumAge: 300000 },
      );
    });
  }

  // ---------- impression : feuille de route d'une journée ----------
  const longDay = (iso) => new Date(iso + 'T12:00:00Z').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  function printChoices() {
    const count = (f) => S().filter((s) => inFilter(s, f)).length;
    const days = [...new Set(S().map((s) => s.day).filter(Boolean))].sort((a, b) => a - b);
    const dates = [...new Set(S().map((s) => s.date).filter(Boolean))].sort();
    const n = (k) => `${k} poste${k > 1 ? 's' : ''}`;
    return [
      ...days.map((d) => ({ v: 'g:' + d, g: 'Journées proposées', l: `Journée ${d} (${n(count('g:' + d))})` })),
      ...dates.map((d) => ({ v: 'd:' + d, g: 'Par date', l: `${d === today() ? "Aujourd'hui · " : ''}${jour(d)} (${n(count('d:' + d))})` })),
      { v: 'all', g: 'Autre', l: `Toute la tournée (${n(S().length)})` },
    ];
  }
  async function printDialog() {
    const ch = printChoices();
    const def = ch.some((c) => c.v === ui.filter) ? ui.filter
      : (ch.find((c) => c.v.startsWith('d:') && c.v.slice(2) >= today()) || ch[0]).v;
    const groups = [...new Set(ch.map((c) => c.g))];
    const opts = groups.map((g) => `<optgroup label="${esc(g)}">${ch.filter((c) => c.g === g).map((c) => `<option value="${esc(c.v)}" ${c.v === def ? 'selected' : ''}>${esc(c.l)}</option>`).join('')}</optgroup>`).join('');
    const P = data.plan;
    const durs = durationFields(P);
    const o = await modal({
      title: 'Imprimer la feuille de route',
      body: `<label class="field"><span class="lbl">Journée à imprimer</span><select name="day">${opts}</select></label>
      <div class="tour-plan">
        <label class="field"><span class="lbl">Départ à</span><input name="t0" type="time" value="${esc(P.startTime)}"></label>
        ${durs.field}
      </div>
      ${durs.more}
      <label class="check"><input type="checkbox" name="map"><span>Ajouter aussi une carte du trajet (facultatif)</span></label>
      <p class="small muted">Les postes sont imprimés dans l'ordre de la liste. ${hasPos(data.start) ? `Départ${data.roundTrip ? ' et retour' : ''} : ${esc(data.start.label || 'point de départ')}.` : 'Sans point de départ, les horaires commencent au premier poste.'}</p>
      <p class="small tour-opt-prog" aria-live="polite" hidden></p>`,
      actions: [{ label: 'Annuler', value: null }, {
        label: 'Aperçu avant impression', kind: 'primary', onClick: async (w) => {
          const d = readDurations(w);
          const t0 = /^\d{2}:\d{2}$/.test($('[name=t0]', w).value) ? $('[name=t0]', w).value : P.startTime;
          if (!sameDurations(d, P) || t0 !== P.startTime) { Object.assign(P, d, { startTime: t0 }); changed(); }
          const prog = $('.tour-opt-prog', w);
          const say = (t) => { prog.hidden = false; prog.textContent = t; };
          return buildSheet($('[name=day]', w).value, { map: $('[name=map]', w).checked, say, isCancelled: () => !document.body.contains(w) });
        },
      }],
    });
    if (o) showSheet(o);
  }
  async function buildSheet(key, { map: withMap, say, isCancelled }) {
    const list = S().filter((s) => inFilter(s, key));
    if (!list.length) throw new Error('Aucun poste pour cette journée.');
    const P = data.plan, hasStart = hasPos(data.start);
    const located = list.filter(hasPos);
    const path = [...(hasStart ? [data.start] : []), ...located];
    if (data.roundTrip && hasStart && located.length) path.push(data.start);
    say('Calcul des trajets par la route…');
    let roadsOk = true;
    try { await fetchPath(path, { isCancelled }); } catch { roadsOk = false; }
    if (isCancelled()) return null;
    const legs = path.slice(1).map((p, k) => roadLeg(path[k], p));
    const legBefore = new Map(located.map((s, k) => [s.id, k === 0 && !hasStart ? null : legs[k - (hasStart ? 0 : 1)]]));
    const sch = schedule(located.map((s, k) => (k === 0 && !hasStart ? 0 : legBefore.get(s.id)?.t ?? null)), P.startTime, located.map(dur), located.map((s) => hhmm(s.time)));
    const eta = new Map(located.map((s, k) => [s.id, sch[k]]));
    const known = legs.length > 0 && legs.every(Boolean);
    const backLeg = data.roundTrip && hasStart && located.length ? legs[legs.length - 1] : null;
    const lastEnd = sch[sch.length - 1]?.end;
    const end = located.length && lastEnd != null ? lastEnd + (backLeg ? backLeg.t / 60 : 0) : null;
    const mins = list.map(dur);
    const uniform = mins.every((x) => x === mins[0]);
    const onsiteTot = mins.reduce((a, x) => a + x, 0);
    const tot = known ? legs.reduce((a, l) => ({ d: a.d + l.d, t: a.t + l.t }), { d: 0, t: 0 }) : null;
    const straightKm = routeLength(located, { start: data.start, roundTrip: data.roundTrip });
    // carte
    let mapImg = null;
    if (withMap && path.length > 1) {
      say('Préparation de la carte…');
      const back = data.roundTrip && hasStart && path.length > 2 ? path.length - 1 : 0;
      const lines = path.slice(1).map((p, k) => {
        const g = roadGeom(path[k], p);
        return { pts: g || [[path[k].lat, path[k].lon], [p.lat, p.lon]], straight: !g, back: k + 1 === back };
      });
      mapImg = await staticMap({ start: hasStart ? data.start : null, stops: located.map((s) => ({ lat: s.lat, lon: s.lon, label: list.indexOf(s) + 1, done: s.done })), lines }).catch(() => null);
      if (isCancelled()) return null;
    }
    // en-tête
    const dateKey = key.startsWith('d:') ? key.slice(2) : null;
    const dates = [...new Set(list.map((s) => s.date).filter(Boolean))].sort();
    const dayTitle = dateKey ? longDay(dateKey)
      : key.startsWith('g:') ? `Journée ${key.slice(2)}${dates.length === 1 ? ` · ${longDay(dates[0])}` : ''}`
        : 'Toute la tournée';
    const now = new Date();
    const who = state.user?.fullName || '';
    const legTxt = (l, a, b) => (l ? `${kmOf(l.d)} km · ${fmtDuration(l.t)}` : a && b ? `≈ ${km(haversine(a, b))} km` : '—');
    const box = (lbl, val, sub = '') => `<div><small>${lbl}</small><b>${val}</b>${sub ? `<span>${sub}</span>` : ''}</div>`;
    const sum = [
      box('Départ', hasStart || located.length ? fmtMinutes(+P.startTime.slice(0, 2) * 60 + +P.startTime.slice(3)) : '—', hasStart ? esc(data.start.label || 'Point de départ') : 'au premier poste'),
      box('Postes', String(list.length), list.some((s) => s.done) ? `${list.filter((s) => s.done).length} déjà fait(s)` : ''),
      box('Route', tot ? `${kmOf(tot.d)} km · ${fmtDuration(tot.t)}` : straightKm ? `≈ ${km(straightKm)} km` : '—', tot ? (backLeg ? 'retour compris' : '') : "à vol d'oiseau"),
      box('Intervention', onsiteTot ? fmtDuration(onsiteTot * 60) : '—', onsiteTot ? (uniform ? `${mins[0]} min par poste` : 'selon le type de poste') : ''),
      box('Fin estimée', end != null ? `≈ ${fmtMinutes(end)}` : '—', end != null && backLeg ? 'retour au départ' : ''),
    ].join('');
    // tableau
    const rows = [];
    const twoLines = (t) => t.split(' · ').map((x) => `<span>${x}</span>`).join(''); // km, puis temps en dessous
    if (hasStart) rows.push(`<tr class="tps-edge"><td>${icon('home')}</td><td colspan="4" class="tps-h"><b>${fmtMinutes(+P.startTime.slice(0, 2) * 60 + +P.startTime.slice(3))}</b><span>départ</span></td><td colspan="4"><b>Départ</b><span>${esc(data.start.label || '')}</span></td><td></td><td></td></tr>`);
    let prev = hasStart ? data.start : null;
    list.forEach((s, i) => {
      const e = eta.get(s.id);
      const at = e?.arrive ?? null;
      const os = dur(s);
      const leg = hasPos(s) ? legTxt(legBefore.get(s.id), prev, s) : '—';
      if (hasPos(s)) prev = s;
      const late = e && e.late > 5;
      rows.push(`<tr>
        <td class="tps-n"><span class="${s.done ? 'done' : ''}">${i + 1}</span></td>
        <td class="tps-gi">${s.gi ? `<b>${esc(s.gi)}</b>` : '<span>—</span>'}</td>
        <td class="tps-h">${at != null ? `<b>${fmtMinutes(at)}</b>` : '<span>—</span>'}${s.time ? `<em class="${late ? 'late' : ''}">RDV ${esc(s.time.replace(':', ' h '))}${late ? ` · retard ≈ ${e.late} min` : ''}</em>` : ''}${e?.wait >= 5 ? `<em>attente ${e.wait} min</em>` : ''}</td>
        <td class="tps-o">${os ? `<b>${fmtDuration(os * 60)}</b>` : '<span>—</span>'}</td>
        <td class="tps-h">${e?.end != null ? `<b>${fmtMinutes(e.end)}</b>` : '<span>—</span>'}</td>
        <td class="tps-p"><b>${esc(title(s))}</b>${place(s) && place(s) !== title(s) ? `<span>${esc(place(s))}</span>` : ''}${s.note ? `<i>${esc(s.note)}</i>` : ''}${s.moves ? `<i>${esc(moveText(s, fmtDate))}</i>` : ''}${!hasPos(s) ? '<i>Position inconnue : hors calcul des horaires</i>' : ''}</td>
        <td class="tps-t">${s.type ? `<b${typeLabel(s.type).length > 5 ? ' class="long"' : ''}>${esc(typeLabel(s.type))}</b>` : ''}</td>
        <td class="tps-a">${s.serial ? `<span class="mono">${esc(s.serial)}</span>` : ''}</td>
        <td class="tps-c">${s.client ? `<span>${esc(s.client)}</span>` : ''}${s.contact ? `<span>${esc(s.contact)}</span>` : ''}</td>
        <td class="tps-l">${i === 0 && !hasStart ? '' : twoLines(leg)}</td>
        <td class="tps-x"><span class="box">${s.done ? '✓' : ''}</span>${s.report?.status === 'valide' ? `<small>${esc(s.report.doc || 'rapport')}</small>` : ''}</td>
      </tr>`);
    });
    if (backLeg || (data.roundTrip && hasStart && located.length)) rows.push(`<tr class="tps-edge"><td>${icon('home')}</td><td colspan="4" class="tps-h">${end != null ? `<b>≈ ${fmtMinutes(end)}</b><span>arrivée</span>` : ''}</td><td colspan="4"><b>Retour</b><span>${esc(data.start.label || '')}</span></td><td class="tps-l">${twoLines(legTxt(backLeg, located[located.length - 1], data.start))}</td><td></td></tr>`);
    const html = `
      <header class="tps-head">
        <img class="tps-logo" src="/img/dresser-logo.png" alt="Dresser Utility Solutions">
        <div class="tps-title"><small>Feuille de route</small><h1>${esc(dayTitle.charAt(0).toUpperCase() + dayTitle.slice(1))}</h1><span>${esc(name)}</span></div>
        <div class="tps-meta">${who ? `<span>Technicien : <b>${esc(who)}</b></span>` : ''}<span>Imprimée le ${esc(fmtDate(now.toISOString().slice(0, 10)))} à ${fmtMinutes(now.getHours() * 60 + now.getMinutes())}</span></div>
      </header>
      <div class="tps-sum">${sum}</div>
      ${mapImg ? `<img class="tps-map" src="${mapImg.url}" alt="Carte du trajet">` : ''}
      <table class="tps-table">
        <thead><tr><th>N°</th><th>N° GI</th><th>Arrivée</th><th>Temps d'inter.</th><th>Départ</th><th>Poste et adresse</th><th>Type</th><th>N° de série</th><th>Client · contact</th><th>Trajet</th><th>Fait</th></tr></thead>
        <tbody>${rows.join('')}</tbody>
      </table>
      <div class="tps-obs"><b>Observations</b><span></span><span></span><span></span></div>
      <footer class="tps-foot">Horaires estimés : ${roadsOk && known ? "calcul d'itinéraire de l'IGN (Géoplateforme), sans trafic" : "trajets routiers indisponibles au moment de l'impression"}${onsiteTot ? `, ${uniform ? `${mins[0]} min d'intervention par poste` : "durée d'intervention selon le type de poste"}` : ''}${list.some((x) => x.time) ? ", en avance sur un rendez-vous : attente de l'heure prévue" : ''}. Ordre de passage : celui de la liste de la tournée.</footer>`;
    return { html, title: `Feuille de route · ${dayTitle}`, mapMissing: withMap && path.length > 1 && (!mapImg || mapImg.tiles < mapImg.wanted) };
  }
  function showSheet({ html, title: docTitle, mapMissing, label = 'Aperçu de la feuille de route' }) {
    document.querySelector('.tprint')?.remove();
    const w = document.createElement('div');
    w.className = 'tprint';
    w.innerHTML = `<div class="tprint-bar"><b>${esc(label)}</b><span class="grow"></span>
      <button class="btn" data-close>${icon('x')}<span>Fermer</span></button>
      <button class="btn primary" data-print>${icon('printer')}<span>Imprimer</span></button></div>
      <div class="tprint-scroll"><div class="tprint-sheet">${html}</div></div>`;
    document.body.append(w);
    document.body.classList.add('printing-tour');
    const sheet = $('.tprint-sheet', w);
    const fit = () => { sheet.style.zoom = ''; const z = Math.min(1, (w.clientWidth - 16) / sheet.offsetWidth); if (z < 1) sheet.style.zoom = z.toFixed(3); };
    fit();
    const prevTitle = document.title;
    const close = () => {
      w.remove(); document.body.classList.remove('printing-tour'); document.title = prevTitle;
      removeEventListener('keydown', onKey); removeEventListener('resize', fit); removeEventListener('popstate', close); removeEventListener('hashchange', close);
    };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    addEventListener('keydown', onKey); addEventListener('resize', fit); addEventListener('popstate', close); addEventListener('hashchange', close);
    w.addEventListener('click', async (e) => {
      if (e.target.closest('[data-close]')) return close();
      if (!e.target.closest('[data-print]')) return;
      await Promise.all([...w.querySelectorAll('img')].map((i) => (i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; }))));
      document.title = docTitle; // nom proposé pour « Enregistrer en PDF »
      window.print();
      setTimeout(() => { document.title = prevTitle; }, 1000);
    });
    $('[data-print]', w).focus();
    if (mapMissing) toast('Carte incomplète : une partie du fond de plan n’a pas pu être chargée.', 'info', 5000);
  }
  $('#print', main).onclick = () => printDialog();

  // ---------- bilan de la journée ----------
  const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  const repText = (s) => (s.report ? (s.report.status === 'valide' ? `rapport ${(s.report.doc || '#' + s.report.id).replace(/\s+/g, '')}` : s.report.status === 'annule' ? 'rapport annulé' : 'rapport en brouillon') : 'sans rapport');
  const movedTo = (m) => (m.to ? `reportée au ${fmtDate(m.to)}` : 'à reprogrammer');
  const wtyp = (s) => (s.type ? typeLabel(s.type) : '');
  // trajet des postes faits, dans l'ordre de la liste (départ et retour compris si la tournée en a)
  async function doneRoad(list) {
    const start = hasPos(data.start) ? [data.start] : [], located = list.filter(hasPos);
    const path = [...start, ...located, ...(data.roundTrip && start.length && located.length ? start : [])];
    if (path.length < 2) return null;
    try { await fetchPath(path, { isCancelled: () => !main.contains(mapEl) }); } catch { /* sans réseau */ }
    const legs = path.slice(1).map((p, k) => roadLeg(path[k], p));
    return legs.every(Boolean) ? legs.reduce((a, l) => ({ d: a.d + l.d, t: a.t + l.t }), { d: 0, t: 0 }) : null;
  }
  const counts = (r) => ({ ok: r.done.length, ko: r.left.length + r.moved.length, valid: r.done.filter((s) => s.report?.status === 'valide').length, draft: r.done.filter((s) => s.report?.status === 'brouillon').length });
  function reportText(date, r, road) {
    const c = counts(r), line = (s) => `- ${[s.gi, title(s)].filter(Boolean).join(' ')}${wtyp(s) ? ` (${wtyp(s)})` : ''}`;
    return [
      `Bilan du ${longDay(date)}`, `Tournée : ${name}`, state.user?.fullName ? `Technicien : ${state.user.fullName}` : '', '',
      `Faites : ${c.ok} sur ${c.ok + c.ko}`, ...r.done.map((s) => `${line(s)}, ${repText(s)}`),
      ...(c.ko ? ['', `Non faites : ${c.ko}`, ...r.moved.map(({ s, m }) => `${line(s)} : ${m.why ? `${m.why}, ` : ''}${movedTo(m)}`), ...r.left.map((s) => `${line(s)} : non reportée`)] : []),
      '', r.km != null ? `Kilomètres au compteur : ${r.km} km` : road ? `Kilomètres estimés : ${kmOf(road.d)} km` : '', r.note ? `Observations : ${r.note}` : '',
    ].filter((x, i, a) => x !== '' || (i > 0 && a[i - 1] !== '')).join('\n').trim();
  }
  async function reportDialog(day = null) {
    const days = reportDays(data);
    if (!days.length) return;
    const shown = ui.filter.startsWith('d:') ? ui.filter.slice(2) : null;
    const def = [day, shown, today()].find((d) => d && days.includes(d)) || days.filter((d) => d <= today()).pop() || days[0];
    const roads = new Map(); // date -> trajet, null si inconnu
    let cur = def;
    const keep = (w) => { // kilomètres et observations gardés avec la tournée
      const k = $('[name=km]', w).value.trim(), note = $('[name=obs]', w).value.trim().slice(0, 600);
      const v = { ...(/^\d{1,4}$/.test(k) ? { km: +k } : {}), ...(note ? { note } : {}) };
      if (JSON.stringify(v) === JSON.stringify(data.days?.[cur] || {})) return;
      data.days = { ...(data.days || {}), [cur]: v };
      if (!Object.keys(v).length) delete data.days[cur];
      save();
    };
    const li = (s, txt, cls) => `<li><i class="${cls}">${icon(cls === 'ok' ? 'check' : cls === 'mv' ? 'calendar' : 'alert')}</i><span><b>${esc(title(s))}</b>${s.gi ? ` <span class="muted">${esc(s.gi)}</span>` : ''}${wtyp(s) ? ` <span class="tag">${esc(wtyp(s))}</span>` : ''}<small>${esc(txt)}</small></span></li>`;
    const act = await modal({
      title: 'Bilan de la journée', wide: true,
      body: `<div class="stack">
        <label class="field"><span class="lbl">Journée</span><select name="day">${days.map((d) => `<option value="${d}" ${d === def ? 'selected' : ''}>${d === today() ? "Aujourd'hui · " : ''}${esc(jour(d))}</option>`).join('')}</select></label>
        <div class="dr-sum" aria-live="polite"></div>
        <ul class="dr-list"></ul>
        <div class="dr-left" hidden></div>
        <div class="grid-2"><label class="field"><span class="lbl">Kilomètres au compteur</span><input name="km" inputmode="numeric" maxlength="4" placeholder="Facultatif"><small class="help" data-road></small></label></div>
        <label class="field"><span class="lbl">Observations</span><textarea name="obs" rows="2" maxlength="600" placeholder="Facultatif"></textarea></label></div>`,
      actions: [{ label: 'Fermer', onClick: (w) => { keep(w); return 'close'; } }, {
        label: 'Partager le texte', onClick: async (w) => {
          keep(w);
          const text = reportText(cur, dayReport(data, cur), roads.get(cur));
          if (navigator.share && coarse()) { try { await navigator.share({ title: `Bilan du ${fmtDate(cur)}`, text }); return false; } catch (e) { if (e.name === 'AbortError') return false; } }
          try { await navigator.clipboard.writeText(text); toast('Bilan copié : collez-le dans un mail ou un message', 'success', 5000); } catch { throw new Error("Copie impossible sur cet appareil : utilisez l'aperçu avant impression."); }
          return false;
        },
      }, { label: 'Aperçu avant impression', kind: 'primary', onClick: (w) => { keep(w); return 'print'; } }],
      onOpen: (w) => {
        const fill = () => {
          const r = dayReport(data, cur), c = counts(r);
          const box = (n, l, cls = '') => `<div class="${cls}"><b>${n}</b><span>${l}</span></div>`;
          $('.dr-sum', w).innerHTML = box(`${c.ok}<small> / ${c.ok + c.ko}</small>`, 'faites', 'ok') + box(c.ko, `non faite${c.ko > 1 ? 's' : ''}`, c.ko ? 'warn' : '') + box(c.valid, `rapport${c.valid > 1 ? 's' : ''} validé${c.valid > 1 ? 's' : ''}${c.draft ? `, ${c.draft} en brouillon` : ''}`);
          $('.dr-list', w).innerHTML = [...r.done.map((s) => li(s, cap(repText(s)), 'ok')), ...r.moved.map(({ s, m }) => li(s, cap(`${m.why ? `${m.why}, ` : ''}${movedTo(m)}`), 'mv')), ...r.left.map((s) => li(s, 'Non faite', 'ko'))].join('') || '<li class="muted">Aucune intervention ce jour-là.</li>';
          const left = $('.dr-left', w);
          left.hidden = !r.left.length || cur > today();
          left.innerHTML = left.hidden ? '' : `<div class="banner warn">${icon('alert')}<span>${r.left.length > 1 ? `${r.left.length} interventions non faites n'ont` : "1 intervention non faite n'a"} ni motif ni nouvelle date.</span><button class="btn small" data-move>Reporter</button></div>`;
          $('[name=km]', w).value = r.km ?? ''; $('[name=obs]', w).value = r.note;
          const road = $('[data-road]', w), d = cur;
          const say = () => { const x = roads.get(d); road.textContent = x ? `Trajet calculé pour les postes faits : ${kmOf(x.d)} km` : r.done.length ? 'Trajet non calculé (réseau ou position manquante)' : ''; };
          if (roads.has(d) || !r.done.length) { say(); return; }
          road.textContent = 'Calcul du trajet…';
          doneRoad(r.done).then((x) => { roads.set(d, x); if (cur === d && document.body.contains(w)) say(); });
        };
        for (const f of ['km', 'obs']) $(`[name=${f}]`, w).addEventListener('change', () => keep(w));
        $('[name=day]', w).addEventListener('change', (e) => { keep(w); cur = e.target.value; fill(); });
        $('.dr-left', w).addEventListener('click', (e) => { if (e.target.closest('[data-move]')) { keep(w); $('[data-close]', w).click(); postponeDialog(dayReport(data, cur).left).then(() => main.contains(mapEl) && reportDialog(cur)); } });
        fill();
      },
    });
    if (act === 'print') showSheet(reportSheet(cur, dayReport(data, cur), roads.get(cur)));
  }
  function reportSheet(date, r, road) {
    const c = counts(r), now = new Date(), who = state.user?.fullName || '';
    const box = (lbl, val, sub = '') => `<div><small>${lbl}</small><b>${val}</b>${sub ? `<span>${sub}</span>` : ''}</div>`;
    const row = (s, i, state, detail) => `<tr><td class="tps-n"><span class="${s.done ? 'done' : ''}">${i + 1}</span></td><td class="tps-gi">${s.gi ? `<b>${esc(s.gi)}</b>` : '<span>—</span>'}</td>
      <td class="tps-p"><b>${esc(title(s))}</b>${place(s) && place(s) !== title(s) ? `<span>${esc(place(s))}</span>` : ''}</td><td class="tps-t">${wtyp(s) ? `<b${wtyp(s).length > 5 ? ' class="long"' : ''}>${esc(wtyp(s))}</b>` : ''}</td>
      <td class="tps-a">${s.serial ? `<span class="mono">${esc(s.serial)}</span>` : ''}</td><td class="tps-s"><b>${state}</b></td><td>${esc(detail)}</td></tr>`;
    const rows = [...r.done.map((s) => [s, 'Faite', cap(repText(s))]), ...r.moved.map(({ s, m }) => [s, 'Reportée', cap(`${m.why ? `${m.why}, ` : ''}${m.to ? `au ${fmtDate(m.to)}` : 'à reprogrammer'}`)]), ...r.left.map((s) => [s, 'Non faite', ''])];
    const html = `
      <header class="tps-head">
        <img class="tps-logo" src="/img/dresser-logo.png" alt="Dresser Utility Solutions">
        <div class="tps-title"><small>Bilan de la journée</small><h1>${esc(cap(longDay(date)))}</h1><span>${esc(name)}</span></div>
        <div class="tps-meta">${who ? `<span>Technicien : <b>${esc(who)}</b></span>` : ''}<span>Imprimé le ${esc(fmtDate(today()))} à ${fmtMinutes(now.getHours() * 60 + now.getMinutes())}</span></div>
      </header>
      <div class="tps-sum">${box('Prévues', String(c.ok + c.ko)) + box('Faites', String(c.ok)) + box('Non faites', String(c.ko), r.moved.length ? `dont ${r.moved.length} reportée(s)` : '')
        + box('Rapports validés', String(c.valid), c.draft ? `${c.draft} en brouillon` : '') + box('Kilomètres', r.km != null ? `${r.km} km` : road ? `≈ ${kmOf(road.d)} km` : '—', r.km != null ? 'relevés au compteur' : road ? 'trajet calculé, postes faits' : '')}</div>
      <table class="tps-table tps-day"><thead><tr><th>N°</th><th>N° GI</th><th>Poste et adresse</th><th>Type</th><th>N° de série</th><th>État</th><th>Rapport ou motif</th></tr></thead>
        <tbody>${rows.map(([s, state, detail], i) => row(s, i, state, detail)).join('')}</tbody></table>
      <div class="tps-obs"><b>Observations</b>${r.note ? `<p>${esc(r.note)}</p>` : '<span></span><span></span><span></span>'}</div>
      <footer class="tps-foot">${r.km == null && road ? "Kilomètres : calcul d'itinéraire de l'IGN (Géoplateforme), pas un relevé du compteur. " : ''}Report-dresser</footer>`;
    return { html, title: `Bilan du ${fmtDate(date)}`.replace(/\//g, '-'), label: 'Aperçu du bilan' };
  }

  // ---------- autres actions ----------
  $('#more', main).onclick = async () => {
    const act = await menu(name, [
      { act: 'rename', icon: 'edit', label: 'Renommer la tournée' },
      { act: 'print', icon: 'printer', label: "Imprimer la feuille de route d'une journée" },
      reportDays(data).length > 0 && { act: 'report', icon: 'list', label: 'Bilan de la journée', help: 'Faites, non faites, kilomètres ; à imprimer ou à partager' },
      { act: 'csv', icon: 'download', label: "Exporter l'ordre affiché (CSV)", help: 'Lisible par Excel' },
      { act: 'file', icon: 'history', label: "Revenir à l'ordre du fichier", help: 'Annule les ordres proposés et les journées' },
      S().some((s) => s.geo === 'none' || s.geo === 'pending') && { act: 'regeo', icon: 'map', label: 'Rechercher à nouveau les adresses introuvables' },
      { act: 'delete', icon: 'trash', label: 'Supprimer la tournée', danger: true },
    ]);
    if (act === 'rename') {
      const v = await modal({ title: 'Renommer la tournée', body: `<label class="field"><span class="lbl">Nom</span><input name="n" maxlength="120" value="${esc(name)}"></label>`,
        actions: [{ label: 'Annuler', value: null }, { label: 'Enregistrer', kind: 'primary', onClick: (w) => $('[name=n]', w).value.trim() || false }] });
      if (v) { name = v; changed(); }
    } else if (act === 'print') printDialog();
    else if (act === 'report') reportDialog();
    else if (act === 'csv') exportCsv();
    else if (act === 'file') {
      ui.undo = { order: S().map((s) => s.id), days: new Map(S().map((s) => [s.id, s.day ?? null])) };
      data.stops.sort((a, b) => (+a.id.slice(1) || 0) - (+b.id.slice(1) || 0));
      for (const s of data.stops) s.day = null;
      ui.filter = 'all';
      changed({ fit: true });
    } else if (act === 'regeo') {
      for (const s of S()) if (s.geo === 'none') s.geo = 'pending';
      geocodePending();
    } else if (act === 'delete') {
      if (await deleteTour(id, name)) { unsaved = false; toast('Tournée supprimée', 'success'); navigate('/tournees'); }
    }
  };

  function exportCsv() {
    const cols = [['Ordre', (s, i) => i + 1], ['Journée', (s) => s.day || ''], ['Date', (s) => (s.date ? fmtDate(s.date) : s.dateText || '')], ['Heure de RDV', (s) => s.time], ['N° GI', (s) => s.gi], ['Durée (min)', (s) => dur(s)],
      ['Poste / site', (s) => s.site], ['Adresse', (s) => s.address], ['Code postal', (s) => s.postcode], ['Commune', (s) => s.city],
      ['N° de série', (s) => s.serial], ['Type', (s) => s.type], ['Client', (s) => s.client], ['Contact', (s) => s.contact], ['Remarque', (s) => s.note], ['Reportée', (s) => moveText(s, fmtDate).replace(/^Reportée ?/, '')],
      ['Latitude', (s) => (hasPos(s) ? String(s.lat).replace('.', ',') : '')], ['Longitude', (s) => (hasPos(s) ? String(s.lon).replace('.', ',') : '')],
      ['Fait', (s) => (s.done ? 'OUI' : '')], ['Rapport', (s) => (s.report ? `${s.report.doc || '#' + s.report.id} (${s.report.status === 'valide' ? 'validé' : s.report.status === 'annule' ? 'annulé' : 'brouillon'})` : '')], ['Trajet depuis le point précédent (km)', (s) => legOf(s, 'd')], ['Trajet (min)', (s) => legOf(s, 't')]];
    const vis = visible(), path = pathOf(vis);
    const legOf = (s, k) => {
      const j = path.indexOf(s);
      const l = j > 0 ? roadLeg(path[j - 1], s) : null;
      return !l ? '' : k === 'd' ? String(Math.round(l.d / 100) / 10).replace('.', ',') : Math.round(l.t / 60);
    };
    const cell = (v) => { const x = String(v ?? ''); return /[;"\n\r]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x; };
    const lines = [cols.map((c) => c[0]).join(';'), ...vis.map((s, i) => cols.map((c) => cell(c[1](s, i))).join(';'))];
    download(new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }), `${name.replace(/[^\w\- ]+/g, '_').slice(0, 60) || 'tournee'}.csv`);
  }

  // ---------- placement des adresses sur la carte ----------
  async function geocodePending() {
    const pending = S().filter((s) => s.geo === 'pending');
    if (!pending.length || ui.geocoding) return;
    ui.geocoding = true;
    const banner = $('#geo-banner', main);
    const gone = () => !main.contains(mapEl);
    banner.innerHTML = `<div class="banner info">${icon('map')}<span>Placement des postes sur la carte… <b id="geo-n">0</b> / ${pending.length}</span><span class="tour-prog wide"><i id="geo-bar"></i></span></div>`;
    let lastSave = 0;
    try {
      await geocodeAll(pending, (n, total) => {
        const b = $('#geo-n', main); if (b) b.textContent = n;
        const bar = $('#geo-bar', main); if (bar) bar.style.width = `${Math.round((100 * n) / total)}%`;
        if (n - lastSave >= 15) { lastSave = n; save(); draw(); }
      }, gone);
      if (gone()) { save(); return; }
      const bad = S().filter((s) => s.geo === 'none').length, approx = S().filter((s) => s.geo === 'approx').length;
      banner.innerHTML = bad || approx ? `<div class="banner warn">${icon('alert')}<span>${bad ? `${bad} adresse${bad > 1 ? 's' : ''} introuvable${bad > 1 ? 's' : ''}` : ''}${bad && approx ? ' et ' : ''}${approx ? `${approx} position${approx > 1 ? 's' : ''} approximative${approx > 1 ? 's' : ''}` : ''} : vérifiez-les avec le filtre « À vérifier sur la carte ».</span><button class="btn small" id="see-chk">Voir</button></div>` : '';
      $('#see-chk', main)?.addEventListener('click', () => { ui.filter = 'chk'; draw({ fit: true }); });
    } catch (e) {
      banner.innerHTML = `<div class="banner error">${icon('alert')}<span>${esc(e instanceof OfflineError ? e.message : 'Placement interrompu : ' + e.message)}</span><button class="btn small" id="geo-retry">Reprendre</button></div>`;
      $('#geo-retry', main)?.addEventListener('click', () => geocodePending());
    } finally {
      ui.geocoding = false;
      if (!gone()) { save(); draw({ fit: true }); }
    }
  }

  draw({ fit: true });
  setTimeout(() => map?.invalidateSize(), 50);
  geocodePending();
}
