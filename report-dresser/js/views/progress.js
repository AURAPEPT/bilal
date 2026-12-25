// Avancement de l'année : interventions des tournées, faites, en retard et à faire, par mois et par technicien
import { get } from '../api.js';
import { setPageUrl } from '../env.js';
import { $, esc, icon, fmtDate, download } from '../util.js';
import { can, state } from '../main.js';
import { sumProgress } from '../../shared/progress.js';

const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const LONG = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const pc = (a, b) => (b ? Math.round((100 * a) / b) : 0);
const n = (x) => x.toLocaleString('fr-FR');
const s = (x) => (x > 1 ? 's' : '');

// tournées décochées : gardées sur l'appareil, par compte
const KEY = () => `rd.avancement.${state.user?.id || 0}`;
const loadOff = () => { try { return new Set(JSON.parse(localStorage.getItem(KEY()) || '[]')); } catch { return new Set(); } };
const saveOff = (set) => { try { localStorage.setItem(KEY(), JSON.stringify([...set])); } catch { /* stockage indisponible */ } };

export default async function progress(main, params, query) {
  const off = loadOff();
  let year = /^\d{4}$/.test(query.get('annee') || '') ? +query.get('annee') : +today().slice(0, 4);
  let d = await get(`/progress?year=${year}&today=${today()}`);
  // rien cette année mais des tournées sur une autre : on ouvre la plus proche
  if (!query.get('annee') && !d.tours.some((t) => t.total)) {
    const next = d.years.map(Number).filter((y) => y !== year).sort((a, b) => Math.abs(a - year) - Math.abs(b - year))[0];
    if (next) { year = next; d = await get(`/progress?year=${year}&today=${today()}`); }
  }
  let allLate = false;

  main.innerHTML = `
  <div class="page-head"><div><a class="back" href="/tournees">${icon('back')}Tournées</a><h1>Avancement de l'année</h1><div class="sub muted">Interventions des tournées : faites, en retard et à faire.</div></div>
    <div class="actions"><select id="yr" aria-label="Année"></select><button class="btn" id="csv">${icon('download')}<span>Exporter (CSV)</span></button></div></div>
  <div id="body"></div>`;
  const body = $('#body', main);

  const rowsOn = () => d.tours.filter((t) => !off.has(t.id));
  function draw() {
    $('#yr', main).innerHTML = [...new Set([...d.years.map(Number), year])].sort().map((y) => `<option ${y === year ? 'selected' : ''}>${y}</option>`).join('');
    $('#csv', main).disabled = !d.tours.length;
    if (!d.tours.length) {
      body.innerHTML = `<section class="card"><div class="empty">${icon('calendar')}<p>Aucune intervention dans les tournées pour ${year}.</p><a class="btn primary" href="/tournees">Importer un fichier</a>${can('responsable') ? ' <a class="btn" href="/planification">Programmer l\'année</a>' : ''}</div></section>`;
      return;
    }
    const t = sumProgress(rowsOn()), late = d.late.filter((x) => !off.has(x.tour));
    const max = Math.max(1, ...t.months.map((m) => m.done + m.late + m.todo));
    const label = (m, i) => `${LONG[i]} : ${m.done} faite${s(m.done)}, ${m.late} en retard, ${m.todo} à faire`;
    const nameOf = new Map(d.tours.map((x) => [x.id, x.name]));
    const twice = d.overlaps.filter((o) => !off.has(o.a) && !off.has(o.b));
    const techs = new Map();
    for (const r of d.tours) { const k = r.tech || 'Sans technicien'; if (!techs.has(k)) techs.set(k, []); techs.get(k).push(r); }
    body.innerHTML = `
    ${twice.map((o) => `<div class="banner warn">${icon('alert')}<span><b>${esc(nameOf.get(o.a))}</b> et <b>${esc(nameOf.get(o.b))}</b> ont ${o.n} interventions en commun : décochez une des deux tournées ci-dessous pour ne pas les compter deux fois.</span></div>`).join('')}
    <section class="stats pg-stats" aria-label="Chiffres de l'année">
      <div class="stat"><b class="c-blue">${pc(t.done, t.total)} %</b><span>${n(t.done)} faite${s(t.done)} sur ${n(t.total)}</span></div>
      <div class="stat"><b class="${t.late ? 'c-warn' : ''}">${n(t.late)}</b><span>en retard</span></div>
      <div class="stat"><b>${n(t.todo)}</b><span>à faire</span></div>
      <div class="stat"><b>${n(t.undated)}</b><span>sans date ni échéance</span></div>
    </section>
    ${t.afterDue ? `<p class="small pg-note"><span class="tp-warn">${icon('alert')}${n(t.afterDue)} intervention${s(t.afterDue)} programmée${s(t.afterDue)} après l'échéance</span></p>` : ''}
    <section class="card">
      <div class="card-head"><h3>Par mois</h3><div class="legend pg-legend"><span class="lg pg-done"></span>Faites <span class="lg pg-late"></span>En retard <span class="lg pg-todo"></span>À faire</div></div>
      <div class="bars pg-bars">
        ${t.months.map((m, i) => { const all = m.done + m.late + m.todo; return `<div class="bar" tabindex="0" aria-label="${esc(label(m, i))}">
          <div class="bar-stack"><b>${all || ''}</b>${['todo', 'late', 'done'].map((k) => (m[k] ? `<span class="pg-${k}" style="height:${(m[k] / max) * 100}%"></span>` : '')).join('')}
            <div class="pg-tip" role="presentation"><b>${LONG[i]} ${year}</b><span><i class="lg pg-done"></i>${m.done} faite${s(m.done)}</span><span><i class="lg pg-late"></i>${m.late} en retard</span><span><i class="lg pg-todo"></i>${m.todo} à faire</span></div></div>
          <small>${MOIS[i]}</small></div>`; }).join('')}
      </div>
      <details class="pg-table"><summary>Voir les chiffres</summary><div class="table-wrap"><table class="table compact"><thead><tr><th>Mois</th><th class="r">Prévues</th><th class="r">Faites</th><th class="r">En retard</th><th class="r">À faire</th></tr></thead>
        <tbody>${t.months.map((m, i) => `<tr><td>${LONG[i]}</td><td class="r">${m.done + m.late + m.todo}</td><td class="r">${m.done}</td><td class="r">${m.late}</td><td class="r">${m.todo}</td></tr>`).join('')}</tbody></table></div></details>
      ${Object.keys(t.types).length ? `<p class="small muted pg-types">${Object.entries(t.types).sort((a, b) => b[1].total - a[1].total).slice(0, 6).map(([k, v]) => `<b>${esc(k)}</b> ${n(v.done)} / ${n(v.total)}`).join(' · ')}</p>` : ''}
    </section>
    <section class="card no-pad">
      <div class="card-head pad"><h3>Par technicien</h3><small class="muted">Décochez une tournée pour ne pas la compter</small></div>
      <div class="pg-techs">${[...techs].sort((a, b) => a[0].localeCompare(b[0], 'fr')).map(([k, list]) => {
        const x = sumProgress(list.filter((r) => !off.has(r.id)));
        return `<div class="pg-tech"><div class="pg-row head"><b>${esc(k)}</b>${bar(x)}<span class="pg-num"><b>${n(x.done)}</b> / ${n(x.total)}</span><span class="pg-late-n">${x.late ? `<span class="tp-warn">${icon('alert')}${n(x.late)} en retard</span>` : ''}</span></div>
        ${list.map((r) => `<div class="pg-row ${off.has(r.id) ? 'off' : ''}"><label class="check"><input type="checkbox" data-tour="${r.id}" ${off.has(r.id) ? '' : 'checked'}><span class="sr-only">Compter ${esc(r.name)}</span></label><a href="/tournees/${r.id}">${esc(r.name)}</a>
          <span class="pg-num">${n(r.done)} / ${n(r.total)}${r.undated ? ` <small class="muted">+ ${n(r.undated)} sans date</small>` : ''}</span><span class="pg-late-n">${r.late ? `<a class="small" href="/tournees/${r.id}?retard=1">${n(r.late)} en retard</a>` : ''}</span></div>`).join('')}</div>`;
      }).join('')}</div>
    </section>
    ${late.length ? `<section class="card no-pad"><div class="card-head pad"><h3>En retard <span class="muted">· ${n(t.late)}</span></h3></div>
      <div class="table-wrap"><table class="table compact fold"><thead><tr><th>Intervention</th><th>N° GI</th><th>Type</th><th>Prévue le</th><th>Échéance</th><th>Technicien</th></tr></thead><tbody>
      ${late.slice(0, allLate ? 300 : 12).map((x) => `<tr><td class="f-row"><a href="/tournees/${x.tour}?retard=1">${esc(x.name)}</a>${x.city ? `<br><small class="muted">${esc(x.city)}</small>` : ''}</td><td class="mono small" data-l="N° GI">${esc(x.gi || '—')}</td><td>${esc(x.type)}</td>
        <td class="f-stack" data-l="Prévue le">${x.date ? esc(fmtDate(x.date)) : '<span class="muted">sans date</span>'}</td><td class="f-end f-stack" data-l="Échéance">${x.due ? esc(fmtDate(x.due)) : '<span class="muted">—</span>'}</td><td class="f-row">${esc(x.tech)}</td></tr>`).join('')}
      </tbody></table></div>${!allLate && late.length > 12 ? `<div class="pad"><button class="btn small" id="more-late">Voir les ${Math.min(late.length, 300)}</button></div>` : ''}</section>` : ''}
    <p class="small muted">Une intervention est en retard quand sa date est passée (ou son échéance, si elle n'a pas de date) et qu'elle n'est pas cochée « fait ».</p>`;
  }
  const bar = (x) => `<span class="pg-bar" role="img" aria-label="${pc(x.done, x.total)} % faites">${['done', 'late'].map((k) => (x[k] ? `<i class="pg-${k}" style="width:${(100 * x[k]) / x.total}%"></i>` : '')).join('')}</span>`;

  $('#yr', main).addEventListener('change', async (e) => {
    year = +e.target.value; allLate = false;
    setPageUrl(`/avancement?annee=${year}`, { replace: true });
    d = await get(`/progress?year=${year}&today=${today()}`);
    if (main.contains(body)) draw();
  });
  body.addEventListener('change', (e) => {
    const id = +e.target.dataset?.tour;
    if (!id) return;
    if (e.target.checked) off.delete(id); else off.add(id);
    saveOff(off); draw();
    $(`[data-tour="${id}"]`, body)?.focus();
  });
  body.addEventListener('click', (e) => { if (e.target.closest('#more-late')) { allLate = true; draw(); } });
  $('#csv', main).onclick = () => {
    const cell = (v) => { const x = String(v ?? ''); return /[;"\n\r]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x; };
    const rows = [['Technicien', 'Tournée', 'Prévues', 'Faites', 'En retard', 'À faire', 'Sans date', ...LONG.flatMap((m) => [`${m} prévues`, `${m} faites`])]];
    for (const r of rowsOn()) rows.push([r.tech, r.name, r.total, r.done, r.late, r.todo, r.undated, ...r.months.flatMap((m) => [m.done + m.late + m.todo, m.done])]);
    download(new Blob(['\uFEFF' + rows.map((r) => r.map(cell).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' }), `avancement-${year}.csv`);
  };
  draw();
}
