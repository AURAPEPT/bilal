// Programmation annuelle : fichier des interventions prévues (par exemple celles de l'année)
// -> répartition entre les techniciens et dates de passage, puis une tournée (ou un fichier)
// par technicien. Le calcul est fait dans le navigateur (shared/planning.js).
import { post } from '../api.js';
import { $, $$, esc, icon, toast, fmtDate, download, modal } from '../util.js';
import { readFile } from '../api.js';
import { DEMO, STATIC } from '../env.js';
import { mapColumns } from './tours.js';
import { loadLeaflet, baseLayers, geocodeAll, geocodeText, OfflineError } from '../tourmap.js';
import { hasPos, typeKey, typesIn, groupDurations, onsiteOf, geocodeQuery, fmtMinutes } from '../../shared/tour.js';
import { planYear, parseAbsences, isoOf, dayNum, PLAN_DEFAULTS } from '../../shared/planning.js';
import { REGIONS, DEPT_NAMES, deptOf, cleanDepts, deptLabel } from '../../shared/departements.js';

const LS_T = (DEMO ? 'rdd.' : 'rd.') + 'plan-techs-v1', LS_R = (DEMO ? 'rdd.' : 'rd.') + 'plan-rules-v1';
const SS_F = (DEMO ? 'rdd.' : 'rd.') + 'plan-file-v1', LS_G = (DEMO ? 'rdd.' : 'rd.') + 'geo-cache-v1';
const COLORS = ['#2d60a2', '#f0a500', '#2b8a3e', '#7048e8', '#c2255c', '#0b7285', '#d9480f', '#5c940d', '#862e9c', '#495057', '#1864ab', '#a61e4d'];
const WD = [[1, 'L', 'lundi'], [2, 'M', 'mardi'], [3, 'M', 'mercredi'], [4, 'J', 'jeudi'], [5, 'V', 'vendredi'], [6, 'S', 'samedi'], [0, 'D', 'dimanche']];
const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const uid = () => 't' + Math.random().toString(36).slice(2, 9);
const load = (k, store = localStorage) => { try { return JSON.parse(store.getItem(k) || 'null'); } catch { return null; } };
const save = (k, v, store = localStorage) => { try { store.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
const title = (s) => s.site || [s.address, s.city].filter(Boolean).join(', ') || s.gi || 'Intervention';
const jour = (iso) => new Date(iso + 'T12:00:00Z').toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });
// date lue dans le fichier : jour (« 15/03/2027 ») ou mois (« 03/2027 »)
const fileDate = (s) => (s.date ? fmtDate(s.date) : s.month ? `${s.month.slice(5)}/${s.month.slice(0, 4)}` : s.dateText || '');
const hm = (min) => { const m = Math.round(min); return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m} min`; };

// techniciens de la démo (fictifs) : points de départ à des adresses publiques (communes)
const DEMO_TECHS = () => [
  { id: uid(), name: 'Jean Dupont', address: '94150 Rungis', base: null, depts: ['75', '77', '78', '91', '92', '93', '94', '95'], days: [1, 2, 3, 4, 5], hours: 8, start: '08:00', absences: '' },
  { id: uid(), name: 'Marie Martin', address: '51100 Reims', base: null, depts: ['51'], days: [1, 2, 3, 4, 5], hours: 8, start: '08:00', absences: '02/08/2027-20/08/2027' },
];

export default async function planning(main) {
  const st = {
    file: null, stops: [], // fichier importé (positions comprises)
    techs: load(LS_T) || (DEMO ? DEMO_TECHS() : []),
    rules: { ...PLAN_DEFAULTS, from: '', to: '', ...(load(LS_R) || {}) },
    res: null, geocoding: false, created: null,
  };
  const saved = load(SS_F, sessionStorage);
  if (saved?.stops?.length) Object.assign(st, { file: saved.file, stops: saved.stops });
  const persistTechs = () => save(LS_T, st.techs.map(({ placing, ...t }) => t));
  const persistRules = () => save(LS_R, st.rules);
  const persistFile = () => save(SS_F, { file: st.file, stops: st.stops }, sessionStorage);
  // interventions à programmer : sans les lignes clôturées, annulées ou inactives du fichier (sauf choix contraire)
  const live = () => st.stops.filter((s) => !s.closed || st.rules.includeClosed);
  const closedN = () => st.stops.filter((s) => s.closed).length;

  main.innerHTML = `
  <div class="page-head"><div><h1>Planification</h1><div class="sub muted">Importez le fichier des interventions prévues (par exemple celles de l'année) : elles sont réparties entre les techniciens et datées automatiquement, puis chaque technicien reçoit sa tournée.</div></div></div>
  <section class="card plan-sec" id="p-file">
    <h3><span class="plan-n">1</span>Fichier des interventions</h3>
    <div id="p-file-body"></div>
  </section>
  <section class="card plan-sec" id="p-techs">
    <h3><span class="plan-n">2</span>Techniciens</h3>
    <p class="small muted">Point de départ (agence ou domicile), secteur (départements), jours travaillés, durée de la journée de travail (trajets compris) et absences (ex. « 12/07/2027-06/08/2027 ; 24/12/2027 »). Gardés sur cet appareil.</p>
    <div id="p-techs-body"></div>
  </section>
  <section class="card plan-sec" id="p-rules">
    <h3><span class="plan-n">3</span>Règles</h3>
    <div id="p-rules-body"></div>
  </section>
  <div class="row plan-go"><button class="btn primary big" id="p-run">${icon('calendar')}Calculer la programmation</button><span class="small muted" id="p-run-note"></span></div>
  <section class="card plan-sec" id="p-res" hidden></section>`;

  // ---------- 1. fichier ----------
  const fileBody = $('#p-file-body', main);
  function drawFile() {
    if ($('#t-cover', main)) drawCover();
    const L = live(), n = L.length, placed = L.filter(hasPos).length, dated = L.filter((s) => s.date || s.month).length;
    const pending = L.filter((s) => s.geo === 'pending').length, nc = closedN();
    fileBody.innerHTML = `
      ${n ? `<div class="plan-file-ok">${icon('sheet')}<div class="grow"><b>${esc(st.file || 'Fichier')}</b>
          <small class="muted">${n} intervention${n > 1 ? 's' : ''} · ${dated} avec une date · ${placed} placée${placed > 1 ? 's' : ''} sur la carte${n - placed - pending > 0 ? ` · <span class="txt-warn">${n - placed - pending} adresse${n - placed - pending > 1 ? 's' : ''} introuvable${n - placed - pending > 1 ? 's' : ''}</span>` : ''}${L.some((s) => s.tech) ? ` · technicien indiqué pour ${L.filter((s) => s.tech).length}` : ''}</small>
          ${nc ? `<div class="plan-closed small"><span>${icon('check')}<b>${nc}</b> ligne${nc > 1 ? 's' : ''} ${st.rules.includeClosed ? 'clôturée' + (nc > 1 ? 's' : '') + ', annulée' + (nc > 1 ? 's' : '') + ' ou inactive' + (nc > 1 ? 's' : '') + ' : programmée' + (nc > 1 ? 's' : '') + ' quand même' : `déjà clôturée${nc > 1 ? 's' : ''}, annulée${nc > 1 ? 's' : ''} ou inactive${nc > 1 ? 's' : ''} dans le fichier : non programmée${nc > 1 ? 's' : ''}`} (${esc(closedSummary())})</span>
            <label class="check"><input type="checkbox" id="f-closed" ${st.rules.includeClosed ? 'checked' : ''}>Les programmer quand même</label></div>` : ''}
          ${st.geocoding ? `<div class="plan-prog"><i style="width:${Math.round((100 * (n - pending)) / n)}%"></i></div><small class="muted" id="geo-n">Placement des adresses sur la carte… ${n - pending} / ${n}</small>` : ''}
          ${!st.geocoding && pending ? `<div class="banner warn">${icon('alert')}<span>${pending} adresse${pending > 1 ? 's' : ''} pas encore placée${pending > 1 ? 's' : ''}. <button class="linklike" id="geo-retry">Réessayer</button></span></div>` : ''}
        </div><button class="btn small ghost" id="f-change">${icon('upload')}Changer de fichier</button></div>` : ''}
      <div class="drop" id="drop" tabindex="0" role="button" aria-label="Choisir le fichier des interventions" ${n ? 'hidden' : ''}>
        ${icon('sheet')}<p><b>Déposez le fichier des interventions prévues ici</b> ou cliquez pour le choisir<br><small class="muted">Excel (.xlsx, .xlsm) ou CSV — une ligne par intervention</small></p>
        <input type="file" id="file" hidden>
      </div>
      <p class="small muted" ${n ? 'hidden' : ''}>Colonnes utiles : poste, adresse, code postal, commune, <b>date</b> (échéance au jour ou au mois, date souhaitée ou date fixée ; s'il y a plusieurs dates, l'échéance est prise de préférence), heure de RDV, durée, type, n° GI, n° de série, client, et <b>technicien</b> si certaines interventions sont déjà attribuées.
        <button class="linklike" id="example">Télécharger un exemple de fichier annuel</button></p>
      <div id="f-step"></div>`;
    const drop = $('#drop', fileBody), file = $('#file', fileBody);
    if (!matchMedia('(pointer: coarse)').matches) file.accept = '.xlsx,.xlsm,.csv,.txt';
    drop.onclick = () => file.click();
    drop.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); file.click(); } };
    drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
    drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files[0]) parse(e.dataTransfer.files[0]); };
    file.onchange = () => { const f = file.files[0]; file.value = ''; if (f) parse(f); };
    $('#example', fileBody)?.addEventListener('click', exampleFile);
    $('#geo-retry', fileBody)?.addEventListener('click', geocodePending);
    $('#f-closed', fileBody)?.addEventListener('change', (e) => {
      st.rules.includeClosed = e.target.checked; st.res = null;
      persistRules(); drawFile(); drawRules(); drawRes(); geocodePending();
    });
    $('#f-change', fileBody)?.addEventListener('click', () => {
      st.stops = []; st.file = null; st.res = null; sessionStorage.removeItem(SS_F);
      drawFile(); drawRules(); drawRes();
    });
  }
  async function parse(f) {
    const step = $('#f-step', fileBody);
    step.innerHTML = '<div class="loader small"><span></span></div>';
    try {
      const { sheets } = await post('/tours/parse', await readFile(f));
      mapColumns(step, f.name || 'interventions', sheets, {
        planning: true, actionLabel: 'Utiliser ce fichier', actionIcon: 'check',
        onAction: async (stops) => {
          st.file = f.name || 'interventions'; st.stops = stops; st.res = null;
          if (!st.rules.fromSet) Object.assign(st.rules, autoPeriod(live()));
          persistFile(); persistRules();
          drawFile(); drawRules(); drawRes();
          geocodePending();
        },
      });
    } catch (e) { step.innerHTML = `<div class="banner error">${icon('alert')}<span>${esc(e.message)}</span></div>`; }
  }
  // période proposée : l'année la plus présente dans le fichier (à partir d'aujourd'hui)
  function autoPeriod(stops) {
    const today = new Date().toISOString().slice(0, 10);
    const years = {};
    for (const s of stops) { const y = (s.date || s.month || '').slice(0, 4); if (y) years[y] = (years[y] || 0) + 1; }
    const y = Object.entries(years).sort((a, b) => b[1] - a[1])[0]?.[0];
    // pas de date, ou année du fichier passée ou presque finie : les 12 prochains mois
    if (!y || dayNum(`${y}-12-31`) < dayNum(today) + 31) return { from: today, to: isoOf(dayNum(today) + 364) };
    const from = `${y}-01-01` > today ? `${y}-01-01` : today;
    return { from, to: `${y}-12-31` > from ? `${y}-12-31` : isoOf(dayNum(from) + 364) };
  }

  // « Statut OT : CLOT (25), CONTRAT : Inactif (24) » : motif = intitulé de colonne + premier mot de la valeur
  function closedSummary() {
    const m = {};
    for (const s of st.stops) if (s.closed) { const k = s.closed.replace(/^(.*? : \S+).*$/, '$1'); m[k] = (m[k] || 0) + 1; }
    return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, n]) => `${k} × ${n}`).join(', ');
  }

  // positions : coordonnées du fichier, sinon service de géocodage de l'IGN (avec mémoire locale)
  const gkey = (s) => typeKey(geocodeQuery(s)) + '|' + (s.postcode || '');
  async function geocodePending() {
    if (st.geocoding) return;
    const cache = new Map(load(LS_G) || []);
    for (const s of live()) {
      if (s.geo !== 'pending') continue;
      const c = cache.get(gkey(s));
      if (c) Object.assign(s, { lat: c[0], lon: c[1], geo: c[2], geoLabel: c[3] || '' });
    }
    const pending = live().filter((s) => s.geo === 'pending');
    if (!pending.length) { persistFile(); drawFile(); return; }
    st.geocoding = true; drawFile();
    try {
      await geocodeAll(pending, (n, total, s) => {
        if (s.geo !== 'none') cache.set(gkey(s), [s.lat, s.lon, s.geo, s.geoLabel]);
        const g = $('#geo-n', fileBody);
        if (g) {
          const L = live(), done = L.length - L.filter((x) => x.geo === 'pending').length;
          g.textContent = `Placement des adresses sur la carte… ${done} / ${L.length}`;
          g.previousElementSibling.firstElementChild.style.width = `${Math.round((100 * done) / L.length)}%`;
        }
      }, () => !main.isConnected);
    } catch (e) {
      toast(e instanceof OfflineError ? e.message : `Géocodage interrompu : ${e.message}`, 'error', 8000);
    } finally {
      st.geocoding = false;
      while (cache.size > 4000) cache.delete(cache.keys().next().value);
      save(LS_G, [...cache]);
      persistFile();
      if (main.isConnected) drawFile();
    }
  }

  function exampleFile() {
    // exemple 100 % fictif : postes « démo », communes réelles (placées au centre de la commune)
    const towns = [['78000', 'Versailles'], ['92500', 'Rueil-Malmaison'], ['92000', 'Nanterre'], ['94000', 'Créteil'], ['91300', 'Massy'], ['95000', 'Cergy'], ['77100', 'Meaux'], ['77000', 'Melun'],
      ['78120', 'Rambouillet'], ['91150', 'Étampes'], ['77300', 'Fontainebleau'], ['78200', 'Mantes-la-Jolie'], ['95100', 'Argenteuil'], ['93100', 'Montreuil'], ['94400', 'Vitry-sur-Seine'], ['92100', 'Boulogne-Billancourt'],
      ['51100', 'Reims'], ['51200', 'Épernay'], ['51000', 'Châlons-en-Champagne'], ['51300', 'Vitry-le-François'], ['51120', 'Sézanne'], ['51800', 'Sainte-Menehould'], ['51170', 'Fismes'], ['51400', 'Mourmelon-le-Grand']];
    const rows = [['N° GI', 'Poste', 'Code postal', 'Commune', 'Échéance', 'Heure de RDV', 'Type', 'Durée (min)', 'N° de série', 'Client', 'Remarque']];
    for (let i = 0; i < 48; i++) {
      const [cp, city] = towns[(i * 7) % towns.length];
      const d = new Date(Date.UTC(2027, 0, 20) + i * 7 * 864e5 + ((i * 3) % 5) * 864e5);
      if (d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() - 1); else if (d.getUTCDay() === 0) d.setUTCDate(d.getUTCDate() + 1); // en semaine
      rows.push([`GI9${String(301 + i)}`, `Poste démo ${String(i + 1).padStart(3, '0')}`, cp, city, d.toLocaleDateString('fr-FR', { timeZone: 'UTC' }),
        i % 12 === 5 ? '10:00' : '', i % 4 === 3 ? 'MES' : 'VPE', i % 4 === 3 ? '60' : '', `12345003${String(i + 1).padStart(2, '0')}`, 'Client Démo 1', i % 12 === 5 ? 'Exemple fictif : rendez-vous fixé' : '']);
    }
    const csv = '\uFEFF' + rows.map((r) => r.map((v) => (/[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)).join(';')).join('\r\n');
    download(new Blob([csv], { type: 'text/csv;charset=utf-8' }), 'exemple-interventions-annee.csv');
  }

  // ---------- 2. techniciens ----------
  const techBody = $('#p-techs-body', main);
  function drawTechs() {
    techBody.innerHTML = `${st.techs.map((t, i) => {
      const abs = parseAbsences(t.absences);
      return `<div class="plan-tech" data-i="${i}">
        <span class="plan-dot" style="background:${COLORS[i % COLORS.length]}"></span>
        <label class="field"><span class="lbl">Nom</span><input data-f="name" maxlength="80" value="${esc(t.name)}" placeholder="Prénom Nom" autocomplete="off"></label>
        <label class="field plan-addr"><span class="lbl">Point de départ</span><input data-f="address" maxlength="200" value="${esc(t.address)}" placeholder="Adresse, code postal, commune" autocomplete="off">
          ${addrStatus(t)}</label>
        <div class="field"><span class="lbl">Jours travaillés</span><div class="wd-chips">${WD.map(([d, l, long]) => `<label class="wd" title="${long}"><input type="checkbox" data-wd="${d}" ${t.days.includes(d) ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div></div>
        <label class="field w-xs"><span class="lbl">Journée (h)</span><input data-f="hours" type="number" min="2" max="12" step="0.5" inputmode="decimal" value="${t.hours}"></label>
        <div class="field plan-sect"><span class="lbl" id="sect-${i}">Secteur</span><button type="button" class="sect-btn" data-sect aria-labelledby="sect-${i} sectv-${i}"><span id="sectv-${i}">${sectName(t)}</span>${icon('chevron')}</button>
          <small class="muted" data-st="sect">${sectNote(t)}</small></div>
        <label class="field plan-abs"><span class="lbl">Absences</span><input data-f="absences" maxlength="400" value="${esc(t.absences)}" placeholder="jj/mm/aaaa-jj/mm/aaaa ; …" autocomplete="off">
          ${absStatus(abs)}</label>
        <button class="icon-btn danger" data-del title="Retirer ce technicien" aria-label="Retirer ${esc(t.name || 'ce technicien')}">${icon('trash')}</button>
      </div>`;
    }).join('')}
    <div id="t-cover"></div>
    <button class="btn small" id="t-add">${icon('plus')}Ajouter un technicien</button>`;
    drawCover();
  }

  // secteur : liste de départements ; sans secteur, le technicien prend ce qui n'est dans le secteur de personne
  const withSector = () => st.techs.some((t) => cleanDepts(t.depts).length);
  function sectName(t) {
    const label = deptLabel(t.depts);
    return label ? esc(label) : `<span class="muted">${withSector() ? 'Le reste de la France' : 'Toute la France'}</span>`;
  }
  function sectNote(t) {
    const ds = cleanDepts(t.depts), n = ds.length;
    if (!n) return '';
    const inFile = live().filter((s) => ds.includes(deptOf(s))).length;
    return `${n} département${n > 1 ? 's' : ''}${st.stops.length ? ` · ${inFile} intervention${inFile > 1 ? 's' : ''} du fichier` : ''}`;
  }
  // interventions du fichier dont le département n'est dans le secteur de personne
  function drawCover() {
    st.techs.forEach((t, i) => {
      const row = techBody.querySelector(`.plan-tech[data-i="${i}"]`);
      if (row) { $(`#sectv-${i}`, row).innerHTML = sectName(t); $('[data-st=sect]', row).innerHTML = sectNote(t); }
    });
    const box = $('#t-cover', techBody);
    if (!box) return;
    const miss = {};
    if (withSector() && st.techs.every((t) => cleanDepts(t.depts).length)) {
      const taken = new Set(st.techs.flatMap((t) => t.depts));
      for (const s of live()) { const d = deptOf(s); if (d && !s.tech && !taken.has(d)) miss[d] = (miss[d] || 0) + 1; }
    }
    const list = Object.entries(miss).sort((a, b) => b[1] - a[1]), n = list.reduce((x, [, c]) => x + c, 0);
    box.innerHTML = n ? `<div class="banner warn">${icon('alert')}<span><b>${n}</b> intervention${n > 1 ? 's' : ''} du fichier dans aucun secteur : ${list.slice(0, 8).map(([d, c]) => `${esc(DEPT_NAMES.get(d))} (${d}) × ${c}`).join(', ')}${list.length > 8 ? `, et ${list.length - 8} autres départements` : ''}. ${st.rules.help ? 'Elles iront au technicien le plus proche.' : 'Ajoutez ces départements à un technicien, sinon elles resteront à placer à la main.'}</span></div>` : '';
  }
  async function pickSector(t) {
    const others = new Map(); // département -> autres techniciens qui l'ont déjà
    st.techs.forEach((o, i) => { if (o !== t) for (const d of cleanDepts(o.depts)) others.set(d, [...(others.get(d) || []), { name: o.name || `Technicien ${i + 1}`, color: COLORS[i % COLORS.length] }]); });
    const inFile = {};
    for (const s of live()) { const d = deptOf(s); if (d) inFile[d] = (inFile[d] || 0) + 1; }
    const sel = new Set(cleanDepts(t.depts));
    const read = (w) => $$('[data-dept]:checked', w).map((x) => x.dataset.dept);
    const sync = (w) => {
      $$('.sect-reg', w).forEach((g) => {
        const all = $$('[data-dept]', g), on = all.filter((x) => x.checked).length, r = $('[data-reg]', g);
        r.checked = on === all.length; r.indeterminate = on > 0 && on < all.length;
      });
      const n = read(w).length;
      $('#sect-n', w).textContent = n ? `${n} département${n > 1 ? 's' : ''} : ${deptLabel(read(w))}` : 'Aucun département choisi : ce technicien prend ce qui n\'est dans le secteur de personne.';
    };
    const res = await modal({
      title: t.name ? `Secteur de ${t.name}` : 'Secteur du technicien', wide: true,
      body: `<p class="small muted">Cochez des régions entières ou des départements.${others.size ? ' Un point de couleur : déjà dans le secteur d\'un autre technicien (les deux peuvent l\'avoir : le plus proche est choisi).' : ''}${Object.keys(inFile).length ? ' Entre parenthèses : interventions du fichier.' : ''}</p>
        <p class="sect-sum" id="sect-n" aria-live="polite"></p>
        <div class="sect-list">${REGIONS.map(([name, ds]) => `<fieldset class="sect-reg"><legend><label class="check"><input type="checkbox" data-reg><span>${esc(name)}</span></label></legend>
          <div class="sect-depts">${ds.map(([c, label]) => { const o = others.get(c) || []; return `<label class="sect-dep"${o.length ? ` title="Aussi : ${esc(o.map((x) => x.name).join(', '))}"` : ''}><input type="checkbox" data-dept="${c}" ${sel.has(c) ? 'checked' : ''}><span><b>${c}</b> ${esc(label)}${inFile[c] ? ` <i>(${inFile[c]})</i>` : ''}${o.map((x) => `<em style="background:${x.color}"></em><span class="sr-only">, aussi ${esc(x.name)}</span>`).join('')}</span></label>`; }).join('')}</div></fieldset>`).join('')}</div>`,
      actions: [{ label: 'Annuler', value: null }, { label: 'Tout décocher', onClick: (w) => { $$('[data-dept]', w).forEach((x) => { x.checked = false; }); sync(w); return false; } }, { label: 'Valider', kind: 'primary', onClick: (w) => ({ depts: read(w) }) }],
      onOpen: (w) => {
        sync(w);
        w.addEventListener('change', (e) => {
          if (e.target.matches('[data-reg]')) $$('[data-dept]', e.target.closest('.sect-reg')).forEach((x) => { x.checked = e.target.checked; });
          sync(w);
        });
      },
    });
    if (!res?.depts) return;
    t.depts = cleanDepts(res.depts);
    persistTechs(); drawCover();
  }
  // états sous les champs : mis à jour sur place, sans redessiner la liste (une saisie en cours n'est pas perdue)
  function addrStatus(t) {
    return `<small data-st="addr" class="${t.base ? 'txt-ok' : t.address && !t.placing ? 'txt-warn' : 'muted'}">${t.base ? `${icon('check')}${esc(t.base.label)}` : t.placing ? 'Recherche de l\'adresse…' : t.address ? 'Adresse introuvable : précisez-la (rue, code postal, commune)' : ''}</small>`;
  }
  function absStatus(abs) {
    return `<small data-st="abs" class="${abs.bad.length ? 'txt-warn' : 'muted'}">${abs.bad.length ? `Illisible : ${esc(abs.bad.join(' ; '))}` : abs.ranges.length ? `${abs.ranges.length} période${abs.ranges.length > 1 ? 's' : ''}` : ''}</small>`;
  }
  function refreshTech(t) {
    const row = techBody.querySelector(`.plan-tech[data-i="${st.techs.indexOf(t)}"]`);
    if (!row) return;
    row.querySelector('[data-st=addr]').outerHTML = addrStatus(t);
    row.querySelector('[data-st=abs]').outerHTML = absStatus(parseAbsences(t.absences));
  }
  techBody.addEventListener('click', async (e) => {
    if (e.target.closest('#t-add')) {
      st.techs.push({ id: uid(), name: '', address: st.techs[0]?.address || '', base: st.techs[0]?.base || null, days: [1, 2, 3, 4, 5], hours: 8, start: '08:00', absences: '' });
      persistTechs(); drawTechs();
      $$('.plan-tech [data-f=name]', techBody).at(-1)?.focus();
      return;
    }
    const sect = e.target.closest('[data-sect]');
    if (sect) return pickSector(st.techs[+sect.closest('.plan-tech').dataset.i]);
    const del = e.target.closest('[data-del]');
    if (del) {
      const i = +del.closest('.plan-tech').dataset.i;
      st.techs.splice(i, 1); persistTechs(); drawTechs();
    }
  });
  techBody.addEventListener('change', async (e) => {
    const row = e.target.closest('.plan-tech');
    if (!row) return;
    const t = st.techs[+row.dataset.i];
    if (e.target.dataset.wd !== undefined) {
      const d = +e.target.dataset.wd;
      t.days = e.target.checked ? [...new Set([...t.days, d])] : t.days.filter((x) => x !== d);
    } else if (e.target.dataset.f === 'hours') t.hours = Math.min(12, Math.max(2, +String(e.target.value).replace(',', '.') || 8));
    else if (e.target.dataset.f === 'address') {
      t.address = e.target.value.trim(); t.base = null;
      persistTechs(); refreshTech(t);
      await placeTech(t);
    } else if (e.target.dataset.f) t[e.target.dataset.f] = e.target.value.trim();
    persistTechs();
    if (e.target.dataset.f === 'absences') refreshTech(t);
  });
  async function placeTech(t, { quiet = false } = {}) {
    if (!t.address || t.base) return !!t.base;
    const asked = t.address;
    t.placing = asked; refreshTech(t);
    try {
      const p = await geocodeText(asked);
      if (t.address !== asked) return placeTech(t, { quiet }); // adresse changée pendant la recherche : la nouvelle compte
      if (!p) { if (!quiet) toast(`Adresse de départ introuvable pour ${t.name || 'un technicien'} : précisez-la.`, 'error', 6000); return false; }
      t.base = { lat: p.lat, lon: p.lon, label: String(p.label).slice(0, 200) };
      persistTechs();
      return true;
    } catch (e) { if (t.address === asked && !quiet) toast(e.message, 'error'); return false; }
    finally { if (t.placing === asked) { delete t.placing; if (main.isConnected) refreshTech(t); } }
  }

  // ---------- 3. règles ----------
  const rulesBody = $('#p-rules-body', main);
  function drawRules() {
    const R = st.rules;
    R.onsiteByType = groupDurations(R.onsiteByType);
    const types = typesIn(live()).slice(0, 20);
    rulesBody.innerHTML = `
      <div class="field-grid">
        <label class="field w-sm"><span class="lbl">Du</span><input type="date" data-r="from" value="${esc(R.from)}"></label>
        <label class="field w-sm"><span class="lbl">Au</span><input type="date" data-r="to" value="${esc(R.to)}"></label>
        <label class="field w-lg"><span class="lbl">La date du fichier est…</span><select data-r="dateMode">
          <option value="deadline" ${R.dateMode === 'deadline' ? 'selected' : ''}>une échéance : à faire au plus tard à cette date (ou dans ce mois)</option>
          <option value="target" ${R.dateMode === 'target' ? 'selected' : ''}>une date souhaitée : à quelques jours près</option>
          <option value="fixed" ${R.dateMode === 'fixed' ? 'selected' : ''}>une date imposée : ce jour-là exactement</option></select></label>
        ${R.dateMode === 'deadline' ? `<label class="field w-sm"><span class="lbl">Au plus tôt (jours avant)</span><input type="number" min="0" max="365" data-r="before" value="${R.before}"></label>` : ''}
        ${R.dateMode === 'target' ? `<label class="field w-sm"><span class="lbl">Tolérance (± jours)</span><input type="number" min="0" max="180" data-r="tolerance" value="${R.tolerance}"></label>` : ''}
        <label class="field w-lg"><span class="lbl">Rythme</span><select data-r="spread">
          <option value="1" ${R.spread ? 'selected' : ''}>Réparti sur la période (journées remplies, étalées)</option>
          <option value="0" ${R.spread ? '' : 'selected'}>Au plus tôt (journées pleines à la suite)</option></select></label>
        <label class="field w-lg"><span class="lbl">Répartition entre techniciens</span><select data-r="balance">
          <option value="0" ${R.balance ? '' : 'selected'}>Au plus proche du point de départ (un autre seulement s'il est saturé)</option>
          <option value="1" ${R.balance ? 'selected' : ''}>Charge équilibrée selon les jours travaillés de chacun</option></select></label>
        <label class="field w-sm"><span class="lbl">Interventions max. / jour</span><input type="number" min="0" max="30" data-r="maxPerDay" value="${R.maxPerDay || ''}" placeholder="pas de limite"></label>
        <label class="field w-sm"><span class="lbl">Durée sur place (min)</span><input type="number" min="0" max="600" data-r="onsite" value="${R.onsite}"></label>
        ${types.map(([k, label]) => `<label class="field w-sm"><span class="lbl">Durée « ${esc(label)} » (min)</span><input type="number" min="0" max="600" data-type="${esc(k)}" value="${R.onsiteByType[k] ?? ''}" placeholder="${onsiteOf({ type: k }, { onsite: R.onsite })}"></label>`).join('')}
        <label class="check full"><input type="checkbox" data-r="help" ${R.help ? 'checked' : ''}><span>Entraide entre secteurs <small class="muted">(un technicien d'un autre secteur prend l'intervention si celui du secteur est absent ou complet)</small></span></label>
        <label class="check full"><input type="checkbox" data-r="holidays" ${R.holidays ? 'checked' : ''}><span>Jours fériés non travaillés <small class="muted">(les 11 jours fériés nationaux)</small></span></label>
        <label class="check full"><input type="checkbox" data-r="roundTrip" ${R.roundTrip ? 'checked' : ''}><span>Retour au point de départ en fin de journée</span></label>
      </div>
      <details class="plan-adv"><summary>Estimation des trajets</summary>
        <p class="small muted">Pour répartir l'année, les trajets sont estimés à vol d'oiseau × ${String(R.detour).replace('.', ',')} : les 20 premiers km à ${R.speed} km/h, au-delà à ${R.speedFar ?? 90} km/h (voies rapides). L'ordre exact et les temps par la route (service d'itinéraire de l'IGN) sont calculés ensuite, jour par jour, dans la tournée de chaque technicien.</p>
        <div class="field-grid"><label class="field w-sm"><span class="lbl">Vitesse, trajets courts (km/h)</span><input type="number" min="20" max="110" data-r="speed" value="${R.speed}"></label>
          <label class="field w-sm"><span class="lbl">Vitesse au-delà de 20 km (km/h)</span><input type="number" min="20" max="130" data-r="speedFar" value="${R.speedFar ?? 90}"></label></div>
      </details>`;
  }
  rulesBody.addEventListener('change', (e) => {
    const R = st.rules, el = e.target;
    if (el.dataset.type !== undefined) {
      const v = el.value === '' ? null : Math.min(600, Math.max(0, Math.round(+el.value)));
      if (v === null || !Number.isFinite(v)) delete R.onsiteByType[el.dataset.type]; else R.onsiteByType = { ...R.onsiteByType, [el.dataset.type]: v };
    } else {
      const k = el.dataset.r;
      if (!k) return;
      if (el.type === 'checkbox') { R[k] = el.checked; if (k === 'help') drawCover(); }
      else if (k === 'spread' || k === 'balance') R[k] = el.value === '1';
      else if (k === 'dateMode') { R.dateMode = el.value; persistRules(); drawRules(); return; }
      else if (k === 'from' || k === 'to') { R[k] = el.value; R.fromSet = true; }
      else {
        const lim = { before: [0, 365, 30], tolerance: [0, 180, 15], maxPerDay: [0, 30, 0], onsite: [0, 600, 45], speed: [20, 110, 50], speedFar: [20, 130, 90] }[k];
        const n = Math.round(+el.value);
        R[k] = Number.isFinite(n) && el.value !== '' ? Math.min(lim[1], Math.max(lim[0], n)) : lim[2];
      }
    }
    persistRules();
  });

  // ---------- calcul ----------
  $('#p-run', main).addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    if (!live().length) { toast(st.stops.length ? 'Toutes les lignes du fichier sont clôturées, annulées ou inactives.' : 'Importez d\'abord le fichier des interventions.', 'error'); return; }
    if (st.geocoding) { toast('Placement des adresses en cours : patientez quelques instants.', 'info'); return; }
    if (!st.techs.length) { toast('Ajoutez au moins un technicien.', 'error'); return; }
    const R = st.rules;
    if (!R.from || !R.to || R.to < R.from) { toast('Indiquez la période (du … au …).', 'error'); return; }
    btn.disabled = true;
    try {
      for (const t of st.techs) {
        if (!t.name) { toast('Donnez un nom à chaque technicien.', 'error'); return; }
        if (!t.base && !(await placeTech(t))) return;
        if (!t.days.length) { toast(`${t.name} : cochez au moins un jour travaillé.`, 'error'); return; }
        const bad = parseAbsences(t.absences).bad;
        if (bad.length) { toast(`${t.name} : absence illisible « ${bad[0]} » (jj/mm/aaaa-jj/mm/aaaa).`, 'error', 7000); return; }
      }
      $('#p-run-note', main).textContent = 'Calcul…';
      await new Promise((r) => setTimeout(r, 30));
      const techs = st.techs.map((t) => ({ name: t.name, base: t.base, depts: cleanDepts(t.depts), days: t.days, minutes: Math.round(t.hours * 60), off: parseAbsences(t.absences).ranges }));
      const t0 = performance.now();
      st.res = planYear(live(), techs, { ...R, maxPerDay: R.maxPerDay || 0 });
      st.res.ms = Math.round(performance.now() - t0);
      st.res.techs.forEach((x, i) => { x.tech = st.techs[i]; x.color = COLORS[i % COLORS.length]; });
      st.created = null;
      $('#p-run-note', main).textContent = '';
      drawRes();
      $('#p-res', main).scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (err) { toast(err.message, 'error'); $('#p-run-note', main).textContent = ''; }
    finally { btn.disabled = false; }
  });

  // ---------- résultat ----------
  const resEl = $('#p-res', main);
  const byStop = () => new Map(st.stops.map((s) => [s.id, s]));
  let map = null;
  function drawRes() {
    map?.remove(); map = null;
    const res = st.res;
    resEl.hidden = !res;
    if (!res) { resEl.innerHTML = ''; return; }
    const S = byStop(), total = live().length, planned = Object.keys(res.byId).length;
    const excluded = st.rules.includeClosed ? [] : st.stops.filter((s) => s.closed);
    const months = [];
    for (let d = new Date(st.rules.from.slice(0, 7) + '-01T00:00:00Z'); d.toISOString().slice(0, 7) <= st.rules.to.slice(0, 7); d.setUTCMonth(d.getUTCMonth() + 1)) months.push(d.toISOString().slice(0, 7));
    const byMonth = (t) => { const m = {}; for (const day of t.days) m[day.date.slice(0, 7)] = (m[day.date.slice(0, 7)] || 0) + day.ids.length; return m; };
    resEl.innerHTML = `
      <h3>${icon('calendar')}Programmation proposée</h3>
      <div class="banner ${res.unplanned.length ? 'warn' : 'ok'}">${icon(res.unplanned.length ? 'alert' : 'check')}<span><b>${planned}</b> intervention${planned > 1 ? 's' : ''} programmée${planned > 1 ? 's' : ''} sur ${total}${res.unplanned.length ? ` · <b>${res.unplanned.length}</b> à placer à la main (voir plus bas)` : ''}${res.late.length ? ` · ${res.late.length} en retard (échéance dépassée, ou aucun jour travaillé possible avant) : programmée${res.late.length > 1 ? 's' : ''} au plus tôt` : ''}${res.unknownTechs.length ? ` · technicien inconnu dans le fichier : ${esc(res.unknownTechs.slice(0, 3).join(', '))}${res.unknownTechs.length > 3 ? '…' : ''} (réparti automatiquement)` : ''}</span></div>
      <div class="table-wrap"><table class="table plan-table">
        <thead><tr><th>Technicien</th><th class="r">Interventions</th><th class="r">Journées</th><th class="r">Charge moy. / journée</th><th class="r">Km estimés</th><th>Période</th><th></th></tr></thead>
        <tbody>${res.techs.map((t, i) => `<tr>
          <td><span class="plan-dot" style="background:${t.color}"></span><b>${esc(t.tech.name)}</b>${cleanDepts(t.tech.depts).length ? `<small class="muted plan-tsect">${esc(deptLabel(t.tech.depts))}</small>` : ''}</td>
          <td class="r">${t.count}</td><td class="r">${t.days.length} <small class="muted">/ ${t.workdays} j. travaillés</small></td>
          <td class="r">${t.days.length ? hm(t.minutes / t.days.length) : '—'}</td><td class="r">≈ ${t.km.toLocaleString('fr-FR')}</td>
          <td class="nowrap small">${t.days.length ? `${esc(fmtDate(t.days[0].date))} → ${esc(fmtDate(t.days.at(-1).date))}` : '—'}</td>
          <td class="nowrap">${t.count ? `<button class="btn small" data-csv="${i}" title="Fichier à ouvrir dans Excel ou à importer dans « Tournées » sur le téléphone du technicien">${icon('download')}Fichier</button>` : ''}</td></tr>`).join('')}</tbody>
      </table></div>
      <div class="table-wrap"><table class="table compact plan-months"><thead><tr><th>Par mois</th>${months.map((m) => `<th>${MONTHS[+m.slice(5, 7) - 1]}${months.length > 12 || m.slice(0, 4) !== months[0].slice(0, 4) ? ' ' + m.slice(2, 4) : ''}</th>`).join('')}</tr></thead>
        <tbody>${res.techs.map((t) => { const bm = byMonth(t); return `<tr><td class="nowrap"><span class="plan-dot" style="background:${t.color}"></span>${esc(t.tech.name)}</td>${months.map((m) => `<td class="${bm[m] ? '' : 'muted'}">${bm[m] ? `<span class="pm" style="background:${t.color}${t.color === COLORS[1] ? ';color:var(--ink)' : ''}">${bm[m]}</span>` : '·'}</td>`).join('')}</tr>`; }).join('')}</tbody></table></div>
      <div class="plan-actions">
        <button class="btn primary" id="r-create">${icon('route')}Créer les tournées (une par technicien)</button>
        <button class="btn" id="r-csv">${icon('download')}Tout exporter (Excel / CSV)</button>
        <span class="small muted">Calcul : ${res.ms} ms · trajets estimés à vol d'oiseau</span>
      </div>
      <div id="r-created"></div>
      <div class="plan-map" id="r-map"></div>
      ${res.techs.map((t) => `<details class="plan-days"><summary><span class="plan-dot" style="background:${t.color}"></span><b>${esc(t.tech.name)}</b> — ${t.days.length} journée${t.days.length > 1 ? 's' : ''}</summary>
        <div class="table-wrap"><table class="table compact"><thead><tr><th>Jour</th><th class="r">Interv.</th><th>Postes</th><th class="r">Durée</th><th class="r">Km</th></tr></thead><tbody>
        ${t.days.map((d) => `<tr><td class="nowrap">${esc(jour(d.date))}</td><td class="r">${d.ids.length}</td><td class="small">${d.ids.map((id) => { const s = S.get(id); return `${esc(s.city || title(s))}${s.time ? ` <span class="pill">RDV ${esc(s.time)}</span>` : ''}`; }).join(', ')}</td><td class="r nowrap">≈ ${hm(d.minutes)}</td><td class="r">≈ ${d.km}</td></tr>`).join('')}
        </tbody></table></div></details>`).join('')}
      ${res.unplanned.length ? `<h4>${icon('alert')}Non programmées (${res.unplanned.length})</h4>
        ${res.unplanned.some((u) => /complète/.test(u.reason)) ? `<p class="small muted">Faute de place avant l'échéance : augmentez « Au plus tôt (jours avant) », allongez la journée ou ajoutez un technicien.</p>` : ''}
        ${res.unplanned.some((u) => u.dept) ? `<p class="small muted">Hors secteur : ajoutez ces départements au secteur d'un technicien, ou cochez « Entraide entre secteurs ».</p>` : ''}
        <div class="table-wrap"><table class="table compact"><thead><tr><th>Poste</th><th>Commune</th><th>Date du fichier</th><th>Raison</th></tr></thead><tbody>
        ${res.unplanned.map((u) => { const s = S.get(u.id); return `<tr><td>${esc(title(s))}</td><td>${esc(s.city)}</td><td class="nowrap">${s.date ? esc(fmtDate(s.date)) : esc(s.dateText || '—')}${s.time ? ' · ' + esc(s.time) : ''}</td><td>${esc(u.reason)}</td></tr>`; }).join('')}
        </tbody></table></div>` : ''}
      ${excluded.length ? `<details class="plan-days"><summary>${icon('check')}<b>Exclues du fichier (${excluded.length})</b> — déjà clôturées, annulées ou inactives</summary>
        <div class="table-wrap"><table class="table compact"><thead><tr><th>Poste</th><th>Commune</th><th>Date du fichier</th><th>Dans le fichier</th></tr></thead><tbody>
        ${excluded.map((s) => `<tr><td>${esc(title(s))}</td><td>${esc(s.city)}</td><td class="nowrap">${esc(fileDate(s) || '—')}</td><td class="small">${esc(s.closed)}</td></tr>`).join('')}
        </tbody></table></div></details>` : ''}`;
    $$('[data-csv]', resEl).forEach((b) => b.addEventListener('click', () => exportCsv(+b.dataset.csv)));
    $('#r-csv', resEl).addEventListener('click', () => exportCsv(null));
    $('#r-create', resEl).addEventListener('click', createTours);
    drawCreated();
    drawMap();
  }

  async function drawMap() {
    const el = $('#r-map', resEl);
    if (!el) return;
    try {
      const L = await loadLeaflet();
      if (!el.isConnected) return;
      const layers = baseLayers(L);
      map = L.map(el, { layers: [layers.Plan], zoomControl: true, attributionControl: true, preferCanvas: true });
      const S = byStop(), pts = [];
      st.res.techs.forEach((t) => {
        for (const d of t.days) for (const id of d.ids) {
          const s = S.get(id);
          pts.push([s.lat, s.lon]);
          L.circleMarker([s.lat, s.lon], { radius: 6, color: '#fff', weight: 1.5, fillColor: t.color, fillOpacity: 0.95 })
            .bindPopup(`<b>${esc(title(s))}</b><br>${esc([s.postcode, s.city].filter(Boolean).join(' '))}<br>${esc(t.tech.name)} · ${esc(jour(d.date))}${s.date || s.month ? `<br><small>Date du fichier : ${esc(fileDate(s))}</small>` : ''}`).addTo(map);
        }
        if (t.tech.base) {
          pts.push([t.tech.base.lat, t.tech.base.lon]);
          L.marker([t.tech.base.lat, t.tech.base.lon], { icon: L.divIcon({ className: 'tp-pin-wrap', html: `<span class="tp-pin start" style="background:${t.color}">${icon('home')}</span>`, iconSize: [30, 30], iconAnchor: [15, 15] }), zIndexOffset: 500 })
            .bindTooltip(`Départ de ${esc(t.tech.name)}`).addTo(map);
        }
      });
      for (const u of st.res.unplanned) { const s = S.get(u.id); if (hasPos(s)) L.circleMarker([s.lat, s.lon], { radius: 6, color: '#b91c1c', weight: 2, fillColor: '#fff', fillOpacity: 1 }).bindPopup(`<b>${esc(title(s))}</b><br>Non programmée : ${esc(u.reason)}`).addTo(map); }
      if (pts.length) map.fitBounds(pts, { padding: [24, 24], maxZoom: 12 }); else map.setView([46.6, 2.4], 6);
    } catch (e) { el.innerHTML = `<div class="empty small">${icon('alert')}<p>Carte indisponible : ${esc(e.message)}</p></div>`; }
  }

  // ---------- sorties ----------
  const HEAD = ['Date', 'Heure de RDV', 'N° GI', 'Poste', 'Adresse', 'Code postal', 'Commune', 'N° de série', 'Type', 'Durée (min)', 'Client', 'Contact', 'Remarque', 'Latitude', 'Longitude'];
  const noteOf = (s) => [(s.date && s.date !== st.res.byId[s.id]?.date) || s.month ? `${st.rules.dateMode === 'deadline' ? 'Échéance' : 'Date prévue'} : ${fileDate(s)}` : '', s.note].filter(Boolean).join(' — ');
  const lineOf = (s, p) => [p ? fmtDate(p.date) : '', s.time, s.gi, s.site, s.address, s.postcode, s.city, s.serial, s.type, s.duration ?? '', s.client, s.contact, noteOf(s), hasPos(s) ? (+s.lat).toFixed(6) : '', hasPos(s) ? (+s.lon).toFixed(6) : ''];
  const csvOf = (rows) => '\uFEFF' + rows.map((r) => r.map((v) => { v = String(v ?? ''); return /[;"\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; }).join(';')).join('\r\n');
  const slug = (x) => String(x).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'technicien';
  const ordered = (t) => t.days.flatMap((d) => d.ids);
  function exportCsv(i) {
    const S = byStop(), res = st.res, period = `${st.rules.from.slice(0, 4)}`;
    if (i !== null) {
      const t = res.techs[i];
      const rows = [HEAD, ...ordered(t).map((id) => lineOf(S.get(id), res.byId[id]))];
      download(new Blob([csvOf(rows)], { type: 'text/csv;charset=utf-8' }), `planning-${period}-${slug(t.tech.name)}.csv`);
      return;
    }
    const rows = [['Technicien', ...HEAD]];
    for (const t of res.techs) for (const id of ordered(t)) rows.push([t.tech.name, ...lineOf(S.get(id), res.byId[id])]);
    for (const u of res.unplanned) rows.push(['À PROGRAMMER', ...lineOf(S.get(u.id), null).slice(0, 12), `${u.reason}${noteOf(S.get(u.id)) ? ' — ' + noteOf(S.get(u.id)) : ''}`, ...lineOf(S.get(u.id), null).slice(13)]);
    download(new Blob([csvOf(rows)], { type: 'text/csv;charset=utf-8' }), `planning-${period}-tous.csv`);
  }

  async function createTours() {
    const res = st.res, S = byStop();
    const withWork = res.techs.filter((t) => t.count);
    if (!withWork.length) return;
    const ok = await modal({
      title: 'Créer les tournées',
      body: `<p>${withWork.length} tournée${withWork.length > 1 ? 's' : ''} ${withWork.length > 1 ? 'vont être créées' : 'va être créée'} dans « Tournées », une par technicien, avec la date de chaque intervention : ${withWork.map((t) => `<b>${esc(t.tech.name)}</b> (${t.count})`).join(', ')}.</p>
        <p class="small muted">${STATIC ? `${icon('info')} Sans serveur, ces tournées restent sur cet appareil. Pour le téléphone d'un technicien : bouton « Fichier » à côté de son nom, puis « Tournées » › importer ce fichier sur son téléphone.` : `${icon('info')} Les tournées sont créées dans votre compte.`}</p>`,
      actions: [{ label: 'Annuler', value: false }, { label: 'Créer', kind: 'primary', value: true }],
    });
    if (!ok) return;
    const created = [];
    try {
      for (const t of withWork) {
        const stops = ordered(t).map((id) => {
          const s = S.get(id), p = res.byId[id];
          return { ...s, ...(st.rules.dateMode === 'deadline' && s.date ? { due: s.date } : {}), date: p.date, day: null, done: false, note: noteOf(s).slice(0, 300) };
        });
        const R = st.rules;
        const r = await post('/tours', {
          name: `Planning ${fmtDate(R.from)} – ${fmtDate(R.to)} · ${t.tech.name}`.slice(0, 120),
          data: { stops, start: { label: t.tech.base.label, lat: t.tech.base.lat, lon: t.tech.base.lon }, roundTrip: R.roundTrip,
            plan: { objective: 'balanced', startTime: t.tech.start || '08:00', onsite: R.onsite, onsiteByType: R.onsiteByType }, source: { file: st.file || '', sheet: 'Planification' } },
        });
        created.push({ id: r.id, name: t.tech.name, color: t.color });
      }
      toast(`${created.length} tournée${created.length > 1 ? 's' : ''} créée${created.length > 1 ? 's' : ''}`, 'success');
    } catch (e) { toast(e.message, 'error', 8000); }
    st.created = created;
    drawCreated();
  }
  function drawCreated() {
    const box = $('#r-created', resEl);
    if (!box || !st.created?.length) return;
    box.innerHTML = `<div class="banner ok">${icon('check')}<span>Tournées créées : ${st.created.map((c) => `<a href="/tournees/${c.id}"><span class="plan-dot" style="background:${c.color}"></span>${esc(c.name)}</a>`).join(' · ')}. Chaque tournée s'ouvre sur la prochaine journée prévue (ordre par la route, feuille de route, Waze ou Google Maps).</span></div>`;
  }

  if (!st.rules.from || !st.rules.to) Object.assign(st.rules, autoPeriod(live()));
  drawFile(); drawTechs(); drawRules(); drawRes();
  if (st.stops.some((s) => s.geo === 'pending')) geocodePending();
  // points de départ pas encore placés (première ouverture, démo) : recherchés tout de suite
  for (const t of st.techs.filter((x) => x.address && !x.base)) placeTech(t, { quiet: true });
}
