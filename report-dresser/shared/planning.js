// Programmation annuelle : répartit les interventions d'un fichier (souvent celui de l'année)
// entre les techniciens, puis jour par jour. Fonctions pures, utilisées par l'interface et les tests.
//
// Méthode (heuristique, résultat reproductible) :
//  1. chaque intervention reçoit une fenêtre de dates selon la date du fichier (échéance à ne pas
//     dépasser, date souhaitée ± tolérance, ou date fixe / rendez-vous) ;
//  2. répartition entre techniciens : une intervention va au technicien dont le secteur (liste de
//     départements) la contient ; hors de tout secteur, à ceux qui n'ont pas de secteur. S'il y a
//     plusieurs possibilités : le plus proche de son point de départ, un autre seulement s'il est
//     saturé — ou, au choix, la charge est équilibrée selon les jours travaillés de chacun (jours
//     fériés et absences exclus) ;
//  3. pour chaque technicien, jour après jour : d'abord les interventions dont c'est le dernier jour
//     possible, puis un premier poste (le plus urgent) et ses voisins, dans la limite de la journée
//     de travail ; en mode « réparti », la charge est lissée sur toute la période ;
//  4. ce qui n'a pas pu être placé est proposé aux autres techniciens (du secteur, ou tous si
//     l'entraide entre secteurs est permise), sinon signalé.
// Les temps de trajet sont estimés à vol d'oiseau (× détour, vitesse moyenne) : l'ordre exact et
// les temps par la route sont calculés ensuite dans la tournée de chaque technicien.
import { hasPos, onsiteOf, typeKey, parseDate } from './tour.js';
import { deptOf, cleanDepts, DEPT_NAMES } from './departements.js';

const DAY = 864e5;
export const dayNum = (iso) => Math.round(Date.parse(iso + 'T00:00:00Z') / DAY);
export const isoOf = (n) => new Date(n * DAY).toISOString().slice(0, 10);
export const weekday = (n) => (((n + 4) % 7) + 7) % 7; // 0 = dimanche … 6 = samedi (comme getDay)

// dimanche de Pâques (calendrier grégorien, méthode de Meeus / Jones / Butcher)
export function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return dayNum(`${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`);
}

// jours fériés en France (métropole, hors jours propres à l'Alsace-Moselle) : 11 jours
export function holidaysFR(y) {
  const p = easter(y);
  const fixed = ['01-01', '05-01', '05-08', '07-14', '08-15', '11-01', '11-11', '12-25'].map((md) => dayNum(`${y}-${md}`));
  return [...fixed, p + 1, p + 39, p + 50].sort((a, b) => a - b); // lundi de Pâques, Ascension, lundi de Pentecôte
}

export const isDayOff = (iso) => { const n = dayNum(iso), w = weekday(n); return w === 0 || w === 6 || holidaysFR(+iso.slice(0, 4)).includes(n); };
// premier jour ouvré après une date (du lundi au vendredi, hors jours fériés)
export function nextWorkday(iso) {
  let n = dayNum(iso) + 1;
  while (isDayOff(isoOf(n))) n++;
  return isoOf(n);
}

// « 12/07/2027-06/08/2027 ; 24/12/2027 » -> [{ from, to }] (dates AAAA-MM-JJ) et morceaux illisibles
export function parseAbsences(txt) {
  const ranges = [], bad = [];
  for (const part of String(txt ?? '').split(/[;\n,]+/).map((s) => s.trim()).filter(Boolean)) {
    const toks = part.match(/\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/.]\d{1,2}[/.]\d{2,4}/g) || [];
    const ds = toks.map(parseDate);
    if (!toks.length || toks.length > 2 || ds.some((x) => !x)) { bad.push(part); continue; }
    const [a, b = a] = ds;
    ranges.push(a <= b ? { from: a, to: b } : { from: b, to: a });
  }
  return { ranges, bad };
}

