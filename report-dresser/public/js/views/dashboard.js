// Tableau de bord
import { get } from '../api.js';
import { esc, icon, fmtDate, sanctionBadge, statusBadge, TYPE_LABELS } from '../util.js';
import { state, navigate } from '../main.js';
import { outbox } from '../offline.js';
import { wazeUrl } from '../../shared/tour.js';

// date du jour sur cet appareil (AAAA-MM-JJ)
const localToday = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };

export default async function dashboard(main) {
  let d;
  try { d = await get(`/dashboard?today=${localToday()}`); } catch (e) {
    if (e.status !== 0) throw e;
    main.innerHTML = `<div class="page-head"><div><h1>Hors ligne</h1><div class="sub muted">Le serveur Report-dresser n'est pas joignable.</div></div></div>
      ${localDrafts()}
      <div class="card"><p>Vous pouvez tout de même <b>saisir un nouveau rapport</b> : il sera enregistré sur cet appareil puis envoyé automatiquement au retour du réseau. La validation, l'historique et la recherche nécessitent une connexion.</p>
      <a class="btn primary" href="/rapports/nouveau">${icon('plus')}Nouveau rapport</a></div>`;
    return;
  }
  const u = state.user;
  const hour = new Date().getHours();
  const max = Math.max(1, ...d.months.map((m) => m.n));
  const mois = ['janv', 'févr', 'mars', 'avr', 'mai', 'juin', 'juil', 'août', 'sept', 'oct', 'nov', 'déc'];
  const rate = d.year.n ? Math.round((d.year.ok / d.year.n) * 1000) / 10 : null;
  const validity = d.refs.dateFinValidite;
  const daysLeft = validity ? Math.round((Date.parse(validity) - Date.now()) / 86400000) : null;
  const totalType = d.byType.reduce((a, b) => a + b.n, 0) || 1;
  const typeColors = { PE: 'c1', MES: 'c2', PAR: 'c3' };

  main.innerHTML = `
  <div class="page-head">
    <div><h1>${hour < 18 ? 'Bonjour' : 'Bonsoir'} ${esc(u.fullName.split(' ')[0])}</h1>
    <div class="sub muted">${new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</div></div>
  </div>
  ${localDrafts()}
  ${nextCard(d.tour)}
  ${(d.certificates || []).map((c) => { const n = Math.round((Date.parse(c.valid_until) - Date.now()) / 86400000); return `<div class="banner ${n < 0 ? 'error' : 'warn'}">${icon('award')}<span>Certificat d'étalonnage ${esc(c.label)} <b class="mono">${esc(c.instrument)}</b> : ${n < 0 ? 'expiré depuis le' : `expire dans ${n} jour(s), le`} ${esc(fmtDate(c.valid_until))}.</span>${state.user.role === 'admin' ? '<a class="btn small" href="/admin/etalons">Gérer</a>' : ''}</div>`; }).join('')}
  ${daysLeft !== null && daysLeft < 45 ? `<div class="banner ${daysLeft < 0 ? 'error' : 'warn'}">${icon('alert')}<span>${daysLeft < 0 ? 'La validité des moyens de mesure est dépassée' : `La validité des moyens de mesure expire dans ${daysLeft} jour(s)`} (fin le ${esc(fmtDate(validity))}). Prévenir le gestionnaire des moyens.</span></div>` : ''}
  <div class="stats">
    <div class="stat"><span class="stat-ico">${icon('file')}</span><div><b>${d.thisMonth.n}</b><span>rapports validés ce mois</span></div></div>
    <div class="stat"><span class="stat-ico ok">${icon('check')}</span><div><b>${rate === null ? '—' : String(rate).replace('.', ',') + ' %'}</b><span>conformes sur 12 mois (${d.year.n || 0})</span></div></div>
    <div class="stat"><span class="stat-ico warn">${icon('edit')}</span><div><b>${d.drafts}</b><span>brouillon${d.drafts > 1 ? 's' : ''} en cours</span></div><a href="/rapports?status=brouillon" class="stretched" aria-label="Voir mes brouillons"></a></div>
    <div class="stat"><span class="stat-ico">${icon('cpu')}</span><div><b>${d.equipmentCount}</b><span>DCVG suivis</span></div><a href="/appareils" class="stretched" aria-label="Voir les appareils"></a></div>
  </div>
  <div class="dash-grid">
    <section class="card">
      <div class="card-head"><h3>Activité sur 12 mois</h3><div class="legend"><span class="lg ok"></span>Conformes <span class="lg ko"></span>Refusés</div></div>
      <div class="bars" role="img" aria-label="Rapports validés par mois">
        ${d.months.map((m) => `<div class="bar" title="${esc(m.month)} : ${m.ok} conforme(s), ${m.ko} refusé(s)">
          <div class="bar-stack"><span class="ko" style="height:${(m.ko / max) * 100}%"></span><span class="ok" style="height:${(m.ok / max) * 100}%"></span></div>
          <small>${mois[+m.month.slice(5) - 1]}</small><b>${m.n || ''}</b></div>`).join('')}
      </div>
    </section>
    <section class="card">
      <div class="card-head"><h3>Répartition par type</h3><small class="muted">12 mois</small></div>
      ${d.byType.length ? `<div class="split">${d.byType.map((t) => `<span class="${typeColors[t.type_code] || 'c4'}" style="flex:${t.n}"></span>`).join('')}</div>
      <ul class="type-list">${d.byType.map((t) => `<li><span class="dot ${typeColors[t.type_code] || 'c4'}"></span>${esc(TYPE_LABELS[t.type_code] || t.type_code || '—')}<b>${t.n}</b><small>${Math.round((t.n / totalType) * 100)} %</small></li>`).join('')}</ul>`
      : '<p class="muted small">Aucun rapport validé sur la période.</p>'}
    </section>
    <section class="card span2">
      <div class="card-head"><h3>${icon('bell')}Échéances à venir (60 jours)</h3><a href="/appareils?due=1" class="small">Tout voir</a></div>
      ${d.due.length ? `<div class="table-wrap"><table class="table compact"><thead><tr><th>Appareil</th><th>Client / site</th><th>Prochaine VPE DCVG</th><th>Prochaine VP compteur</th><th>Dernier rapport</th></tr></thead><tbody>
        ${d.due.map((e) => `<tr><td><a class="mono" href="/appareils/dcvg/${encodeURIComponent(e.serial)}">${esc(e.serial)}</a><br><small class="muted">${esc(e.ident || '')}</small></td>
          <td>${esc(e.client || '')}<br><small class="muted">${esc(e.site || '')}</small></td>
          <td>${due(e.nextVPE)}</td><td>${due(e.nextCompteurVP)}</td>
          <td><a href="/rapports/${e.lastReportId}" class="small mono">${esc(e.lastDoc || '')}</a></td></tr>`).join('')}
      </tbody></table></div>` : `<p class="ok-line">${icon('check')}Aucune échéance dans les 60 prochains jours.</p>`}
    </section>
    <section class="card span2">
      <div class="card-head"><h3>${icon('history')}Derniers rapports</h3><a href="/rapports" class="small">Historique complet</a></div>
      ${d.recent.length ? `<ul class="recent">${d.recent.map((r) => `<li><a href="/rapports/${r.id}">
        <span class="mono strong">${esc(r.doc_number || 'Brouillon #' + r.id)}</span>
        <span class="muted">${esc(r.demandeur || '')} · ${esc(r.site || '')}</span>
        <span class="right">${statusBadge(r.status)} ${r.status !== 'brouillon' ? sanctionBadge(r.sanction, r.status) : ''}<small class="muted">${esc(fmtDate(r.verif_date))}</small></span></a></li>`).join('')}</ul>`
      : `<div class="empty small">${icon('file')}<p>Aucun rapport pour l'instant.</p><a class="btn primary" href="/rapports/nouveau">Créer le premier rapport</a></div>`}
    </section>
  </div>`;
  main.querySelector('[data-ni-report]')?.addEventListener('click', (e) => { e.currentTarget.disabled = true; startReport(d.tour.next).catch(() => { e.currentTarget.disabled = false; }); });
}

// ---------- rappel : prochaine intervention des tournées ----------
function nextCard(t) {
  if (!t) return '';
  const od = t.overdue;
  const late = od ? `<a class="ni-late" href="/tournees/${od.tour.id}?jour=${esc(od.from)}">${icon('alert')}<span><b>${od.n}</b> intervention${od.n > 1 ? 's' : ''} des jours passés ${od.n > 1 ? 'ne sont pas cochées' : "n'est pas cochée"} « faite » (depuis le ${esc(fmtDate(od.from))})</span>${icon('chevron')}</a>` : '';
  if (!t.next) return `<section class="card next-inter only-late">${late}</section>`;
  const { stop: s, tour, day } = t.next;
  const today = localToday();
  const n = Math.round((Date.parse(s.date) - Date.parse(today)) / 864e5);
  const jour = new Date(s.date + 'T12:00:00Z').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  const when = n === 0 ? "Aujourd'hui" : n === 1 ? 'Demain' : jour.charAt(0).toUpperCase() + jour.slice(1);
  const place = [s.address, [s.postcode, s.city].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  const draft = s.report && s.report.status === 'brouillon';
  return `<section class="card next-inter">
    <div class="ni-head">
      <span class="ni-ico">${icon('route')}</span>
      <div class="grow"><small class="muted">Prochaine intervention</small>
        <div class="ni-when"><b>${esc(when)}</b>${n > 1 ? `<small class="muted">dans ${n} jours</small>` : ''}${s.time ? `<span class="pill pill-eta">${icon('clock')}RDV ${esc(s.time)}</span>` : ''}${day.total > 1 ? `<small class="muted">${day.rank}<sup>${day.rank === 1 ? 're' : 'e'}</sup> sur ${day.total} ce jour-là${day.done ? ` · ${day.done} faite${day.done > 1 ? 's' : ''}` : ''}</small>` : ''}</div></div>
    </div>
    <div class="ni-body">
      <div class="ni-site">${s.gi ? `<span class="tag tag-gi">${esc(s.gi)}</span>` : ''}<b>${esc(s.site || s.city || 'Intervention')}</b></div>
      ${place ? `<div class="muted">${esc(place)}</div>` : ''}
      ${t.next.tours > 1 ? `<div class="small"><span class="muted">Tournée :</span> ${esc(tour.name)}</div>` : ''}
      <div class="small muted">${esc([s.type, s.client].filter(Boolean).join(' · '))}${s.type || s.client ? ' · ' : ''}${t.next.onsite} min sur place${s.note ? ` · ${esc(s.note)}` : ''}</div>
    </div>
    <div class="ni-actions">
      ${s.lat != null ? `<a class="btn primary" href="${wazeUrl(s)}" target="_blank" rel="noopener">${icon('nav')}Waze</a>` : ''}
      <button class="btn" data-ni-report>${icon('file')}${draft ? 'Reprendre le rapport' : 'Commencer le rapport'}</button>
      <a class="btn ghost" href="/tournees/${tour.id}?jour=${esc(s.date)}" title="${esc(tour.name)}">${icon('map')}Voir la tournée</a>
    </div>
    ${late}
  </section>`;
}

// même départ que depuis la tournée : rapport rattaché à l'intervention, fiche de l'appareil reprise
async function startReport(next) {
  const s = next.stop;
  if (s.report && s.report.status !== 'annule') { navigate(s.report.status === 'valide' ? `/rapports/${s.report.id}` : `/rapports/${s.report.id}/modifier`); return; }
  const q = new URLSearchParams({ tour: String(next.tour.id), stop: s.id });
  if (s.serial) {
    try {
      const e = await get(`/equipment/dcvg/${encodeURIComponent(s.serial)}`);
      const last = e.history.find((h) => h.status !== 'annule');
      if (last) q.set('from', String(last.id));
    } catch { /* appareil jamais vérifié */ }
  }
  navigate(`/rapports/nouveau?${q}`);
}

function due(iso) {
  if (!iso) return '<span class="muted">—</span>';
  const today = new Date().toISOString().slice(0, 10);
  const cls = iso < today ? 'pill-ko' : 'pill-warn';
  return `<span class="pill ${cls}">${esc(fmtDate(iso))}</span>`;
}

function localDrafts() {
  const list = outbox();
  if (!list.length) return '';
  return `<section class="card local-drafts"><div class="card-head"><h3>${icon('upload')}Brouillons enregistrés sur cet appareil (${list.length})</h3></div>
    <p class="muted small">Saisis sans réseau : ils seront envoyés automatiquement au serveur dès que la connexion revient.</p>
    <ul class="recent">${list.map((x) => `<li><a href="/rapports/nouveau?local=${encodeURIComponent(x.key)}"><span class="strong">${esc(x.label)}</span>
      <span class="muted">${x.reportId ? 'Modification du rapport #' + x.reportId : 'Nouveau rapport'}</span><span class="right"><small class="muted">${esc(new Date(x.savedAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }))}</small></span></a></li>`).join('')}</ul></section>`;
}
