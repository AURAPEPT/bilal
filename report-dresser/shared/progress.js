// Suivi des tournées : bilan d'une journée, avancement de l'année, arrêts préparés depuis les échéances.
// Fonctions pures, utilisées par le serveur et par l'interface.
import { typeGroup, typeLabel } from './tour.js';

const isoDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

// ---------- bilan d'une journée ----------
// Une intervention compte pour sa date prévue ; sans date, pour le jour où elle a été cochée « fait ».
export const dayOf = (s) => s.date || (s.done ? s.doneAt : null) || null;
// { done, left, moved: [{ s, m }], km, note } : faites, non faites, reportées à un autre jour
export function dayReport(data, date) {
  const stops = data?.stops || [];
  const here = stops.filter((s) => dayOf(s) === date);
  const moved = stops.filter((s) => dayOf(s) !== date && s.moves?.some((m) => m.from === date))
    .map((s) => ({ s, m: s.moves.filter((m) => m.from === date).pop() }));
  const saved = data?.days?.[date] || {};
  return { done: here.filter((s) => s.done), left: here.filter((s) => !s.done), moved, km: saved.km ?? null, note: saved.note || '' };
}
// journées pour lesquelles un bilan a un sens, de la plus ancienne à la plus récente
export function reportDays(data) {
  const days = new Set();
  for (const s of data?.stops || []) { if (dayOf(s)) days.add(dayOf(s)); for (const m of s.moves || []) if (m.from) days.add(m.from); }
  return [...days].sort();
}

// ---------- avancement de l'année ----------
const name = (s) => s.site || s.address || [s.postcode, s.city].filter(Boolean).join(' ') || s.gi || 'Intervention';
const yearDay = (s) => s.date || (s.done ? s.doneAt : null) || s.due || null; // jour qui classe l'intervention dans un mois
const empty = () => ({ done: 0, late: 0, todo: 0 });
// « Planning 04/01/2027 – 31/12/2027 · Jean Dupont » : la tournée est celle du technicien nommé à la fin
export function techOf(t) {
  if (t.data?.source?.sheet === 'Planification') { const k = t.name.lastIndexOf(' · '); if (k > 0) return t.name.slice(k + 3).trim() || t.owner || ''; }
  return t.owner || '';
}
// tours : [{ id, name, owner, data }]. Faite ; en retard (date passée, ou échéance passée sans date) ; à faire.
export function yearProgress(tours, year, today) {
  const y = String(year), years = new Set([y]), out = [], late = [], keysOf = new Map();
  for (const t of tours) {
    const r = { id: t.id, name: t.name, tech: techOf(t), total: 0, ...empty(), undated: 0, afterDue: 0, months: Array.from({ length: 12 }, empty), types: {} };
    const keys = new Set();
    for (const s of t.data?.stops || []) {
      const d = yearDay(s);
      if (!d) { if (!s.done) r.undated++; continue; }
      years.add(d.slice(0, 4));
      if (d.slice(0, 4) !== y) continue;
      const st = s.done ? 'done' : d < today ? 'late' : 'todo';
      r.total++; r[st]++; r.months[+d.slice(5, 7) - 1][st]++;
      const ty = typeLabel(s.type) || 'Sans type', by = (r.types[ty] ||= { total: 0, done: 0 });
      by.total++; if (s.done) by.done++;
      if (!s.done && s.date && s.due && s.date > s.due) r.afterDue++;
      if (st === 'late') late.push({ tour: t.id, id: s.id, gi: s.gi || '', name: name(s), city: s.city || '', date: s.date || null, due: s.due || null, type: typeLabel(s.type), tech: r.tech });
      const key = s.gi ? `g${s.gi}` : s.serial ? `s${s.serial}|${typeGroup(s.type)}` : '';
      if (key) keys.add(key);
    }
    if (r.total || r.undated) { out.push(r); keysOf.set(t.id, keys); }
  }
  // même liste présente deux fois (fichier importé puis planifié) : à signaler, sinon tout compte double
  const overlaps = [];
  for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) {
    const a = keysOf.get(out[i].id), b = keysOf.get(out[j].id);
    let n = 0;
    for (const k of a) if (b.has(k)) n++;
    if (n >= 3 && n >= Math.min(a.size, b.size) / 2) overlaps.push({ a: out[i].id, b: out[j].id, n });
  }
  late.sort((a, b) => String(a.date || a.due).localeCompare(String(b.date || b.due)));
  return { year: +y, years: [...years].sort(), tours: out, late, overlaps };
}
// total de plusieurs tournées (celles qui sont cochées à l'écran)
export function sumProgress(rows) {
  const t = { total: 0, ...empty(), undated: 0, afterDue: 0, months: Array.from({ length: 12 }, empty), types: {} };
  for (const r of rows) {
    for (const k of ['total', 'done', 'late', 'todo', 'undated', 'afterDue']) t[k] += r[k];
    r.months.forEach((m, i) => { for (const k of ['done', 'late', 'todo']) t.months[i][k] += m[k]; });
    for (const [k, v] of Object.entries(r.types)) { const o = (t.types[k] ||= { total: 0, done: 0 }); o.total += v.total; o.done += v.done; }
  }
  return t;
}

