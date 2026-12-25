// Fiche appareil : identification, échéances, historique et tendance des erreurs
import { get } from '../api.js';
import { esc, icon, fmtDate, fmtPct, sanctionBadge, statusBadge } from '../util.js';
import { dueCell } from './equipment.js';

export default async function equipmentDetail(main, params) {
  const kind = params[0];
  const serial = decodeURIComponent(params[1]);
  const d = await get(`/equipment/${kind}/${encodeURIComponent(serial)}`);
  const L = d.latest;
  const s = d.summary || {};
  const dc = kind === 'dcvg';
  const kv = (l, v) => `<div class="kv"><span>${esc(l)}</span><b>${v || '<span class="muted">—</span>'}</b></div>`;
  const valid = d.history.filter((h) => h.status === 'valide' && typeof h.error === 'number').reverse();

  main.innerHTML = `
  <div class="page-head">
    <div><a class="back" href="/appareils?kind=${kind}">${icon('back')}Appareils</a>
      <h1><span class="muted">${dc ? 'DCVG' : 'Compteur'}</span> <span class="mono">${esc(serial)}</span></h1>
      <div class="sub muted">${esc(dc ? `${L.C31 || ''} ${L.C30 || ''}` : `${L.C58 || ''} ${L.C57 || ''}`)} · ${esc(L.C3 || '')}</div></div>
    <div class="actions"><a class="btn primary" href="/rapports/nouveau?from=${d.history[0].id}">${icon('plus')}Nouvelle vérification</a></div>
  </div>
  <div class="grid-synth">
    <section class="card">
      <h3>${icon('calendar')}Échéances</h3>
      ${kv('Dernière vérification', esc(fmtDate(s.lastDate)))}
      ${kv('Dernière sanction', sanctionBadge(s.lastSanction, s.lastStatus))}
      ${kv('Prochaine VPE DCVG (+12 mois)', dueCell(s.nextVPE))}
      ${kv('Prochaine VPE compteur', dueCell(s.nextCompteurVP))}
      ${kv('Dernier passage organisme tiers', esc(fmtDate(L.C14)))}
    </section>
    <section class="card">
      <h3>${icon(dc ? 'cpu' : 'meter')}Identification</h3>
      ${dc ? `${kv('Constructeur / modèle', esc(`${L.C31 || ''} ${L.C30 || ''}`))}
        ${kv('Type de conversion', esc(L.C29))}${kv('Approbation (CET)', esc(L.C23))}${kv('Version métrologique · checksum', esc(`${L.C24 || ''} · ${L.C25 || ''}`))}
        ${kv('Plage P / T', esc(`${L.C39 || ''} bar · ${L.C38 || ''} °C`))}${kv('Capteur P · sonde T', esc(`${L.C52 || ''} · ${L.C54 || ''}`))}`
      : `${kv('Fabricant / désignation', esc(`${L.C58 || ''} ${L.C57 || ''}`))}${kv('Calibre', esc(L.C61))}${kv('Année de fabrication', esc(L.C62))}${kv('N° série fabrication', esc(L.C60))}${kv('Poids d\'impulsion', esc(L.C63))}`}
      ${kv(dc ? 'Compteur associé' : 'DCVG associé', dc ? (L.C59 ? `<a class="mono" href="/appareils/compteur/${encodeURIComponent(L.C59)}">${esc(L.C59)}</a>` : '') : (L.C32 ? `<a class="mono" href="/appareils/dcvg/${encodeURIComponent(L.C32)}">${esc(L.C32)}</a>` : ''))}
    </section>
    <section class="card">
      <h3>${icon('map')}Site</h3>
      ${kv('Client (demandeur)', esc(L.C3))}${kv('Détenteur', esc(L.C8))}${kv('Lieu', esc(L.C6))}${kv('PDC', esc(L.C9))}${kv('Gaz', esc(L.C35))}
    </section>
    <section class="card span2">
      <h3>${icon('activity')}Évolution de l'erreur</h3>
      ${valid.length ? trend(valid) : '<p class="muted small">Aucun rapport validé.</p>'}
    </section>
    <section class="card span3 no-pad">
      <div class="card-head pad"><h3>${icon('history')}Historique des rapports (${d.history.length})</h3></div>
      <div class="table-wrap"><table class="table fold"><thead><tr><th>N° de rapport</th><th>Date</th><th>Type</th><th>Version</th><th class="r">Erreur</th><th class="r">Incert.</th><th>Sanction</th><th>Technicien</th></tr></thead><tbody>
      ${d.history.map((h) => `<tr><td class="f-row f-num"><a class="mono strong" href="/rapports/${h.id}">${esc(h.doc_number || 'Brouillon #' + h.id)}</a> ${statusBadge(h.status)}</td><td class="f-a">${esc(fmtDate(h.verif_date))}</td><td><span class="tag">${esc(h.type_code || '')}</span></td>
        <td class="small f-end" data-l="Version">${esc(String(h.version || '').split(' ')[0])}</td><td class="r mono" data-l="Erreur">${esc(fmtPct(h.error, 2))}</td><td class="r mono f-end" data-l="Incert.">${h.uncertainty !== null ? '± ' + esc(fmtPct(h.uncertainty, 2)) : ''}</td>
        <td class="f-end f-b">${sanctionBadge(h.sanction, h.status)}</td><td class="small">${esc(h.technician || '')}</td></tr>`).join('')}
      </tbody></table></div>
    </section>
  </div>`;
}

