// Historique des rapports : recherche et filtres
import { get, api } from '../api.js';
import { setPageUrl } from '../env.js';
import { $, esc, icon, debounce, fmtDate, fmtPct, sanctionBadge, statusBadge, TYPE_LABELS, toast, download } from '../util.js';
import { can, navigate } from '../main.js';

const PAGE = 50;

export default async function reports(main, params, query) {
  const techs = await get('/users/technicians');
  const f = {
    q: query.get('q') || '', type: query.get('type') || '', sanction: query.get('sanction') || '', status: query.get('status') || '',
    tech: query.get('tech') || '', from: query.get('from') || '', to: query.get('to') || '', serial: query.get('serial') || '',
  };
  let offset = 0;

  main.innerHTML = `
  <div class="page-head">
    <div><h1>Rapports</h1><div class="sub muted" id="count"></div></div>
    <div class="actions">
      ${can('responsable') ? `<button class="btn" id="export-base">${icon('download')}Exporter la base (.xlsm)</button>` : ''}
      <a class="btn primary" href="/rapports/nouveau">${icon('plus')}Nouveau rapport</a>
    </div>
  </div>
  <form class="card filters" id="filters">
    <div class="search inline grow">${icon('search')}<input name="q" type="search" placeholder="N° de rapport, n° de série, client, site, PDC…" value="${esc(f.q)}" aria-label="Rechercher"></div>
    <select name="type" aria-label="Type"><option value="">Tous types</option>${Object.entries(TYPE_LABELS).map(([k, v]) => `<option value="${k}" ${f.type === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>
    <select name="sanction" aria-label="Sanction"><option value="">Toutes sanctions</option><option value="conforme" ${f.sanction === 'conforme' ? 'selected' : ''}>Conforme</option><option value="refuse" ${f.sanction === 'refuse' ? 'selected' : ''}>Refusé</option></select>
    <select name="status" aria-label="Statut"><option value="">Brouillons + validés</option><option value="valide" ${f.status === 'valide' ? 'selected' : ''}>Validés</option><option value="brouillon" ${f.status === 'brouillon' ? 'selected' : ''}>Brouillons</option><option value="annule" ${f.status === 'annule' ? 'selected' : ''}>Annulés</option></select>
    <select name="tech" aria-label="Technicien"><option value="">Tous techniciens</option>${techs.map((t) => `<option value="${t.id}" ${String(t.id) === f.tech ? 'selected' : ''}>${esc(t.full_name)}</option>`).join('')}</select>
    <label class="date-f"><span>Du</span><input type="date" name="from" value="${esc(f.from)}"></label>
    <label class="date-f"><span>au</span><input type="date" name="to" value="${esc(f.to)}"></label>
    <button type="button" class="btn ghost" id="reset">Réinitialiser</button>
  </form>
  <div class="card no-pad"><div class="table-wrap"><table class="table fold" id="tbl">
    <thead><tr><th>N° de rapport</th><th>Date</th><th>Type</th><th>Client / site</th><th>Appareil</th><th class="r">Erreur</th><th class="r">Incert.</th><th>Sanction</th><th>Technicien</th></tr></thead>
    <tbody></tbody></table></div>
    <div class="table-foot" id="foot"></div>
  </div>`;

  const form = $('#filters', main);
  const tbody = $('#tbl tbody', main);

  async function load(append = false) {
    if (!append) offset = 0;
    const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v));
    setPageUrl('/rapports' + (qs.toString() ? '?' + qs : ''), { replace: true });
    qs.set('limit', PAGE); qs.set('offset', offset);
    if (!append) tbody.innerHTML = `<tr><td colspan="9"><div class="loader small"><span></span></div></td></tr>`;
    const r = await get('/reports?' + qs);
    const rows = r.rows.map((x) => `<tr class="click" data-href="/rapports/${x.id}" tabindex="0">
      <td class="f-row f-num"><a href="/rapports/${x.id}" class="mono strong">${esc(x.doc_number || 'Brouillon #' + x.id)}</a><br>${statusBadge(x.status)}${x.superseded_by_id ? ' <small class="muted">remplacé</small>' : ''}</td>
      <td class="nowrap f-a">${esc(fmtDate(x.verif_date))}</td>
      <td class="f-end f-z"><span class="tag">${esc(x.type_code || '—')}</span></td>
      <td><b>${esc(x.demandeur || '')}</b><br><small class="muted">${esc(x.site || '')}</small></td>
      <td class="f-end"><span class="mono">${esc(x.dcvg_serial || '')}</span><br><small class="muted">${esc(x.dcvg_ident || '')}</small></td>
      <td class="r mono" data-l="Erreur">${esc(fmtPct(x.error, 2))}</td>
      <td class="r mono f-end" data-l="Incert.">${x.uncertainty !== null ? '± ' + esc(fmtPct(x.uncertainty, 2)) : ''}</td>
      <td class="f-end f-b">${x.status === 'brouillon' ? '<span class="muted small">provisoire</span><br>' : ''}${sanctionBadge(x.sanction, x.status)}</td>
      <td class="small">${esc(x.technician || '')}</td></tr>`).join('');
    if (append) tbody.insertAdjacentHTML('beforeend', rows); else tbody.innerHTML = rows || `<tr><td colspan="9"><div class="empty small">${icon('search')}<p>Aucun rapport ne correspond à ces critères.</p></div></td></tr>`;
    offset += r.rows.length;
    $('#count', main).textContent = `${r.total} rapport${r.total > 1 ? 's' : ''}`;
    $('#foot', main).innerHTML = offset < r.total ? `<button class="btn" id="more">Afficher plus (${r.total - offset} restants)</button>` : '';
    $('#more', main)?.addEventListener('click', () => load(true));
  }

  const reload = debounce(() => load().catch((e) => toast(e.message, 'error')), 250);
  form.addEventListener('input', (e) => { f[e.target.name] = e.target.value; reload(); });
  form.addEventListener('submit', (e) => e.preventDefault());
  $('#reset', main).onclick = () => { for (const k of Object.keys(f)) f[k] = ''; form.reset(); for (const el of form.elements) if (el.name) el.value = ''; load(); };
  tbody.addEventListener('click', (e) => { const tr = e.target.closest('tr[data-href]'); if (tr && !e.target.closest('a')) navigate(tr.dataset.href); });
  tbody.addEventListener('keydown', (e) => { const tr = e.target.closest('tr[data-href]'); if (tr && e.key === 'Enter') navigate(tr.dataset.href); });
  $('#export-base', main)?.addEventListener('click', async (e) => {
    const b = e.currentTarget;
    b.disabled = true;
    try {
      const res = await api('/export/base.xlsm', { raw: true });
      download(await res.blob(), `Base Report-dresser ${new Date().toISOString().slice(0, 10)}.xlsm`);
    } catch (err) { toast(err.message, 'error'); }
    b.disabled = false;
  });
  await load();
}
