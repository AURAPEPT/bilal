// Clients (demandeurs) et sites
import { get, put, readFile } from '../api.js';
import { setPageUrl } from '../env.js';
import { $, esc, icon, debounce, fmtDate, modal, toast } from '../util.js';
import { can } from '../main.js';

// Copier-coller depuis Excel (tabulations) ou CSV (; ou ,) : Nom | Adresse | Département
export function parseClients(text) {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const sep = (l) => (l.includes('\t') ? '\t' : l.includes(';') ? ';' : ',');
  const rows = lines.map((l) => l.split(sep(l)).map((c) => c.trim().replace(/^"(.*)"$/, '$1')));
  if (rows.length && /^(nom|client|demandeur|raison)/i.test(rows[0][0] || '')) rows.shift();
  return rows.filter((r) => r[0]).map((r) => ({ name: r[0], address: r[1] || '', departement: (r[2] || '').replace(/\.0$/, '') }));
}

export default async function clients(main, params, query) {
  let q = query.get('q') || '';
  main.innerHTML = `
  <div class="page-head"><div><h1>Clients & sites</h1><div class="sub muted" id="count"></div></div>
    ${can('admin') ? `<div class="actions"><button class="btn" id="import">${icon('list')}Gérer la liste des clients</button></div>` : ''}</div>
  <div class="card filters"><div class="search inline grow">${icon('search')}<input id="q" type="search" placeholder="Client, adresse, site, détenteur, n° de série…" value="${esc(q)}" aria-label="Rechercher un client"></div></div>
  <div class="client-grid" id="list"></div>`;
  async function load() {
    const r = await get('/clients?q=' + encodeURIComponent(q));
    $('#count', main).textContent = `${r.rows.length} client${r.rows.length > 1 ? 's' : ''}`;
    $('#list', main).innerHTML = r.rows.map((c) => `<article class="card client">
      <header><span class="avatar sq">${esc(c.name.slice(0, 2).toUpperCase())}</span><div><h3>${esc(c.name)}</h3><small class="muted">${esc(c.address || '')}${c.departement ? ` (${esc(c.departement)})` : ''}</small></div></header>
      <div class="client-stats"><div><b>${c.reports}</b><span>rapports</span></div><div><b>${c.sites.length}</b><span>sites</span></div><div><b>${c.equipment.length}</b><span>DCVG</span></div></div>
      <div class="kv"><span>Dernière intervention</span><b>${c.lastDate ? esc(fmtDate(c.lastDate)) : '<span class="muted">aucune</span>'}</b></div>
      ${c.sites.length ? `<details><summary>Sites</summary><ul class="plain">${c.sites.slice(0, 30).map((s) => `<li>${icon('map')}${esc(s)}</li>`).join('')}</ul></details>` : ''}
      ${c.equipment.length ? `<details><summary>Appareils</summary><div class="chips">${c.equipment.slice(0, 40).map((s) => `<a class="chip mono" href="/appareils/dcvg/${encodeURIComponent(s)}">${esc(s)}</a>`).join('')}</div></details>` : ''}
      <footer>${c.reports ? `<a class="btn small" href="/rapports?q=${encodeURIComponent(c.name)}">${icon('file')}Rapports</a>` : '<span class="muted small">Importé — aucun rapport</span>'}</footer>
    </article>`).join('') || `<div class="empty">${icon('building')}<p>Aucun client. Ils apparaissent dès qu'un rapport est enregistré${can('admin') ? ', ou importez votre liste' : ''}.</p></div>`;
  }
  $('#q', main).addEventListener('input', debounce((e) => { q = e.target.value.trim(); setPageUrl('/clients' + (q ? '?q=' + encodeURIComponent(q) : ''), { replace: true }); load(); }, 250));
  $('#import', main)?.addEventListener('click', () => importDialog().then((ok) => ok && load()));
  await load();
}

async function importDialog() {
  const cur = await get('/admin/client-directory');
  return modal({
    title: 'Liste des clients proposés à la saisie',
    wide: true,
    body: `<p>Liste actuelle (menu « Nom du demandeur ») : ${cur.rows.map((r) => `<span class="tag">${esc(r.name)}</span>`).join(' ') || '<span class="muted">vide</span>'}</p>
      <p>Pour la changer : dans Excel, sélectionnez les colonnes <b>Nom du client</b>, <b>Adresse</b>, <b>Département</b> (dans cet ordre), copiez puis collez ci-dessous. Un fichier CSV (séparateur « ; ») fonctionne aussi. La ligne d'en-tête est ignorée.</p>
      <label class="field full"><textarea id="cl-text" rows="10" class="mono" placeholder="GRDF TOULOUSE&#9;12 avenue de Lyon 31000 Toulouse&#9;31"></textarea></label>
      <label class="btn small">${icon('upload')}Ouvrir un fichier CSV<input type="file" id="cl-file" accept=".csv,.txt,text/csv,text/plain" hidden></label>
      <p class="small" id="cl-preview">Liste actuelle : ${cur.rows.length} client(s).</p>
      <label class="check"><input type="checkbox" id="cl-merge" checked><span>Ajouter à la liste actuelle (décocher pour la remplacer entièrement)</span></label>
      <p class="muted small">Seuls ces clients sont proposés dans « Nom du demandeur » ; l'adresse et le département sont remplis automatiquement s'ils sont indiqués.</p>`,
    onOpen: (w) => {
      const ta = w.querySelector('#cl-text');
      const prev = w.querySelector('#cl-preview');
      const upd = () => {
        const rows = parseClients(ta.value);
        prev.innerHTML = rows.length ? `<b>${rows.length} client(s) reconnu(s)</b>, par exemple : ${rows.slice(0, 3).map((r) => `<span class="tag">${esc(r.name)}</span>`).join(' ')}` : `Liste actuelle : ${cur.rows.length} client(s).`;
      };
      ta.addEventListener('input', upd);
      w.querySelector('#cl-file').addEventListener('change', async (e) => {
        const f = e.target.files[0];
        if (!f) return;
        let buf;
        try { buf = await readFile(f); } catch (err) { e.target.value = ''; toast(err.message, 'error', 8000); return; }
        let txt = new TextDecoder('utf-8').decode(buf);
        if (txt.includes('�')) txt = new TextDecoder('windows-1252').decode(buf); // CSV enregistré par Excel
        ta.value = txt;
        upd();
      });
    },
    actions: [{ label: 'Annuler', value: false }, {
      label: 'Importer', kind: 'primary',
      onClick: async (w) => {
        const rows = parseClients(w.querySelector('#cl-text').value);
        if (!rows.length) { toast('Aucun client reconnu dans le texte collé.', 'error'); return false; }
        const r = await put('/admin/client-directory', { rows, mode: w.querySelector('#cl-merge').checked ? 'merge' : 'replace' });
        toast(`Annuaire enregistré : ${r.count} client(s)`, 'success');
        return true;
      },
    }],
  });
}
