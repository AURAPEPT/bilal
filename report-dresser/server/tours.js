// Tournées : import d'un tableau d'interventions (Excel .xlsx/.xlsm ou CSV) et
// enregistrement des tournées (ordre de passage, positions, arrêts faits).
// Le géocodage des adresses est fait par l'interface (service public de l'IGN).
import express from 'express';
import { Workbook, splitRef, colToNum } from './xlsx.js';
import { audit } from './db.js';
import { hasRole } from './auth.js';
import { yearProgress } from '../shared/progress.js';
import { detectColumns, sanitizeTour, onsiteOf, validLatLon, gmapsRoute, restOfDay } from '../shared/tour.js';

const MAX_FILE = 10 * 1024 * 1024;
const MAX_ROWS = 3000;
const MAX_COLS = 120; // exports de GMAO : souvent plus de 80 colonnes
const MAX_SHEETS = 20;

const plain = (v) => (v && typeof v === 'object' ? (v.err ? '' : v.v ?? '') : v ?? '');

// cellules { A1: valeur } -> tableau de lignes
function cellsToRows(cells) {
  const rows = [];
  for (const [ref, v] of Object.entries(cells)) {
    const { col, row } = splitRef(ref);
    const c = colToNum(col) - 1, r = row - 1;
    if (r >= MAX_ROWS || c >= MAX_COLS) continue;
    (rows[r] ||= [])[c] = plain(v);
  }
  for (let i = 0; i < rows.length; i++) rows[i] = Array.from(rows[i] || [], (x) => x ?? '');
  return rows;
}

// CSV (séparateur ; , ou tabulation, guillemets) -> tableau de lignes
export function parseCsv(textIn) {
  const t = textIn.replace(/^\uFEFF/, '');
  const first = t.split(/\r?\n/, 1)[0] || '';
  const count = (ch) => first.split(ch).length - 1;
  const sep = [';', '\t', ','].sort((a, b) => count(b) - count(a))[0];
  const rows = [];
  let row = [], val = '', q = false;
  for (let i = 0; i < t.length && rows.length < MAX_ROWS; i++) {
    const ch = t[i];
    if (q) {
      if (ch === '"' && t[i + 1] === '"') { val += '"'; i++; } else if (ch === '"') q = false; else val += ch;
    } else if (ch === '"' && val === '') q = true;
    else if (ch === sep) { row.push(val); val = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && t[i + 1] === '\n') i++;
      row.push(val); rows.push(row.slice(0, MAX_COLS)); row = []; val = '';
    } else val += ch;
  }
  if (val !== '' || row.length) { row.push(val); rows.push(row.slice(0, MAX_COLS)); }
  return rows;
}

function decodeText(buf) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); }
  catch { return new TextDecoder('windows-1252').decode(buf); } // CSV enregistré par Excel sous Windows
}

// fichier reçu -> feuilles avec lignes, ligne d'en-tête et colonnes reconnues
export async function readTable(buf) {
  const b = Buffer.from(buf);
  if (b.length < 4) throw Object.assign(new Error('Fichier vide.'), { status: 400 });
  let sheets;
  if (b[0] === 0x50 && b[1] === 0x4b) {
    let wb;
    try { wb = await Workbook.load(b); }
    catch (e) { throw Object.assign(new Error(/volumineux/.test(e.message) ? e.message : "Ce fichier n'est pas un classeur Excel lisible (.xlsx ou .xlsm)."), { status: 400 }); }
    sheets = [];
    for (const name of wb.sheetOrder.slice(0, MAX_SHEETS)) {
      let rows;
      try { rows = cellsToRows(await wb.readSheet(name, { monthText: true })); } catch { continue; } // feuille graphique, etc.
      if (rows.some((r) => r && r.some((v) => String(v).trim() !== ''))) sheets.push({ name, rows });
    }
  } else if (b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0) {
    throw Object.assign(new Error('Ancien format Excel (.xls) : ouvrez le fichier dans Excel puis « Enregistrer sous » au format .xlsx.'), { status: 400 });
  } else {
    const txt = decodeText(b);
    if (/[\u0000-\u0008]/.test(txt.slice(0, 2000))) throw Object.assign(new Error('Format non reconnu : utilisez un fichier Excel (.xlsx) ou CSV.'), { status: 400 });
    sheets = [{ name: 'CSV', rows: parseCsv(txt) }];
  }
  if (!sheets.length) throw Object.assign(new Error('Le fichier ne contient aucune donnée.'), { status: 400 });
  return sheets.map((s) => ({ ...s, ...detectColumns(s.rows), truncated: s.rows.length >= MAX_ROWS }));
}