// ---------- tournée depuis les échéances ----------
// « Poste X, 12 rue Y, 77100 Meaux » -> nom du poste ou adresse, code postal, commune
export function splitPlace(text) {
  const t = String(text ?? '').replace(/\s+/g, ' ').trim();
  const m = /^(.*?)[\s,;(-]*\b(\d{5})\b[\s,;)-]*(.*)$/.exec(t);
  const before = (m ? m[1] : t).trim();
  const street = /(^|[\s,])((?:\d{1,4}\s?(?:bis|ter)?[\s,]+)?(?:rue|avenue|av\.?|bd|boulevard|route|rte|chemin|impasse|all[ée]e|place|quai|cours|lieu[- ]dit|z\.?i\.?|z\.?a\.?c?\.?))(?=[\s,]|$)/iu;
  const at = street.exec(before);
  let site = before, address = '';
  if (at) { site = before.slice(0, at.index).replace(/[\s,;-]+$/, ''); address = before.slice(at.index).replace(/^[\s,;-]+/, ''); }
  return { site, address, postcode: m ? m[2] : '', city: m ? m[3].replace(/[\s,;)-]+$/, '') : '' };
}
// e : appareil (nextVPE, nextCompteurVP, site, client, serial, lastDoc) ; known : arrêt déjà connu pour ce n° de série.
// Le n° GI n'est pas repris : chaque intervention a le sien.
export function dueStop(e, until, known = null) {
  const dates = [e.nextVPE, e.nextCompteurVP].filter((d) => isoDay(d) && d <= until).sort();
  if (!dates.length) return null;
  const fr = (d) => d.split('-').reverse().join('/');
  const both = isoDay(e.nextCompteurVP) && e.nextCompteurVP <= until;
  const note = [e.nextVPE && e.nextVPE <= until ? `VPE DCVG avant le ${fr(e.nextVPE)}` : '', both ? `VPE compteur avant le ${fr(e.nextCompteurVP)}` : '', e.lastDoc ? `Dernier rapport : ${String(e.lastDoc).replace(/\s+/g, '')}` : ''].filter(Boolean).join(' · ');
  const placed = known && Number.isFinite(known.lat) && Number.isFinite(known.lon);
  const where = known && (known.address || known.city || placed)
    ? { site: known.site || splitPlace(e.site).site, address: known.address || '', postcode: known.postcode || '', city: known.city || '' } : splitPlace(e.site);
  return {
    ...where, gi: '', serial: e.serial, type: e.nextVPE && e.nextVPE <= until ? 'VPE' : 'VPE compteur', client: e.client || '', contact: known?.contact || '', note: note.slice(0, 300), due: dates[0],
    ...(placed ? { lat: known.lat, lon: known.lon, geo: known.geo === 'pending' ? 'ok' : known.geo, geoLabel: known.geoLabel || '' } : { geo: 'pending' }),
  };
}
