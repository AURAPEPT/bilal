// Parc d'appareils (GMAO) : DCVG et compteurs, échéances
import { get, post } from '../api.js';
import { setPageUrl } from '../env.js';
import { $, esc, icon, debounce, fmtDate, sanctionBadge, toast, modal } from '../util.js';
import { navigate } from '../main.js';

export default async function equipment(main, params, query) {
  const f = { kind: query.get('kind') === 'compteur' ? 'compteur' : 'dcvg', q: query.get('q') || '', due: query.get('due') === '1' };
  main.innerHTML = `
  <div class="page-head"><div><h1>Appareils</h1><div class="sub muted" id="count"></div></div>
    <button class="btn" id="mk-tour">${icon('route')}Préparer une tournée</button></div>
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
  $('#mk-tour', main).addEventListener('click', () => dueTour());
  await load();
  if (query.get('tournee') === '1') dueTour();
}

// tournée préparée depuis les échéances des appareils : adresse, contact et position repris de la dernière tournée connue
const isoIn = (n) => { const d = new Date(Date.now() + n * 86400000); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
async function dueTour() {
  const DAYS = [[30, '30 jours'], [60, '60 jours'], [90, '3 mois'], [180, '6 mois'], [365, '1 an']];
  let rows = [], seq = 0;
  const where = (s) => [s.address, [s.postcode, s.city].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  const r = await modal({
    title: "Préparer une tournée depuis les échéances", wide: true,
    body: `<div class="stack">
      <div class="grid-2"><label class="field"><span class="lbl">Échéances d'ici</span><select name="until">${DAYS.map(([n, l]) => `<option value="${n}" ${n === 60 ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="field"><span class="lbl">Date de la tournée</span><input name="date" type="date" min="${isoIn(0)}"><small class="help">Facultatif : à choisir plus tard sinon</small></label></div>
      <div class="mv-list due-list" aria-live="polite"><div class="loader small"><span></span></div></div>
      <p class="small muted" data-n></p></div>`,
    actions: [{ label: 'Annuler', value: null }, {
      label: 'Créer la tournée', kind: 'primary', onClick: async (w) => {
        const ids = [...w.querySelectorAll('[name=dv]:checked')].map((x) => +x.value);
        if (!ids.length) throw new Error('Cochez au moins un appareil.');
        const date = $('[name=date]', w).value || null;
        if (date && date < isoIn(0)) throw new Error('La date de la tournée est déjà passée.');
        const stops = ids.map((i, k) => ({ id: 's' + (k + 1), ...rows[i].stop, date }));
        const t = await post('/tours', { name: date ? `Échéances · ${fmtDate(date)}` : `Échéances jusqu'au ${fmtDate(isoIn(+$('[name=until]', w).value))}`, data: { stops, source: { file: 'Échéances des appareils', sheet: '' } } });
        return `/tournees/${t.id}${date ? `?jour=${date}` : ''}`;
      },
    }],
    onOpen: (w) => {
      const count = () => { const n = w.querySelectorAll('[name=dv]:checked').length; $('[data-n]', w).textContent = rows.length ? `${n} appareil${n > 1 ? 's' : ''} choisi${n > 1 ? 's' : ''} sur ${rows.length}. L'ordre de passage se calcule ensuite dans la tournée.` : ''; };
      const fill = async () => {
        const mine = ++seq, box = $('.due-list', w);
        try {
          const d = await get(`/equipment-due?today=${isoIn(0)}&until=${isoIn(+$('[name=until]', w).value)}`);
          if (mine !== seq || !document.body.contains(w)) return;
          rows = d.rows;
          box.innerHTML = rows.map((x, i) => `<label class="check"><input type="checkbox" name="dv" value="${i}" ${x.inTour ? '' : 'checked'}><span><b>${esc(x.stop.site || x.stop.address || x.stop.city || x.stop.client || x.stop.serial)}</b> <span class="mono small">${esc(x.stop.serial)}</span>
            <span class="pill ${x.late ? 'pill-ko' : 'pill-warn'}">${x.late ? 'dépassée le' : 'avant le'} ${esc(fmtDate(x.stop.due))}</span>
            <small class="muted">${esc([where(x.stop) || 'adresse à compléter', x.stop.client, x.stop.type === 'VPE' ? '' : x.stop.type].filter(Boolean).join(' · '))}</small>
            ${x.inTour ? `<small class="due-in">${icon('route')}Déjà dans « ${esc(x.inTour.name)} »${x.inTour.date ? `, le ${esc(fmtDate(x.inTour.date))}` : ''}</small>` : ''}</span></label>`).join('')
            || `<p class="muted small">Aucune échéance sur cette période. Les échéances viennent des rapports enregistrés dans l'application.</p>`;
        } catch (e) { rows = []; box.innerHTML = `<p class="small">${esc(e.message)}</p>`; }
        count();
      };
      $('[name=until]', w).addEventListener('change', fill);
      w.addEventListener('change', (e) => { if (e.target.name === 'dv') count(); });
      fill();
    },
  });
  if (r) { toast('Tournée créée', 'success'); navigate(r); }
}

export function dueCell(iso) {
  if (!iso) return '<span class="muted">—</span>';
  const today = new Date().toISOString().slice(0, 10);
  const soon = new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10);
  const cls = iso < today ? 'pill-ko' : iso <= soon ? 'pill-warn' : 'pill-ok';
  return `<span class="pill ${cls}">${esc(fmtDate(iso))}</span>`;
}
