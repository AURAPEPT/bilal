// Parc d'appareils (GMAO) : DCVG et compteurs, échéances
import { get } from '../api.js';
import { setPageUrl } from '../env.js';
import { $, esc, icon, debounce, fmtDate, sanctionBadge, toast } from '../util.js';
import { navigate } from '../main.js';

export default async function equipment(main, params, query) {
  const f = { kind: query.get('kind') === 'compteur' ? 'compteur' : 'dcvg', q: query.get('q') || '', due: query.get('due') === '1' };
  main.innerHTML = `
  <div class="page-head"><div><h1>Appareils</h1><div class="sub muted" id="count"></div></div></div>
  <div class="card filters">
    <div class="seg" role="tablist">
      <button data-kind="dcvg">${icon('cpu')}DCVG</button><button data-kind="compteur">${icon('meter')}Compteurs</button>
    </div>
    <div class="search inline grow">${icon('search')}<input id="q" type="search" placeholder="N° de série, client, site, PDC, modèle…" value="${esc(f.q)}" aria-label="Rechercher un appareil"></div>
    <label class="check"><input type="checkbox" id="due" ${f.due ? 'checked' : ''}><span>Échéance &lt; 60 jours</span></label>
  </div>
  <div class="card no-pad"><div class="table-wrap"><table class="table fold"><thead id="th"></thead><tbody id="tb"></tbody></table></div></div>`;

  const tb = $('#tb', main);
  async function load() {
    $$seg();
    const qs = new URLSearchParams({ kind: f.kind });
    if (f.q) qs.set('q', f.q);
    if (f.due) qs.set('due', '1');
    setPageUrl('/appareils?' + qs, { replace: true });
    const r = await get('/equipment?' + qs);
    $('#count', main).textContent = `${r.total} appareil${r.total > 1 ? 's' : ''}`;
    const dc = f.kind === 'dcvg';
    $('#th', main).innerHTML = `<tr><th>N° de série</th><th>${dc ? 'Modèle' : 'Désignation'}</th><th>Client / site</th><th>${dc ? 'Compteur associé' : 'DCVG associé'}</th><th>Dernière vérif.</th><th>Sanction</th><th>Prochaine VPE<br>DCVG</th><th>Prochaine VPE<br>compteur</th><th class="r">Rapports</th></tr>`;
    tb.innerHTML = r.rows.map((e) => `<tr class="click" data-href="/appareils/${e.kind}/${encodeURIComponent(e.serial)}" tabindex="0">
      <td class="f-num"><a class="mono strong" href="/appareils/${e.kind}/${encodeURIComponent(e.serial)}">${esc(e.serial)}</a></td>
      <td class="f-b">${esc(e.fabricant || '')} ${esc(e.ident || '')}${dc && e.conversion ? `<br><small class="tag">${esc(e.conversion)}</small>` : e.calibre ? `<br><small class="muted">${esc(e.calibre)}</small>` : ''}</td>
      <td class="f-row"><b>${esc(e.client || '')}</b><br><small class="muted">${esc(e.site || '')}</small></td>
      <td class="mono small f-row" data-l="${dc ? 'Compteur associé' : 'DCVG associé'}">${esc(e.linked || '')}</td>
      <td class="nowrap f-end f-b">${esc(fmtDate(e.lastDate))}</td>
      <td class="f-end f-a">${sanctionBadge(e.lastSanction, e.lastStatus)}</td>
      <td class="f-stack" data-l="Prochaine VPE DCVG">${dueCell(e.nextVPE)}</td><td class="f-end f-stack" data-l="Prochaine VPE compteur">${dueCell(e.nextCompteurVP)}</td>
      <td class="r" data-l="Rapports">${e.count}</td></tr>`).join('') || `<tr><td colspan="9"><div class="empty small">${icon('cpu')}<p>Aucun appareil. Les appareils apparaissent automatiquement dès qu'un rapport est enregistré.</p></div></td></tr>`;
  }
  function $$seg() { main.querySelectorAll('.seg [data-kind]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.kind === f.kind))); }
  main.querySelector('.seg').addEventListener('click', (e) => { const b = e.target.closest('[data-kind]'); if (b) { f.kind = b.dataset.kind; load(); } });
  $('#q', main).addEventListener('input', debounce((e) => { f.q = e.target.value.trim(); load().catch((err) => toast(err.message, 'error')); }, 250));
  $('#due', main).addEventListener('change', (e) => { f.due = e.target.checked; load(); });
  tb.addEventListener('click', (e) => { const tr = e.target.closest('tr[data-href]'); if (tr && !e.target.closest('a')) navigate(tr.dataset.href); });
  tb.addEventListener('keydown', (e) => { const tr = e.target.closest('tr[data-href]'); if (tr && e.key === 'Enter') navigate(tr.dataset.href); });
  await load();
}

export function dueCell(iso) {
  if (!iso) return '<span class="muted">—</span>';
  const today = new Date().toISOString().slice(0, 10);
  const soon = new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10);
  const cls = iso < today ? 'pill-ko' : iso <= soon ? 'pill-warn' : 'pill-ok';
  return `<span class="pill ${cls}">${esc(fmtDate(iso))}</span>`;
}