// Graphique SVG : erreur ± incertitude, bande de tolérance
function trend(rows) {
  const W = 640, H = 200, P = { l: 52, r: 16, t: 14, b: 30 };
  const tol = Math.max(...rows.map((r) => (typeof r.tolerance === 'number' ? r.tolerance : 0.01)));
  const ext = Math.max(tol * 1.3, ...rows.map((r) => Math.abs(r.error) + (r.uncertainty || 0)) ) || 0.01;
  const x = (i) => P.l + (rows.length === 1 ? (W - P.l - P.r) / 2 : (i / (rows.length - 1)) * (W - P.l - P.r));
  const y = (v) => P.t + ((ext - v) / (2 * ext)) * (H - P.t - P.b);
  const pct = (v) => (v * 100).toFixed(2).replace('.', ',') + ' %';
  return `<svg class="trend" viewBox="0 0 ${W} ${H}" role="img" aria-label="Erreur mesurée par vérification">
    <rect x="${P.l}" y="${y(tol)}" width="${W - P.l - P.r}" height="${y(-tol) - y(tol)}" class="tol-band"/>
    <line x1="${P.l}" x2="${W - P.r}" y1="${y(0)}" y2="${y(0)}" class="axis0"/>
    <text x="${P.l - 6}" y="${y(tol) + 4}" class="lbl" text-anchor="end">+${pct(tol)}</text>
    <text x="${P.l - 6}" y="${y(0) + 4}" class="lbl" text-anchor="end">0</text>
    <text x="${P.l - 6}" y="${y(-tol) + 4}" class="lbl" text-anchor="end">−${pct(tol)}</text>
    <polyline class="line" points="${rows.map((r, i) => `${x(i)},${y(r.error)}`).join(' ')}"/>
    ${rows.map((r, i) => `<g><title>${esc(fmtDate(r.verif_date))} : ${pct(r.error)} ± ${pct(r.uncertainty || 0)}</title>
      <line x1="${x(i)}" x2="${x(i)}" y1="${y(r.error + (r.uncertainty || 0))}" y2="${y(r.error - (r.uncertainty || 0))}" class="unc"/>
      <circle cx="${x(i)}" cy="${y(r.error)}" r="4.5" class="pt ${r.sanction === 'REFUSE' ? 'ko' : ''}"/>
      <text x="${x(i)}" y="${H - 10}" class="lbl" text-anchor="middle">${esc(fmtDate(r.verif_date).slice(3))}</text></g>`).join('')}
  </svg>`;
}
