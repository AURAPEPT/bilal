// Tournées : liste, import d'un fichier Excel / CSV d'interventions et choix des colonnes
import { get, post, del, readFile } from '../api.js';
import { $, esc, icon, toast, fmtDate, fmtDateTime, confirmBox, download } from '../util.js';
import { navigate, can } from '../main.js';
import { TOUR_FIELDS, rowsToStops, detectColumns } from '../../shared/tour.js';

const colName = (i) => { let s = ''; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
const shown = (v) => (v === null || v === undefined ? '' : String(v));

export default async function tours(main) {
  main.innerHTML = `
  <div class="page-head"><div><h1>Tournées</h1><div class="sub muted">Importez le fichier Excel de vos interventions : les postes sont placés sur la carte et un ordre de passage vous est proposé.</div></div>
    <div class="actions"><a class="btn" href="/avancement">${icon('activity')}Avancement de l'année</a>
    ${can('responsable') ? `<a class="btn" href="/planification">${icon('calendar')}Programmer l'année (plusieurs techniciens)</a>` : ''}</div></div>
  <section class="card" id="import">
    <h3>${icon('upload')}Nouvelle tournée</h3>
    <div class="drop" id="drop" tabindex="0" role="button" aria-label="Choisir le fichier des interventions">
      ${icon('sheet')}<p><b>Déposez le fichier des interventions ici</b> ou cliquez pour le choisir<br><small class="muted">Excel (.xlsx, .xlsm) ou CSV — une ligne par intervention</small></p>
      <input type="file" id="file" hidden>
    </div>
    <p class="small muted">Colonnes reconnues automatiquement (modifiables ensuite) : poste ou site, adresse, code postal, commune, date, n° de série, type, client, contact, remarque, et coordonnées GPS si vous les avez.
      <button class="linklike" id="example">Télécharger un exemple de fichier</button></p>
    <div id="step"></div>
  </section>
  <section class="card no-pad"><div class="card-head pad"><h3>${icon('route')}Mes tournées</h3></div><div id="list"><div class="loader small"><span></span></div></div></section>`;

  const drop = $('#drop', main), file = $('#file', main), step = $('#step', main);
  if (!matchMedia('(pointer: coarse)').matches) file.accept = '.xlsx,.xlsm,.csv,.txt';
  drop.onclick = () => file.click();
  drop.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); file.click(); } };
  drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files[0]) parse(e.dataTransfer.files[0]); };
  file.onchange = () => { const f = file.files[0]; file.value = ''; if (f) parse(f); };
  $('#example', main).onclick = () => {
    // exemple 100 % fictif (séparateur « ; », lisible par Excel)
    const rows = [
      ['Date', 'Poste', 'Adresse', 'Code postal', 'Commune', 'N° de série', 'Type', 'Client', 'Remarque'],
      ['12/01/2027', 'Poste de détente Exemple 1', "1 rue de l'Exemple", '51100', 'Reims', '1234500001', 'VPE', 'Client Exemple', 'Clé au gardien'],
      ['12/01/2027', 'Poste de détente Exemple 2', '2 avenue Fictive', '51200', 'Épernay', '1234500002', 'VPE', 'Client Exemple', ''],
      ['13/01/2027', 'Poste de détente Exemple 3', '', '51000', 'Châlons-en-Champagne', '1234500003', 'MES', 'Client Exemple', 'Sans adresse : placé au centre de la commune'],
    ];
    const csv = '\uFEFF' + rows.map((r) => r.map((v) => (/[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)).join(';')).join('\r\n');
    download(new Blob([csv], { type: 'text/csv;charset=utf-8' }), 'exemple-tournee.csv');
  };

  async function loadList() {
    const box = $('#list', main);
    try {
      const { rows } = await get('/tours');
      box.innerHTML = rows.length ? `<div class="tour-list">${rows.map((t) => `
        <a class="tour-item" href="/tournees/${t.id}">
          <span class="tour-ico">${icon('route')}</span>
          <span class="tour-main"><b>${esc(t.name)}</b>
            <small class="muted">${t.count} arrêt${t.count > 1 ? 's' : ''}${t.first ? ` · du ${esc(fmtDate(t.first))} au ${esc(fmtDate(t.last))}` : ''}${t.located < t.count ? ` · ${t.count - t.located} à placer` : ''}${can('responsable') && t.owner ? ` · ${esc(t.owner)}` : ''}</small></span>
          <span class="tour-prog" title="${t.done} fait${t.done > 1 ? 's' : ''} sur ${t.count}"><i style="width:${t.count ? Math.round((100 * t.done) / t.count) : 0}%"></i></span>
          <small class="muted nowrap tour-date">${esc(fmtDateTime(t.updated_at))}</small>
          ${icon('chevron')}
        </a>`).join('')}</div>`
        : `<div class="empty small">${icon('route')}<p>Aucune tournée pour l'instant. Importez votre fichier d'interventions ci-dessus.</p></div>`;
    } catch (e) { box.innerHTML = `<div class="banner error">${icon('alert')}<span>${esc(e.message)}</span></div>`; }
  }

  async function parse(f) {
    step.innerHTML = '<div class="loader small"><span></span></div>';
    let buf;
    try { buf = await readFile(f); } catch (e) { step.innerHTML = `<div class="banner error">${icon('alert')}<span>${esc(e.message)}</span></div>`; return; }
    try {
      const { sheets } = await post('/tours/parse', buf);
      mapColumns(step, f.name || 'interventions', sheets, {
        actionLabel: 'Créer la tournée',
        onAction: async (stops, { name, sheet }) => {
          const r = await post('/tours', { name, data: { stops, source: { file: f.name || 'interventions', sheet } } });
          navigate(`/tournees/${r.id}`);
        },
      });
    } catch (e) { step.innerHTML = `<div class="banner error">${icon('alert')}<span>${esc(e.message)}</span></div>`; }
  }

  await loadList();
}

// choix de la feuille et des colonnes, aperçu, puis action (tournée ou programmation annuelle)
export function mapColumns(step, fileName, sheets, { planning = false, actionLabel, actionIcon = 'route', onAction }) {
    const FIELDS = TOUR_FIELDS.filter((fd) => planning || !fd.planOnly);
    // feuille la plus prometteuse : le plus de colonnes reconnues
    let si = sheets.reduce((b, s, i) => (Object.keys(s.map).length > Object.keys(sheets[b].map).length ? i : b), 0);
    let sh, map, headerRow;
    const pick = (i) => { si = i; sh = sheets[i]; ({ map, headerRow } = sh.headerRow >= 0 ? { map: { ...sh.map }, headerRow: sh.headerRow } : { map: {}, headerRow: 0 }); };
    pick(si);
    const draw = () => {
      const width = Math.max(1, ...sh.rows.slice(0, 50).map((r) => (r || []).length));
      const head = sh.rows[headerRow] || [];
      const cols = Array.from({ length: width }, (_, i) => `<option value="${i}">${colName(i)}${shown(head[i]) ? ' · ' + esc(shown(head[i]).slice(0, 40)) : ''}</option>`).join('');
      const stops = rowsToStops(sh.rows, headerRow, map);
      const noPlace = !['site', 'address', 'city', 'gps', 'lat'].some((k) => map[k] !== undefined);
      step.innerHTML = `
      <div class="tour-map-step">
        <h4>${icon('check')}Fichier lu : « ${esc(fileName)} »</h4>
        <div class="field-grid">
          ${sheets.length > 1 ? `<label class="field w-lg"><span class="lbl">Feuille</span><select id="sheet">${sheets.map((s, i) => `<option value="${i}" ${i === si ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>` : ''}
          <label class="field w-sm"><span class="lbl">Ligne des titres</span><input id="hrow" type="number" min="1" max="15" value="${headerRow + 1}"></label>
          ${planning ? '' : `<label class="field w-lg"><span class="lbl">Nom de la tournée</span><input id="tname" maxlength="120" value="${esc(fileName.replace(/\.(xlsx|xlsm|csv|txt)$/i, ''))}"></label>`}
        </div>
        <div class="tour-cols">${FIELDS.map((fd) => `<label class="field"><span class="lbl">${esc(fd.label)}</span>
          <select data-k="${fd.key}"><option value="">— aucune —</option>${cols}</select></label>`).join('')}</div>
        ${noPlace ? `<div class="banner warn">${icon('alert')}<span>Indiquez au moins la colonne du poste, de l'adresse ou de la commune.</span></div>` : ''}
        <div class="sub muted small tour-count"><b>${stops.length}</b> intervention${stops.length > 1 ? 's' : ''} trouvée${stops.length > 1 ? 's' : ''}${sh.truncated ? ' (3 000 premières lignes)' : ''} · aperçu :</div>
        <div class="table-wrap"><table class="table compact"><thead><tr><th>Date</th><th>RDV</th><th>N° GI</th><th>Poste / site</th><th>Adresse</th><th>CP</th><th>Commune</th><th>N° de série</th><th>Type</th><th>Durée</th>${planning ? '<th>Technicien</th>' : ''}</tr></thead>
          <tbody>${stops.slice(0, 6).map((s) => `<tr><td class="nowrap">${esc(s.date ? fmtDate(s.date) : s.dateText || '')}</td><td class="nowrap">${esc(s.time)}</td><td class="mono nowrap">${esc(s.gi)}</td><td>${esc(s.site)}</td><td>${esc(s.address)}</td><td>${esc(s.postcode)}</td><td>${esc(s.city)}</td><td class="mono">${esc(s.serial)}</td><td>${esc(s.type)}</td><td class="nowrap">${s.duration != null ? s.duration + ' min' : ''}</td>${planning ? `<td>${esc(s.tech || '')}</td>` : ''}</tr>`).join('')
            || '<tr><td colspan="11" class="muted">Aucune ligne exploitable avec ces colonnes.</td></tr>'}</tbody></table></div>
        <p class="small muted">${icon('info')} Pour placer les postes sur la carte, les adresses (pas les autres colonnes) sont envoyées au service de géocodage de l'IGN (Géoplateforme, service public). Les lignes qui ont déjà des coordonnées GPS ne sont pas envoyées. Pour les temps de trajet, seules les positions sur la carte sont envoyées au service d'itinéraire de l'IGN.</p>
        <div class="row"><button class="btn primary" id="create" ${stops.length && !noPlace ? '' : 'disabled'}>${icon(actionIcon)}${esc(actionLabel)}</button><button class="btn ghost" id="cancel">Annuler</button></div>
      </div>`;
      step.querySelectorAll('select[data-k]').forEach((sel) => { sel.value = map[sel.dataset.k] ?? ''; });
      $('#sheet', step)?.addEventListener('change', (e) => { pick(+e.target.value); draw(); });
      $('#hrow', step).addEventListener('change', (e) => {
        headerRow = Math.min(14, Math.max(0, (+e.target.value || 1) - 1));
        const d = detectColumns([sh.rows[headerRow] || []]);
        map = d.headerRow === 0 ? d.map : {};
        draw();
      });
      step.querySelectorAll('select[data-k]').forEach((sel) => sel.addEventListener('change', () => {
        if (sel.value === '') delete map[sel.dataset.k]; else map[sel.dataset.k] = +sel.value;
        draw();
      }));
      $('#cancel', step).onclick = () => { step.innerHTML = ''; };
      $('#create', step).onclick = async (e) => {
        const name = planning ? '' : $('#tname', step).value.trim();
        if (!planning && !name) { toast('Donnez un nom à la tournée.', 'error'); return; }
        const btn = e.currentTarget;
        btn.disabled = true;
        try { await onAction(stops, { name, sheet: sh.name }); } catch (err) { btn.disabled = false; toast(err.message, 'error'); }
      };
    };
    draw();
    step.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

export async function deleteTour(id, name) {
  if (!(await confirmBox('Supprimer la tournée', `La tournée « ${name} » sera supprimée (les rapports ne sont pas touchés).`, 'Supprimer', 'danger'))) return false;
  await del(`/tours/${id}`);
  return true;
}
