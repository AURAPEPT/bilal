// Consultation d'un rapport : synthèse, documents imprimables, export Excel
import { get, post, del, api } from '../api.js';
import { pagePath, pageQuery, setPageUrl } from '../env.js';
import { $, $$, esc, icon, toast, modal, confirmBox, fmtDate, fmtDateTime, fmtPct, fmtNum, sanctionBadge, statusBadge, TYPE_LABELS, download } from '../util.js';
import { state, navigate, can } from '../main.js';
import { CHECK_LABELS, CHECK_MESSAGES, SECTIONS, PRESSURE_READINGS, TEMP_READINGS } from '../../shared/schema.js';
import { DOCS } from '../docs.js';
import { mountAttachments } from '../attachments.js';

export default async function reportView(main, params, query) {
  const id = +params[0];
  const r = await get(`/reports/${id}`);
  const S = r.computed?.S || {};
  const ctx = { logo: state.config.assets?.logo, cofrac: state.config.assets?.cofrac, lists: state.config.lists || {} };
  const isPtz = /PTZ/.test(r.inputs.C29 || '');
  const hasFor022 = (r.extra?.for022?.anomalies || []).length || r.extra?.for022?.autre;
  const hasFor119 = !!r.extra?.for119?.cause;
  const docs = DOCS.filter((d) => (d.id !== 'for022' || hasFor022) && (d.id !== 'for119' || hasFor119) && (d.id !== 'grt' || isPtz || r.extra?.grt?.agence));
  // rendu pour le PDF serveur : uniquement les documents demandés, sans interface
  if (query.get('print')) {
    const want = query.get('print').split(',');
    const list = docs.filter((d) => want.includes(d.id));
    main.innerHTML = (list.length ? list : docs.slice(0, 1)).map((d) => `<div class="paper-wrap">${d.render(r, ctx)}</div>`).join('');
    const pages = $$('.a4', main);
    pages.forEach(fitPage);
    await Promise.all($$('img', main).map((img) => (img.complete ? null : new Promise((ok) => { img.onload = img.onerror = ok; }))));
    await document.fonts?.ready;
    pages.forEach((pg) => { const f = pg.__fit; if (f) f(); });
    window.__printReady = true;
    return;
  }
  let current = query.get('doc') && docs.some((d) => d.id === query.get('doc')) ? query.get('doc') : 'synthese';
  const conf = S.C113 === 'RECONNU CONFORME';
  const errN = typeof S.C111 === 'number' ? S.C111 : null;
  const tolN = typeof S.C110 === 'number' ? S.C110 : null;
  const pos = errN !== null && tolN ? Math.max(-1, Math.min(1, errN / tolN)) : null;
  const refused = (r.computed?.checks || []).filter((c) => c.value && c.value !== 'OK');

  main.innerHTML = `
  <div class="page-head">
    <div>
      <a class="back" href="/rapports">${icon('back')}Rapports</a>
      <h1 class="mono h-doc">${esc(r.doc_number || 'Brouillon #' + r.id)}</h1>
      <div class="sub">${statusBadge(r.status)} ${r.status !== 'brouillon' ? sanctionBadge(r.sanction, r.status) : ''}
        <span class="muted">${esc(TYPE_LABELS[r.type_code] || r.inputs.B11 || '')} · ${esc(fmtDate(r.verif_date))} · ${esc(r.technician?.fullName || '')}</span></div>
    </div>
    <div class="actions" id="actions"></div>
  </div>
  ${r.supersededBy ? `<div class="banner info">${icon('info')}<span>Ce rapport a été remplacé par <a href="/rapports/${r.supersededBy.id}">${esc(r.supersededBy.doc_number || 'une nouvelle version')}</a>${r.supersededBy.status === 'brouillon' ? ' (en cours de rédaction)' : ''}.</span></div>` : ''}
  ${r.supersedes ? `<div class="banner info">${icon('history')}<span>Annule et remplace <a href="/rapports/${r.supersedes.id}">${esc(r.supersedes.doc_number || '#' + r.supersedes.id)}</a>.</span></div>` : ''}
  ${r.status === 'annule' ? `<div class="banner warn">${icon('alert')}<span>Ce rapport a été annulé par un responsable.</span></div>` : ''}
  <div class="tabs" role="tablist">
    <button role="tab" data-doc="synthese">${icon('dashboard')}Synthèse</button>
    <button role="tab" data-doc="pieces">${icon('upload')}Photos & pièces</button>
    ${docs.map((d) => `<button role="tab" data-doc="${d.id}">${icon(d.id === 'incert' ? 'activity' : 'file')}${esc(d.label)}${d.code && d.code !== 'Incert' ? ` <small>${esc(d.code)}</small>` : ''}</button>`).join('')}
  </div>
  <div id="doc-area"></div>`;

  // ----- actions -----
  const acts = [];
  if (r.canEdit) acts.push(`<a class="btn" href="/rapports/${r.id}/modifier">${icon('edit')}Modifier</a>`);
  if (r.canValidate) acts.push(`<button class="btn primary" data-act="validate">${icon('check')}Valider</button>`);
  const caps = state.config.capabilities || {};
  acts.push(`<button class="btn" data-act="print">${icon('printer')}Imprimer</button>`);
  if (caps.pdf) acts.push(`<button class="btn" data-act="pdf">${icon('download')}PDF</button>`);
  acts.push(`<button class="btn ${r.status === 'valide' ? 'primary' : ''}" data-act="excel">${icon('sheet')}Excel (.xlsm)</button>`);
  const more = [];
  if (r.status === 'valide' && !r.superseded_by_id) more.push(`<button data-act="newversion">${icon('layers')}Nouvelle version (annule et remplace)</button>`);
  if (r.status === 'valide' && caps.mail && caps.pdf) more.push(`<button data-act="mail">${icon('bell')}Envoyer par mail…</button>`);
  more.push(`<a href="/rapports/nouveau?from=${r.id}">${icon('copy')}Nouveau rapport pour cet appareil</a>`);
  if (r.dcvg_serial) more.push(`<a href="/appareils/dcvg/${encodeURIComponent(r.dcvg_serial)}">${icon('cpu')}Fiche appareil DCVG</a>`);
  if (r.status === 'brouillon' && r.canEdit) more.push(`<button data-act="delete" class="danger">${icon('trash')}Supprimer le brouillon</button>`);
  if (r.status === 'valide' && can('responsable')) more.push(`<button data-act="cancel" class="danger">${icon('x')}Annuler le rapport</button>`);
  acts.push(`<div class="menu-wrap"><button class="btn icon-only" data-act="more" aria-label="Plus d'actions" aria-haspopup="true">⋯</button><div class="menu" hidden>${more.join('')}</div></div>`);
  $('#actions', main).innerHTML = acts.join('');

  $('#actions', main).addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.dataset.act;
    const menu = $('.menu', main);
    if (act === 'more') { menu.hidden = !menu.hidden; return; }
    menu.hidden = true;
    try {
      if (act === 'print') {
        if (current === 'synthese') selectDoc('rapport');
        setTimeout(() => window.print(), 60);
      } else if (act === 'pdf') {
        b.disabled = true;
        const sel = current === 'synthese' || current === 'pieces' ? 'rapport' : current;
        toast('Préparation du PDF…', 'info', 2500);
        const res = await api(`/reports/${r.id}/pdf?docs=${encodeURIComponent(sel)}`, { raw: true });
        const m = /filename\*=UTF-8''([^;]+)/.exec(res.headers.get('Content-Disposition') || '');
        download(await res.blob(), m ? decodeURIComponent(m[1]) : `rapport-${r.id}.pdf`);
        b.disabled = false;
      } else if (act === 'mail') {
        await mailDialog();
      } else if (act === 'excel') {
        b.disabled = true;
        const res = await api(`/reports/${r.id}/excel`, { raw: true });
        const cd = res.headers.get('Content-Disposition') || '';
        const m = /filename\*=UTF-8''([^;]+)/.exec(cd);
        download(await res.blob(), m ? decodeURIComponent(m[1]) : `rapport-${r.id}.xlsm`);
        b.disabled = false;
      } else if (act === 'validate') {
        navigate(`/rapports/${r.id}/modifier`);
      } else if (act === 'newversion') {
        if (!(await confirmBox('Nouvelle version', 'Un nouveau brouillon (version suivante, « annule et remplace ») va être créé à partir de ce rapport. Le rapport actuel restera valide jusqu\'à la validation de la nouvelle version.', 'Créer la nouvelle version'))) return;
        try {
          const x = await post(`/reports/${r.id}/new-version`);
          navigate(`/rapports/${x.id}/modifier`);
        } catch (err) { if (err.data?.id) { toast(err.message, 'error'); navigate(`/rapports/${err.data.id}`); } else throw err; }
      } else if (act === 'delete') {
        if (!(await confirmBox('Supprimer le brouillon', 'Ce brouillon sera définitivement supprimé.', 'Supprimer', 'danger'))) return;
        await del(`/reports/${r.id}`);
        toast('Brouillon supprimé', 'success');
        navigate('/rapports');
      } else if (act === 'cancel') {
        const reason = await modal({
          title: 'Annuler le rapport',
          body: '<p>Le rapport sera marqué « annulé » et n\'apparaîtra plus dans l\'historique actif (il reste consultable). Indiquez le motif :</p><label class="field full"><textarea id="cancel-reason" rows="3" required></textarea></label>',
          actions: [{ label: 'Retour', value: null }, { label: 'Annuler le rapport', kind: 'danger', onClick: (w) => w.querySelector('#cancel-reason').value.trim() || (toast('Motif obligatoire', 'error'), false) }],
        });
        if (!reason) return;
        await post(`/reports/${r.id}/cancel`, { reason });
        toast('Rapport annulé', 'success');
        navigate(`/rapports/${r.id}`, { replace: true });
      }
    } catch (err) { b.disabled = false; toast(err.message, 'error'); }
  });
  document.addEventListener('click', (e) => { if (!e.target.closest('.menu-wrap')) { const m = $('.menu', main); if (m) m.hidden = true; } });

  // ----- onglets -----
  function selectDoc(docId) {
    current = docId;
    $$('.tabs [data-doc]', main).forEach((t) => t.setAttribute('aria-selected', String(t.dataset.doc === docId)));
    const area = $('#doc-area', main);
    if (docId === 'synthese') { area.innerHTML = synthese(); return; }
    if (docId === 'pieces') {
      area.innerHTML = '<section class="card" id="att"></section>';
      mountAttachments($('#att', area), r.id, { editable: r.canEdit || (can('responsable') && r.status !== 'annule') });
      return;
    }
    const d = docs.find((x) => x.id === docId);
    area.innerHTML = `<div class="paper-wrap">${d.render(r, ctx)}</div>`;
    fitPage($('.a4', area));
    fitScreen(area);
    const q = pageQuery();
    q.set('doc', docId);
    setPageUrl(`${pagePath()}?${q}`, { replace: true });
  }
  $('.tabs', main).addEventListener('click', (e) => { const t = e.target.closest('[data-doc]'); if (t) selectDoc(t.dataset.doc); });

  function synthese() {
    const reading = (keys) => keys.map((k) => r.inputs[k]).filter((v) => v !== undefined && v !== '');
    const kv = (l, v) => `<div class="kv"><span>${esc(l)}</span><b>${v === '' || v === undefined || v === null ? '<span class="muted">—</span>' : v}</b></div>`;
    const prs = reading(PRESSURE_READINGS), tps = reading(TEMP_READINGS);
    const spark = (vals, unit) => {
      const nums = vals.map((v) => Number(String(v).replace(',', '.'))).filter(Number.isFinite);
      if (nums.length < 2) return nums.length ? `<span class="mono">${fmtNum(nums[0])} ${unit}</span>` : '<span class="muted">—</span>';
      const min = Math.min(...nums), max = Math.max(...nums), span = max - min || 1;
      const pts = nums.map((v, i) => `${(i / (nums.length - 1)) * 200},${38 - ((v - min) / span) * 34}`).join(' ');
      return `<svg class="spark" viewBox="-4 -2 208 44" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}"/></svg><small class="muted mono">${fmtNum(min)} → ${fmtNum(max)} ${unit} · ${nums.length} relevés</small>`;
    };
    return `<div class="grid-synth">
      <section class="card hero ${r.status === 'brouillon' ? 'draft' : conf ? 'ok' : 'ko'}">
        <div class="hero-main">
          <div class="hero-label">${r.status === 'brouillon' ? 'Résultat provisoire (brouillon)' : 'Sanction'}</div>
          <div class="hero-sanction">${conf ? icon('check') : icon('x')}${esc(typeof S.C113 === 'string' ? S.C113 : '—')}</div>
          <div class="hero-marks">${[S.C115, S.C117 || r.inputs.C117, S.C116].filter((x) => x && typeof x === 'string').map((x) => `<span class="pill">${esc(x)}</span>`).join('')}</div>
        </div>
        <div class="hero-metrics">
          <div class="metric"><span>Erreur</span><b>${esc(fmtPct(S.C111, 2))}</b></div>
          <div class="metric"><span>Tolérance</span><b>± ${esc(fmtPct(S.C110, 1))}</b></div>
          <div class="metric"><span>Incertitude (k=2)</span><b>± ${esc(fmtPct(S.C112, 2))}</b></div>
        </div>
        <div class="gauge big">
          <div class="gauge-track"><span class="gauge-tol"></span>${pos !== null ? `<span class="gauge-dot ${Math.abs(pos) >= 1 ? 'ko' : ''}" style="left:${50 + pos * 40}%"></span>` : ''}</div>
          <div class="gauge-scale"><span>−${esc(fmtPct(tolN, 1))}</span><span>0</span><span>+${esc(fmtPct(tolN, 1))}</span></div>
        </div>
      </section>
      <section class="card">
        <h3>${icon('building')}Client & site</h3>
        ${kv('Demandeur', `<a href="/rapports?q=${encodeURIComponent(r.inputs.C3 || '')}">${esc(r.inputs.C3 || '')}</a>`)}
        ${kv('Adresse', esc(r.inputs.C4 || ''))}
        ${kv('Détenteur', esc(r.inputs.C8 || ''))}
        ${kv('Lieu de vérification', esc(r.inputs.C6 || ''))}
        ${kv('Point de comptage (PDC)', esc(r.inputs.C9 || ''))}
        ${kv('Département', esc(r.inputs.C5 || ''))}
      </section>
      <section class="card">
        <h3>${icon('cpu')}Instrument vérifié</h3>
        ${kv('DCVG', `${esc(r.inputs.C31 || '')} ${esc(r.inputs.C30 || '')}`)}
        ${kv('N° de série', r.inputs.C32 ? `<a class="mono" href="/appareils/dcvg/${encodeURIComponent(r.inputs.C32)}">${esc(r.inputs.C32)}</a>` : '')}
        ${kv('Conversion · gaz', `${esc(r.inputs.C29 || '')} · ${esc(r.inputs.C35 || '')}`)}
        ${kv('Compteur associé', `${esc(r.inputs.C57 || '')} ${r.inputs.C59 ? `<a class="mono" href="/appareils/compteur/${encodeURIComponent(r.inputs.C59)}">${esc(r.inputs.C59)}</a>` : ''}`)}
        ${kv('Calibre', esc(r.inputs.C61 || ''))}
        ${kv('Prochaine VPE compteur', esc(fmtDate(r.inputs.C15, { month: true })))}
      </section>
      <section class="card">
        <h3>${icon('activity')}Mesures</h3>
        ${kv('Pression absolue', `${esc(fmtNum(S.C87, 3))} bar`)}
        <div class="spark-row"><span>Pression réseau</span>${spark(prs, 'bar')}</div>
        ${kv('Température gaz moyenne', `${esc(fmtNum(S.C90, 2))} °C`)}
        <div class="spark-row"><span>Température gaz</span>${spark(tps, '°C')}</div>
        ${kv('C mesuré / C théorique', `${esc(fmtNum(S.C101, 4))} / ${esc(fmtNum(S.C102, 4))}`)}
        ${kv('Volume simulé', `${esc(fmtNum(S.C95))} m³`)}
      </section>
      <section class="card">
        <h3>${icon('shield')}Contrôles</h3>
        ${refused.length ? `<ul class="check-list">${refused.map((c) => `<li class="${c.value === 'REFUS' ? 'bad' : 'warn'}"><b>${esc(CHECK_LABELS[c.id] || c.id)}</b><span>${esc(c.value)}${CHECK_MESSAGES[c.id] ? ' — ' + esc(CHECK_MESSAGES[c.id]) : ''}</span></li>`).join('')}</ul>`
        : `<p class="ok-line">${icon('check')}Tous les contrôles sont OK.</p>`}
        ${r.inputs.C114 ? kv('Motif si refus', esc(r.inputs.C114)) : ''}
        ${r.inputs.C141 ? `<div class="obs"><span>Observations</span><p>${esc(r.inputs.C141)}</p></div>` : ''}
      </section>
      <section class="card">
        <h3>${icon('history')}Traçabilité</h3>
        ${kv('Version', esc(r.inputs.C10 || ''))}
        ${kv('Technicien', `${esc(r.technician?.fullName || '')} <small class="muted">${esc(r.technician?.code || '')}</small>`)}
        ${kv('Créé / modifié', esc(fmtDateTime(r.created_at)) + ' · ' + esc(fmtDateTime(r.updated_at)))}
        ${r.validated_at ? kv('Validé', `${esc(fmtDateTime(r.validated_at))} par ${esc(r.validator?.fullName || '')}`) : ''}
        ${kv("Date d'émission", esc(fmtDate(r.emission_date)))}
        ${kv('Signature', r.signature ? '<span class="txt-ok">apposée</span>' : '<span class="muted">non</span>')}
        ${kv('Signature du client', r.extra?.clientAbsent ? '<span class="muted">client absent pendant l\'intervention</span>' : r.extra?.clientSign?.img ? `<span class="csign-mini"><img src="${esc(r.extra.clientSign.img)}" alt="Signature du client"></span> <span class="txt-ok">${esc(r.extra.clientSign.name || 'apposée')}</span>` : '<span class="muted">non</span>')}
        ${r.extra?.tour?.id ? kv('Tournée', `<a href="/tournees/${+r.extra.tour.id}">${esc(r.extra.tour.name || 'Tournée')}</a>${r.extra.tour.gi ? ` <span class="tag tag-gi">${esc(r.extra.tour.gi)}</span>` : ''}`) : ''}
        ${kv('Paramètres figés', `${esc(r.refs.fichierParametres || '')} <small class="muted">${esc(r.refs.referenceTableur || '')}</small>`)}
      </section>
    </div>`;
  }
  selectDoc(current);

  // ----- envoi par mail -----
  async function mailDialog() {
    const d = await get(`/reports/${r.id}/email-defaults`);
    const avail = docs.filter((x) => x.id !== 'incert');
    await modal({
      title: 'Envoyer le rapport par mail',
      wide: true,
      body: `<div class="stack">
        <label class="field full"><span class="lbl">Destinataires</span><input id="m-to" value="${esc(d.to.join(', '))}" placeholder="adresse@client.fr, autre@client.fr"><small class="help">Séparez les adresses par une virgule. Elles seront proposées automatiquement pour ce client la prochaine fois.</small></label>
        <fieldset class="docs-pick"><legend class="lbl">Documents joints (un seul PDF)</legend>${avail.map((x) => `<label class="check"><input type="checkbox" value="${x.id}" ${x.id === 'rapport' || (x.id === 'constat' && r.inputs.C3) ? 'checked' : ''}><span>${esc(x.label)}</span></label>`).join('')}</fieldset>
        <label class="field full"><span class="lbl">Message (facultatif)</span><textarea id="m-msg" rows="4" placeholder="Bonjour, veuillez trouver ci-joint…"></textarea></label>
        ${d.history.length ? `<div class="small muted">Déjà envoyé : ${d.history.map((h) => `${esc(fmtDateTime(h.sent_at))} → ${esc(h.recipients)} ${h.status === 'envoye' ? '' : '<b class="txt-ko">(échec)</b>'}`).join('<br>')}</div>` : ''}
      </div>`,
      actions: [{ label: 'Annuler', value: null }, {
        label: 'Envoyer', kind: 'primary',
        onClick: async (w) => {
          const to = w.querySelector('#m-to').value;
          const sel = [...w.querySelectorAll('.docs-pick input:checked')].map((c) => c.value);
          if (!sel.length) { toast('Choisissez au moins un document.', 'error'); return false; }
          const x = await post(`/reports/${r.id}/email`, { to, docs: sel, message: w.querySelector('#m-msg').value });
          toast(`Rapport envoyé à ${x.to.join(', ')}`, 'success', 5000);
          return true;
        },
      }],
    });
  }
  if (query.get('send') === '1' && r.status === 'valide' && caps.mail && caps.pdf) {
    setPageUrl(`/rapports/${r.id}`, { replace: true });
    mailDialog().catch((e) => toast(e.message, 'error'));
  }
}
// Écran plus étroit que la page A4 (téléphone, tablette) : la page est réduite à la largeur de l'écran, avec des
// boutons pour l'agrandir ; un double appui passe de la page entière à la taille réelle. L'impression garde le A4.
let onResize = null;
function fitScreen(area) {
  if (onResize) removeEventListener('resize', onResize);
  const wrap = $('.paper-wrap', area), page = $('.a4', wrap);
  const real = page.offsetWidth; // largeur A4 à l'écran
  const bar = document.createElement('div');
  bar.className = 'doc-zoom';
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', 'Taille du document');
  bar.innerHTML = `<button class="icon-btn" data-z="out" aria-label="Réduire">${icon('minus')}</button><button class="btn small" data-z="fit" aria-live="polite"></button><button class="icon-btn" data-z="in" aria-label="Agrandir">${icon('plus')}</button><span class="muted small">Double appui pour agrandir</span>`;
  area.prepend(bar);
  let fit = 1, z = 1;
  const set = (v, at) => {
    const old = z;
    z = Math.min(2, Math.max(fit, v));
    if (z < fit * 1.02) z = fit;
    page.style.setProperty('--z', z.toFixed(4));
    const whole = z === fit;
    wrap.classList.toggle('zoomed', !whole);
    $('[data-z=fit]', bar).textContent = whole ? 'Page entière' : `${Math.round(z * 100)} % · Page entière`;
    $('[data-z=out]', bar).disabled = whole;
    $('[data-z=in]', bar).disabled = z >= 2;
    if (!at) return;
    // garde sous le doigt (ou au centre) l'endroit agrandi
    const k = z / old;
    wrap.scrollLeft += at.dx * (k - 1);
    scrollBy(0, at.dy * (k - 1));
  };
  const measure = () => {
    if (!area.contains(wrap)) { removeEventListener('resize', onResize); return; }
    const cs = getComputedStyle(wrap), room = wrap.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const whole = z === fit;
    fit = Math.min(1, Math.floor((room / real) * 1000) / 1000);
    bar.hidden = fit >= 1;
    set(whole || fit >= 1 ? fit : z);
  };
  const point = (x, y) => { const b = page.getBoundingClientRect(); return { x, y, dx: x - b.left, dy: y - b.top }; };
  const centre = () => { const b = wrap.getBoundingClientRect(); return point(b.left + wrap.clientWidth / 2, Math.min(innerHeight / 2, b.bottom)); };
  bar.addEventListener('click', (e) => {
    const k = e.target.closest('[data-z]')?.dataset.z;
    if (k === 'in') set(z * 1.4, centre()); else if (k === 'out') set(z / 1.4, centre()); else if (k) set(fit);
  });
  wrap.addEventListener('dblclick', (e) => { if (fit < 1 && page.contains(e.target)) { e.preventDefault(); getSelection()?.removeAllRanges(); set(z === fit ? 1 : fit, z === fit ? point(e.clientX, e.clientY) : null); } });
  onResize = measure;
  addEventListener('resize', onResize);
  measure();
}
// Comme la feuille Excel (« ajuster à une page ») : on réduit le contenu
// si le document dépasse la hauteur d'une page A4.
function fitPage(page) {
  if (!page) return;
  const inner = document.createElement('div');
  inner.className = 'a4-fit';
  for (const c of [...page.children]) if (!c.classList.contains('d-footer') && !c.classList.contains('d-watermark')) inner.append(c);
  page.prepend(inner);
  const fit = () => {
    inner.style.zoom = '';
    const avail = (297 - 9 - 13) * (page.offsetWidth / 210);
    let z = 1;
    for (let i = 0; i < 4 && inner.offsetHeight * z > avail; i++) {
      z = Math.max(0.7, Math.floor(z * (avail / (inner.offsetHeight * z)) * 1000) / 1000);
      inner.style.zoom = String(z);
    }
  };
  fit();
  page.__fit = fit;
  for (const img of page.querySelectorAll('img')) if (!img.complete) img.addEventListener('load', fit, { once: true });
}
// rendu exporté pour d'autres vues éventuelles
export { SECTIONS };