// ---------- tableau de bord : prochaine intervention ----------
// Dans les tournées de la personne : la première intervention datée, non faite, à partir d'aujourd'hui
// (date, puis ordre de la tournée ; à date égale, la tournée modifiée le plus récemment) et le nombre
// d'interventions des jours passés restées non faites.
export function nextIntervention(db, userId, today) {
  const rows = db.prepare('SELECT id, name, data FROM tours WHERE owner_id = ? ORDER BY updated_at DESC, id DESC').all(userId);
  let best = null, overdue = null;
  const lateTours = new Set(); // tournées avec au moins une intervention passée non faite
  const upcoming = new Set(); // tournées avec au moins une intervention à venir
  for (const t of rows) {
    let d;
    try { d = JSON.parse(t.data); } catch { continue; }
    const stops = Array.isArray(d?.stops) ? d.stops : [];
    for (const s of stops) {
      if (!s || s.done || !/^\d{4}-\d{2}-\d{2}$/.test(s.date || '')) continue;
      if (s.date < today) {
        overdue ||= { n: 0, from: s.date, tour: { id: t.id, name: t.name } };
        overdue.n++; lateTours.add(t.id);
        if (s.date < overdue.from) Object.assign(overdue, { from: s.date, tour: { id: t.id, name: t.name } });
      } else {
        upcoming.add(t.id);
        if (!best || s.date < best.s.date) best = { s, t, d };
      }
    }
  }
  if (!best && !overdue) return null;
  if (overdue) overdue.tours = lateTours.size;
  let next = null;
  if (best) {
    const { s, t, d } = best;
    const day = d.stops.filter((x) => x?.date === s.date);
    next = {
      tour: { id: t.id, name: t.name },
      stop: {
        id: String(s.id), site: s.site || '', address: s.address || '', postcode: s.postcode || '', city: s.city || '',
        date: s.date, time: s.time || '', gi: s.gi || '', type: s.type || '', client: s.client || '', serial: s.serial || '', note: String(s.note || '').slice(0, 140), contact: s.contact || '',
        ...(s.moves?.length ? { moves: s.moves } : {}),
        ...(validLatLon(+s.lat, +s.lon) ? { lat: +s.lat, lon: +s.lon } : {}),
        ...(s.report?.id ? { report: { id: s.report.id, status: s.report.status } } : {}),
      },
      onsite: onsiteOf(s, d.plan || {}),
      day: { total: day.length, done: day.filter((x) => x.done).length, rank: day.indexOf(s) + 1 },
      tours: upcoming.size,
      gmaps: gmapsRoute(restOfDay(d.stops, s), d.roundTrip ? d.start : null), // toute la journée restante d'un coup
    };
  }
  return { next, overdue };
}

// ---------- rapport rattaché à un arrêt (« Commencer le rapport » depuis la tournée) ----------
// Le lien est gardé dans le rapport (extra.tour = { id, stop }) et dans l'arrêt (report = { id, status, doc }).
export function tourLinkOf(extra) {
  const t = extra?.tour;
  const id = Number(t?.id);
  return t && Number.isInteger(id) && id > 0 && /^[\w-]{1,20}$/.test(String(t.stop)) ? { id, stop: String(t.stop) } : null;
}
export function tourVisibleTo(db, user, tourId) {
  const t = db.prepare('SELECT owner_id FROM tours WHERE id = ?').get(tourId);
  return !!t && (t.owner_id === user.id || hasRole(user, 'responsable'));
}
// fn(arrêt) modifie l'arrêt ; renvoie false pour ne rien enregistrer
export function updateTourStop(db, link, fn) {
  if (!link) return false;
  const t = db.prepare('SELECT id, data FROM tours WHERE id = ?').get(link.id);
  if (!t) return false;
  const d = JSON.parse(t.data);
  const s = d.stops.find((x) => x.id === link.stop);
  if (!s || fn(s) === false) return false;
  db.prepare("UPDATE tours SET data = ?, updated_at = datetime('now') WHERE id = ?").run(JSON.stringify(sanitizeTour(d)), t.id);
  return true;
}

// date du jour de l'appareil (fuseau de la personne), sinon celle du serveur
export const localDay = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10));
// n° de série -> dernier arrêt connu (adresse, position, contact) et tournée où une intervention reste à faire
export function stopsBySerial(db, user) {
  const all = hasRole(user, 'responsable');
  const known = new Map(), open = new Map();
  for (const t of db.prepare(`SELECT id, name, data FROM tours ${all ? '' : 'WHERE owner_id = ?'} ORDER BY updated_at, id`).all(...(all ? [] : [user.id]))) {
    for (const s of JSON.parse(t.data).stops || []) {
      if (!s.serial) continue;
      known.set(s.serial, s);
      if (!s.done) open.set(s.serial, { id: t.id, name: t.name, date: s.date || null });
    }
  }
  return { known, open };
}

