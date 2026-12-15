// Clients (demandeurs) et sites
import { get } from '../api.js';
import { $, esc, icon, debounce, fmtDate } from '../util.js';

export default async function clients(main, params, query) {
  let q = query.get('q') || '';
  main.innerHTML = `
  <div class="page-head"><div><h1>Clients & sites</h1><div class="sub muted" id="count"></div></div></div>
  <div class="card filters"><div class="search inline grow">${icon('search')}<input id="q" type="search" placeholder="Client, adresse, site, détenteur, n° de série…" value="${esc(q)}" aria-label="Rechercher un client"></div></div>
  <div class="client-grid" id="list"></div>`;
  async function load() {
    const r = await get('/clients?q=' + encodeURIComponent(q));
    $('#count', main).textContent = `${r.rows.length} client${r.rows.length > 1 ? 's' : ''}`;
    $('#list', main).innerHTML = r.rows.map((c) => `<article class="card client">
      <header><span class="avatar sq">${esc(c.name.slice(0, 2).toUpperCase())}</span><div><h3>${esc(c.name)}</h3><small class="muted">${esc(c.address || '')}</small></div></header>
      <div class="client-stats"><div><b>${c.reports}</b><span>rapports</span></div><div><b>${c.sites.length}</b><span>sites</span></div><div><b>${c.equipment.length}</b><span>DCVG</span></div></div>
      <div class="kv"><span>Dernière intervention</span><b>${esc(fmtDate(c.lastDate))}</b></div>
      ${c.sites.length ? `<details><summary>Sites</summary><ul class="plain">${c.sites.slice(0, 30).map((s) => `<li>${icon('map')}${esc(s)}</li>`).join('')}</ul></details>` : ''}
      ${c.equipment.length ? `<details><summary>Appareils</summary><div class="chips">${c.equipment.slice(0, 40).map((s) => `<a class="chip mono" href="/appareils/dcvg/${encodeURIComponent(s)}">${esc(s)}</a>`).join('')}</div></details>` : ''}
      <footer><a class="btn small" href="/rapports?q=${encodeURIComponent(c.name)}">${icon('file')}Rapports</a></footer>
    </article>`).join('') || `<div class="empty">${icon('building')}<p>Aucun client. Ils apparaissent dès qu'un rapport est enregistré.</p></div>`;
  }
  $('#q', main).addEventListener('input', debounce((e) => { q = e.target.value.trim(); history.replaceState({}, '', '/clients' + (q ? '?q=' + encodeURIComponent(q) : '')); load(); }, 250));
  await load();
}