// technicien désigné dans le fichier (colonne « Technicien ») -> rang dans la liste, ou -1
export function techIndex(name, techs) {
  const k = typeKey(name);
  if (k.length < 2) return -1;
  const i = techs.findIndex((t) => typeKey(t.name) === k || (t.code && typeKey(t.code) === k));
  if (i >= 0 || k.length < 3) return i;
  const cand = techs.map((t, j) => [j, typeKey(t.name)]).filter(([, n]) => n && (n.includes(k) || k.includes(n)));
  return cand.length === 1 ? cand[0][0] : -1;
}

export const PLAN_DEFAULTS = {
  dateMode: 'deadline', // deadline : à faire au plus tard à la date ; target : date souhaitée ± tolérance ; fixed : à la date
  before: 30, // deadline : nombre de jours avant l'échéance où l'intervention peut être faite
  tolerance: 15, // target : ± jours autour de la date souhaitée
  holidays: true, // jours fériés non travaillés
  spread: true, // true : charge lissée sur la période ; false : journées pleines, au plus tôt
  balance: false, // false : par secteur (le plus proche, sauf technicien saturé) ; true : charge équilibrée
  help: false, // true : un technicien d'un autre secteur peut aider si celui du secteur est absent ou complet
  maxPerDay: 0, // nombre maximum d'interventions par jour (0 : pas de limite)
  onsite: 45, onsiteByType: {}, // durée sur place par défaut et par type (minutes)
  // estimation des trajets : km à vol d'oiseau × détour ; les 20 premiers km à « speed », au-delà à « speedFar »
  // (voie rapide, autoroute) : un poste à 150 km n'est pas à 4 h de route
  speed: 50, speedFar: 90, detour: 1.3,
  roundTrip: true, // retour au point de départ en fin de journée
};

const lastLE = (arr, x) => { let lo = 0, hi = arr.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (arr[m] <= x) { r = m; lo = m + 1; } else hi = m - 1; } return r; };

/**
 * stops : arrêts de tournée ({ id, lat, lon, date, time, duration, type, tech? })
 * techs : [{ name, code?, base: { lat, lon }, depts?: ['21', '71'], days: [1..5], minutes: 480, off: [{ from, to }] }]
 * rules : PLAN_DEFAULTS + { from: 'AAAA-MM-JJ', to: 'AAAA-MM-JJ' }
 * -> { techs: [{ days: [{ date, ids, minutes, km }], count, minutes, km, workdays }], byId, unplanned, late, unknownTechs }
 */
// premier et dernier jour d'un mois « AAAA-MM »
export function monthSpan(ym) {
  const [y, m] = ym.split('-').map(Number);
  return [dayNum(`${ym}-01`), dayNum(new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10))];
}