export function registerTours(api, { db, fail, wrap }) {
  const canSee = (user, t) => t.owner_id === user.id || hasRole(user, 'responsable');
  const load = (req, res) => {
    const t = db.prepare('SELECT t.*, u.full_name owner FROM tours t LEFT JOIN users u ON u.id = t.owner_id WHERE t.id = ?').get(+req.params.id || 0);
    if (!t || !canSee(req.user, t)) { fail(res, 404, 'Tournée introuvable.'); return null; }
    return t;
  };
  const cleanName = (s) => String(s ?? '').replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, 120);
  const summary = (t) => {
    const d = JSON.parse(t.data);
    const dates = d.stops.map((s) => s.date).filter(Boolean).sort();
    return {
      id: t.id, name: t.name, owner: t.owner, owner_id: t.owner_id, updated_at: t.updated_at, created_at: t.created_at,
      count: d.stops.length, done: d.stops.filter((s) => s.done).length, located: d.stops.filter((s) => s.lat !== null).length,
      first: dates[0] || null, last: dates[dates.length - 1] || null, file: d.source?.file || '',
    };
  };

  api.post('/tours/parse', express.raw({ type: () => true, limit: MAX_FILE }), wrap(async (req, res) => {
    if (!Buffer.isBuffer(req.body) || !req.body.length) return fail(res, 400, 'Aucun fichier reçu.');
    try { res.json({ sheets: await readTable(req.body) }); }
    catch (e) { if (e.status) return fail(res, e.status, e.message); throw e; }
  }));

  api.get('/tours', (req, res) => {
    const all = hasRole(req.user, 'responsable');
    const rows = db.prepare(`SELECT t.*, u.full_name owner FROM tours t LEFT JOIN users u ON u.id = t.owner_id
      ${all ? '' : 'WHERE t.owner_id = ?'} ORDER BY t.updated_at DESC, t.id DESC`).all(...(all ? [] : [req.user.id]));
    res.json({ rows: rows.map(summary) });
  });

  // avancement de l'année : toutes les tournées visibles par la personne
  api.get('/progress', (req, res) => {
    const all = hasRole(req.user, 'responsable');
    const today = localDay(req.query.today);
    const year = /^\d{4}$/.test(req.query.year || '') ? +req.query.year : +today.slice(0, 4);
    const rows = db.prepare(`SELECT t.id, t.name, t.data, u.full_name owner FROM tours t LEFT JOIN users u ON u.id = t.owner_id
      ${all ? '' : 'WHERE t.owner_id = ?'} ORDER BY t.name, t.id`).all(...(all ? [] : [req.user.id]));
    const r = yearProgress(rows.map((t) => ({ ...t, data: JSON.parse(t.data) })), year, today);
    res.json({ ...r, late: r.late.slice(0, 300), lateTotal: r.late.length });
  });

  api.get('/tours/:id', (req, res) => {
    const t = load(req, res);
    if (t) res.json({ ...summary(t), data: JSON.parse(t.data) });
  });

  api.post('/tours', (req, res) => {
    const name = cleanName(req.body?.name);
    if (!name) return fail(res, 400, 'Donnez un nom à la tournée.');
    const data = sanitizeTour(req.body?.data);
    if (!data.stops.length) return fail(res, 400, 'La tournée ne contient aucun arrêt.');
    for (const st of data.stops) delete st.report; // lien vers un rapport : posé par le serveur seulement
    const r = db.prepare('INSERT INTO tours(owner_id, name, data) VALUES (?, ?, ?)').run(req.user.id, name, JSON.stringify(data));
    audit(db, req.user.id, 'tour.create', null, { id: Number(r.lastInsertRowid), name, stops: data.stops.length });
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  });

  api.put('/tours/:id', (req, res) => {
    const t = load(req, res);
    if (!t) return;
    const name = req.body?.name !== undefined ? cleanName(req.body.name) : t.name;
    if (!name) return fail(res, 400, 'Donnez un nom à la tournée.');
    const old = JSON.parse(t.data);
    const data = req.body?.data !== undefined ? sanitizeTour(req.body.data) : old;
    // rapports rattachés aux arrêts : la version du serveur fait foi
    const linked = new Map(old.stops.filter((st) => st.report).map((st) => [st.id, st.report]));
    for (const st of data.stops) { if (linked.has(st.id)) st.report = linked.get(st.id); else delete st.report; }
    db.prepare("UPDATE tours SET name = ?, data = ?, updated_at = datetime('now') WHERE id = ?").run(name, JSON.stringify(data), t.id);
    res.json({ ok: true, updated_at: db.prepare('SELECT updated_at FROM tours WHERE id = ?').get(t.id).updated_at });
  });

  api.delete('/tours/:id', (req, res) => {
    const t = load(req, res);
    if (!t) return;
    db.prepare('DELETE FROM tours WHERE id = ?').run(t.id);
    audit(db, req.user.id, 'tour.delete', null, { id: t.id, name: t.name });
    res.json({ ok: true });
  });
}