export function planYear(stops, techs, rules = {}) {
  const R = { ...PLAN_DEFAULTS, ...rules };
  const from = dayNum(R.from), to = dayNum(R.to);
  if (!Number.isFinite(from) || !Number.isFinite(to) || to < from) throw new Error('Période invalide.');
  const hol = new Set();
  if (R.holidays) for (let y = +R.from.slice(0, 4); y <= +R.to.slice(0, 4); y++) for (const d of holidaysFR(y)) hol.add(d);

  // projection plane (km) autour de la latitude moyenne : assez précise à l'échelle d'une région
  const pts = [...techs.map((t) => t.base).filter(hasPos), ...stops.filter(hasPos)];
  const lat0 = pts.length ? pts.reduce((s, p) => s + p.lat, 0) / pts.length : 46.5;
  const kx = 111.32 * Math.cos((lat0 * Math.PI) / 180), ky = 110.57;
  const XY = (p) => [p.lon * kx, p.lat * ky];
  const km = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  // minutes de trajet : distance par la route estimée, vitesse plus élevée au-delà des 20 premiers km
  const vNear = Math.max(10, +R.speed || 50), vFar = Math.max(vNear, +R.speedFar || 90);
  const tt = (a, b) => { const D = km(a, b) * R.detour; return (D <= 20 ? D / vNear : 20 / vNear + (D - 20) / vFar) * 60; };

  const T = techs.map((t) => {
    const off = (t.off || []).map((r) => [dayNum(r.from), dayNum(r.to)]);
    const wd = Array.isArray(t.days) && t.days.length ? t.days : [1, 2, 3, 4, 5];
    const days = [];
    if (hasPos(t.base)) for (let d = from; d <= to; d++) if (wd.includes(weekday(d)) && !hol.has(d) && !off.some(([a, b]) => d >= a && d <= b)) days.push(d);
    return { xy: hasPos(t.base) ? XY(t.base) : null, days, cap: Math.max(60, Math.min(720, Math.round(+t.minutes) || 480)), routes: new Map() };
  });
  const K = T.length;
  // secteurs : département -> techniciens ; ceux sans secteur couvrent le reste
  const sectors = techs.map((t) => new Set(cleanDepts(t.depts)));
  const free = sectors.flatMap((x, k) => (x.size ? [] : [k]));
  const hasSectors = free.length < K;
  const sectorTechs = (dept) => {
    if (!hasSectors || !dept) return null; // pas de secteur, ou département inconnu : tout le monde
    const own = sectors.flatMap((x, k) => (x.has(dept) ? [k] : []));
    return own.length ? own : free;
  };

  // ---------- interventions : position, durée, fenêtre de dates ----------
  const S = [], unplanned = [], late = [], unknownTechs = new Set();
  const durPlan = { onsite: R.onsite, onsiteByType: R.onsiteByType || {} };
  for (const s of stops) {
    if (!hasPos(s)) { unplanned.push({ id: s.id, reason: 'adresse non placée sur la carte' }); continue; }
    const d = s.date ? dayNum(s.date) : null;
    let e = from, l = to, fixed = false, isLate = false;
    const mo = !s.date && /^\d{4}-\d{2}$/.test(s.month || '') ? monthSpan(s.month) : null;
    if (mo) {
      // échéance au mois (« 03/2027 ») : dans le mois, ou avant selon les règles
      const [m0, m1] = mo;
      if (R.dateMode === 'fixed') { e = m0; l = m1; }
      else if (R.dateMode === 'target') { e = m0 - R.tolerance; l = m1 + R.tolerance; }
      else if (m1 < from) { isLate = true; e = from; l = from + 6; }
      else { e = Math.min(m0, m1 - R.before); l = m1; }
    } else if (d !== null) {
      if (R.dateMode === 'fixed' || s.time) { e = l = d; fixed = true; }
      else if (R.dateMode === 'target') { e = d - R.tolerance; l = d + R.tolerance; }
      else if (d < from) { isLate = true; e = from; l = from + 6; } // en retard : dans la première semaine si possible
      else { e = d - R.before; l = d; }
    }
    e = Math.max(e, from); l = Math.min(l, to);
    if (e > l) { unplanned.push({ id: s.id, reason: fixed ? 'date en dehors de la période' : 'fenêtre de dates en dehors de la période' }); continue; }
    let forced = -1;
    if (s.tech) { forced = techIndex(s.tech, techs); if (forced < 0) unknownTechs.add(String(s.tech).slice(0, 80)); }
    const xy = XY(s), dept = hasSectors ? deptOf(s) : '', own = forced >= 0 ? [forced] : sectorTechs(dept);
    if (own && !own.length && !R.help) { unplanned.push({ id: s.id, reason: `aucun technicien pour ce secteur : ${DEPT_NAMES.get(dept)} (${dept})`, dept }); continue; }
    // en retard : au plus tôt (priorité jusqu'à l), sinon plus tard dans la période plutôt que pas du tout (lx)
    S.push({ id: s.id, xy, on: onsiteOf(s, durPlan), e, l, lx: isLate ? to : l, fixed, late: isLate, forced, own, tech: -1, B: T.map((t) => (t.xy ? tt(t.xy, xy) : Infinity)) });
  }
  // techniciens possibles : ceux qui travaillent au moins un jour dans la fenêtre
  const worksIn = (k, i) => { const j = lastLE(T[k].days, S[i].lx); return j >= 0 && T[k].days[j] >= S[i].e; };
  const all = T.map((_, k) => k);
  const helpers = (i) => (R.help && S[i].forced < 0 ? all.filter((k) => worksIn(k, i)) : []); // entraide entre secteurs
  const whoWorks = (i) => { const ks = (S[i].own || all).filter((k) => worksIn(k, i)); return ks.length ? ks : helpers(i); };
  const eligible = S.map((_, i) => whoWorks(i));
  // aucun jour travaillé possible jusqu'à l'échéance (début de période, jours fériés, absences) :
  // au plus tôt après l'échéance, signalée en retard (date imposée : laissée de côté)
  S.forEach((x, i) => {
    if (eligible[i].length || x.fixed || x.late || x.l >= to) return;
    const e2 = Math.max(from, x.l + 1);
    Object.assign(x, { e: e2, l: Math.min(to, e2 + 6), lx: to, late: true });
    eligible[i] = whoWorks(i);
  });
  const cut = new Set();
  S.forEach((x, i) => {
    if (eligible[i].length) return;
    const names = (x.own || []).map((k) => techs[k].name);
    const who = names.length === 1 ? `${names[0]} ne travaille pas` : names.length ? `aucun technicien du secteur (${names.join(', ')}) ne travaille` : 'aucun technicien ne travaille';
    unplanned.push({ id: x.id, reason: x.fixed ? `${who} ce jour-là` : `${who} dans la fenêtre de dates` });
    cut.add(i);
  });
  const todo = S.map((_, i) => i).filter((i) => !cut.has(i));

  // ---------- 1. répartition entre techniciens ----------
  // charge estimée d'une intervention pour un technicien : durée sur place + part du trajet
  // (≈ un aller-retour partagé entre 3 interventions) — sert seulement à équilibrer
  const w = (i, k) => S[i].on + (S[i].B[k] * 2) / 3;
  const capK = T.map((t) => t.days.length * t.cap);
  const capTot = capK.reduce((a, b) => a + b, 0) || 1;
  const totalW = todo.reduce((s, i) => s + Math.min(...eligible[i].map((k) => w(i, k))), 0);
  // par secteur : chacun jusqu'à 85 % de son temps de travail ; équilibré : part proportionnelle à ses jours
  const target = R.balance ? capK.map((c) => ((totalW * c) / capTot) * 1.05) : capK.map((c) => c * 0.85);
  const load = new Array(K).fill(0);
  const order = todo.map((i) => {
    const ws = eligible[i].map((k) => w(i, k)).sort((a, b) => a - b);
    return [i, ws.length > 1 ? ws[1] - ws[0] : Infinity];
  }).sort((a, b) => b[1] - a[1] || S[a[0]].l - S[b[0]].l);
  for (const [i] of order) {
    const ks = [...eligible[i]].sort((a, b) => w(i, a) - w(i, b));
    const k = ks.find((kk) => load[kk] + w(i, kk) <= target[kk]) ?? ks.reduce((b, kk) => ((target[kk] - load[kk]) > (target[b] - load[b]) ? kk : b), ks[0]);
    S[i].tech = k; load[k] += w(i, k);
  }
  // améliorations : une intervention passe chez un technicien plus proche qui a de la place
  for (let pass = 0; pass < 3; pass++) {
    let moved = 0;
    for (const i of todo) {
      const k = S[i].tech;
      for (const j of eligible[i]) {
        if (j === k || S[i].B[j] >= S[i].B[k] || load[j] + w(i, j) > target[j]) continue;
        load[k] -= w(i, k); load[j] += w(i, j); S[i].tech = j; moved++;
        break;
      }
    }
    if (!moved) break;
  }

  // ---------- 2. jour par jour, pour chaque technicien ----------
  function insertion(seq, i, k) {
    const base = T[k].xy, p = S[i].xy;
    let best = Infinity, pos = 0;
    for (let q = 0; q <= seq.length; q++) {
      const a = q === 0 ? base : S[seq[q - 1]].xy;
      const b = q === seq.length ? (R.roundTrip ? base : null) : S[seq[q]].xy;
      const c = tt(a, p) + (b ? tt(p, b) - tt(a, b) : 0);
      if (c < best) { best = c; pos = q; }
    }
    return { cost: best, pos };
  }
  const fits = (r, i, cost, cap) => r.load + cost + S[i].on <= cap + 1e-9 && (!R.maxPerDay || r.seq.length < R.maxPerDay);
  const add = (r, i, ins) => { r.seq.splice(ins.pos, 0, i); r.load += ins.cost + S[i].on; };

  function scheduleTech(k, ids, total, spread) {
    const t = T[k], routes = new Map(), left = new Set(ids), overflow = [];
    // dernier jour possible ; en retard : le premier jour travaillé (au plus tôt)
    const lastChance = new Map(ids.map((i) => [i, S[i].late ? t.days[lastLE(t.days, S[i].e - 1) + 1] : t.days[lastLE(t.days, S[i].l)]]));
    // charge lissée : journées bien remplies (≈ 85 % de la journée), régulièrement espacées sur la période
    const nDays = Math.max(1, Math.ceil(total / (0.85 * t.cap)));
    const perDay = total / nDays;
    let done = 0;
    t.days.forEach((d, j) => {
      if (!left.size) return;
      const pool = [];
      for (const i of left) if (S[i].e <= d && d <= S[i].l) pool.push(i);
      if (!pool.length) return;
      const r = { seq: [], load: 0 };
      // A. dernier jour possible : à placer aujourd'hui
      //    (celles qui peuvent encore être faites avant l'échéance passent avant celles déjà en retard)
      for (const i of pool.filter((x) => lastChance.get(x) === d).sort((a, b) => S[a].late - S[b].late || S[b].on - S[a].on)) {
        const ins = insertion(r.seq, i, k);
        if (fits(r, i, ins.cost, t.cap)) add(r, i, ins); else overflow.push(i);
        left.delete(i);
      }
      // B. journée de tournée : tous les jours (journées pleines) ou quand la part de la période
      //    écoulée le demande (charge lissée) ; un déplacement déjà prévu est complété par les voisins
      const cap = t.cap;
      const tourDay = !spread || (total * (j + 1)) / t.days.length + perDay / 2 - done >= perDay * 0.9;
      if (!r.seq.length && tourDay) {
        let seed = -1, best = Infinity;
        for (const i of pool) {
          if (!left.has(i)) continue;
          const v = lastChance.get(i) - d - 0.001 * S[i].B[k]; // le plus urgent ; à égalité, le plus loin
          if (v < best) { best = v; seed = i; }
        }
        if (seed >= 0) {
          const ins = insertion(r.seq, seed, k);
          if (fits(r, seed, ins.cost, t.cap)) { add(r, seed, ins); left.delete(seed); }
        }
      }
      while (r.seq.length) {
        let bi = -1, bc = Infinity, bins = null;
        for (const i of pool) {
          if (!left.has(i)) continue;
          const ins = insertion(r.seq, i, k);
          if (ins.cost > 2 * S[i].B[k] + 10 || !fits(r, i, ins.cost, cap)) continue; // jamais pire qu'un aller-retour dédié
          if (ins.cost < bc) { bc = ins.cost; bi = i; bins = ins; }
        }
        if (bi < 0) break;
        add(r, bi, bins); left.delete(bi);
      }
      if (r.seq.length) { routes.set(d, r); done += r.load; }
    });
    return { routes, overflow: [...overflow, ...left] };
  }

  for (let k = 0; k < K; k++) {
    const ids = todo.filter((i) => S[i].tech === k);
    if (!ids.length) continue;
    const dense = scheduleTech(k, ids, 0, false);
    let res = dense;
    if (R.spread) {
      let total = [...dense.routes.values()].reduce((s, r) => s + r.load, 0) * 1.1;
      let bestRes = null;
      for (let it = 0; it < 8; it++) {
        const x = scheduleTech(k, ids, total, true);
        if (!bestRes || x.overflow.length < bestRes.overflow.length) bestRes = x;
        if (x.overflow.length <= dense.overflow.length) break;
        total *= 1.15;
      }
      res = bestRes;
    }
    T[k].routes = res.routes;
    for (const i of res.overflow) S[i].tech = -1;
  }

  // ---------- 3. ce qui reste : n'importe quel technicien, n'importe quel jour de la fenêtre ----------
  const placed = new Map(); // i -> [k, d]
  T.forEach((t, k) => { for (const [d, r] of t.routes) for (const i of r.seq) placed.set(i, [k, d]); });
  const rest = todo.filter((i) => !placed.has(i)).sort((a, b) => S[a].l - S[b].l);
  for (const i of rest) {
    let best = null;
    const tryTechs = (ks) => {
      for (const k of ks) {
        const t = T[k];
        for (let j = Math.max(0, lastLE(t.days, S[i].e - 1) + 1); j < t.days.length && t.days[j] <= S[i].lx; j++) {
          const d = t.days[j], r = t.routes.get(d) || { seq: [], load: 0 };
          const ins = insertion(r.seq, i, k);
          if (!fits(r, i, ins.cost, t.cap)) continue;
          // en retard : le jour le plus proche d'abord ; sinon le moins de détour
          if (!best || (S[i].late ? d < best.d || (d === best.d && ins.cost < best.ins.cost) : ins.cost < best.ins.cost)) best = { k, d, r, ins };
        }
      }
    };
    tryTechs(eligible[i]);
    if (!best) tryTechs(helpers(i));
    if (!best) {
      // même seule dans une journée (aller-retour compris), l'intervention ne tient pas
      const tooFar = eligible[i].every((k) => S[i].B[k] * (R.roundTrip ? 2 : 1) + S[i].on > T[k].cap);
      unplanned.push({ id: S[i].id, reason: tooFar ? 'trop loin du point de départ : ne tient pas dans une journée de travail (trajet compris)' : S[i].fixed ? 'journée déjà complète à cette date' : 'journées déjà complètes dans la fenêtre de dates' });
      continue;
    }
    add(best.r, i, best.ins);
    T[best.k].routes.set(best.d, best.r);
    placed.set(i, [best.k, best.d]);
  }

  // ---------- résultat ----------
  const byId = {};
  const out = T.map((t, k) => {
    const days = [...t.routes.entries()].sort((a, b) => a[0] - b[0]).map(([d, r]) => {
      const pts2 = [t.xy, ...r.seq.map((i) => S[i].xy), ...(R.roundTrip ? [t.xy] : [])];
      let dist = 0;
      for (let q = 1; q < pts2.length; q++) dist += km(pts2[q - 1], pts2[q]);
      const date = isoOf(d);
      r.seq.forEach((i, o) => { byId[S[i].id] = { tech: k, date, order: o + 1 }; });
      return { date, ids: r.seq.map((i) => S[i].id), minutes: Math.round(r.load), km: Math.round(dist * R.detour) };
    });
    return {
      days, workdays: t.days.length,
      count: days.reduce((s, x) => s + x.ids.length, 0),
      minutes: days.reduce((s, x) => s + x.minutes, 0),
      km: days.reduce((s, x) => s + x.km, 0),
    };
  });
  for (const x of S) if (x.late && byId[x.id]) late.push(x.id);
  return { techs: out, byId, unplanned, late, unknownTechs: [...unknownTechs] };
}
