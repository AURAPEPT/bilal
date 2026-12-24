// Saisie / modification d'un rapport (équivalent de la feuille « Saisie »)
import { get, post, put } from '../api.js';
import { setPageUrl } from '../env.js';
import { $, $$, esc, icon, toast, modal, debounce, fmtField, fmtPct, fmtDate, sanctionBadge } from '../util.js';
import { state, navigate, can, setLeaveGuard, updateBadges } from '../main.js';
import { queueDraft, outboxItem, dropDraft, syncedId, lookup } from '../offline.js';
import { attachPicker, listPicker, matches } from '../picker.js';
import { mountAttachments } from '../attachments.js';
import { scanPlate } from '../scan.js';
import { mountPad } from '../sigpad.js';
import { nearSerial } from '../../shared/plate.js';
import { SECTIONS, FIELD, PRESSURE_READINGS, TEMP_READINGS, TYPES_VERIF, CHECK_LABELS, CHECK_MESSAGES, ANOMALIES_022 } from '../../shared/schema.js';
import { compute, isErr, errCode } from '../../shared/calc.js';

const BAD = new Set(['REFUS']);
// téléphone : la saisie se fait étape par étape, une étape par écran
const WIZ = [
  { title: 'Client & installation', secs: ['tech', 'known', 'demande', 'prelim'] },
  { title: 'Appareil', secs: ['dcvg', 'enreg', 'capteurs', 'compteur', 'docs'] },
  { title: 'Mesures', secs: ['site', 'pdf', 'mesures', 'simulation', 'result'] },
  { title: 'Essais & index', secs: ['fonctionnel', 'resultats', 'index', 'annexes', 'result'] },
  { title: 'Validation', secs: ['verdict', 'divers', 'photos', 'signclient'], final: true },
];
const WIZ_MQ = '(max-width: 900px)';
const WARN = new Set(['ANOMALIE', 'AJOURNEMENT', 'ALERTE', 'Nom non trouvé']);
const sameText = (a, b) => !!a && !!b && String(a).trim().toUpperCase() === String(b).trim().toUpperCase();
// type d'intervention d'une tournée -> type de vérification du rapport (seulement s'il est sans ambiguïté)
function typeFromTour(t) {
  const n = String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const code = /\b(vpe|pe|periodique)\b/.test(n) ? 'PE' : /\b(mes|mise en service)\b/.test(n) ? 'MES' : /\b(par|reparation)\b/.test(n) ? 'PAR' : null;
  return code ? TYPES_VERIF.find((x) => x.code === code)?.label || null : null;
}

export default async function editor(main, params, query) {
  const id = params[0] ? +params[0] : null;
  const cfg = state.config;
  if (!cfg.refs) {
    main.innerHTML = `<div class="empty">${icon('sheet')}<h2>Paramétrage requis</h2><p>Un administrateur doit d'abord importer le classeur Excel modèle (listes, étalons).</p>${can('admin') ? '<a class="btn primary" href="/admin/modele">Importer le modèle</a>' : ''}</div>`;
    return;
  }
  const clientList = cfg.clients || [];
  let report = null;
  let inputs = {};
  let extra = { for022: { anomalies: [] }, for119: {}, grt: {} };
  let refs = { ...cfg.refs, plagesTempAmb: cfg.lists?.plagesTempAmb || [] };
  let technicianId = state.user.id;
  // brouillon enregistré sur l'appareil pendant une coupure réseau
  let localKey = query.get('local') || null;
  const local = localKey ? outboxItem(localKey) : null;
  if (localKey && !local) {
    const sid = syncedId(localKey);
    toast('Ce brouillon a déjà été synchronisé.', 'info');
    navigate(sid ? `/rapports/${sid}/modifier` : '/rapports', { replace: true });
    return;
  }
  if (local) {
    inputs = { ...local.body.inputs };
    extra = { for022: { anomalies: [] }, for119: {}, grt: {}, ...local.body.extra };
    if (local.body.technicianId) technicianId = +local.body.technicianId;
    if (local.reportId) report = { id: local.reportId };
  } else if (id) {
    report = await get(`/reports/${id}`);
    if (!report.canEdit) { navigate(`/rapports/${id}`, { replace: true }); return; }
    inputs = { ...report.inputs };
    extra = { for022: { anomalies: [] }, for119: {}, grt: {}, ...report.extra };
    refs = report.refs;
    technicianId = report.technician_id;
  } else {
    for (const f of Object.values(FIELD)) if (f.def !== undefined) inputs[f.key] = f.def;
    // un seul client dans la liste (GRDF) : déjà choisi
    if (clientList.length === 1) inputs.C3 = clientList[0].name;
    inputs.C7 = new Date().toISOString().slice(0, 10);
    const from = query.get('from');
    if (from) {
      try {
        const p = await get(`/reports/${from}/prefill`);
        if (clientList.length && !clientList.some((c) => c.name === p.inputs.C3)) delete p.inputs.C3;
        Object.assign(inputs, p.inputs);
        inputs.C7 = new Date().toISOString().slice(0, 10);
        toast(`Données reprises depuis ${p.from.doc_number || 'le rapport #' + p.from.id}`, 'success');
      } catch (e) { toast(e.message, 'error'); }
    }
    // intervention d'une tournée : n° GI, n° de série, client, adresse et type repris de la tournée
    const tourId = query.get('tour'), stopId = query.get('stop');
    if (tourId && stopId) {
      try {
        const t = await get(`/tours/${encodeURIComponent(tourId)}`);
        const st = t.data.stops.find((x) => x.id === stopId);
        if (!st) throw new Error('Intervention introuvable dans la tournée.');
        extra.tour = { id: t.id, stop: st.id, gi: st.gi || '', name: t.name, site: st.site || '' };
        if (st.gi) inputs.C9 = st.gi; // « Identification point de comptage » : N° GI, n° de contrat…
        if (st.serial) inputs.C32 = st.serial;
        const cl = clientList.find((c) => sameText(c.name, st.client));
        if (cl) { inputs.C3 = cl.name; if (!inputs.C4 && cl.address) inputs.C4 = cl.address; if (!inputs.C5 && cl.departement) inputs.C5 = cl.departement; }
        else if (!clientList.length && st.client) inputs.C3 = st.client;
        const addr = [st.address, [st.postcode, st.city].filter(Boolean).join(' ')].filter(Boolean).join(', ');
        if (!inputs.C6 && addr) inputs.C6 = addr;
        const ty = typeFromTour(st.type);
        if (ty) inputs.B11 = ty;
      } catch (e) { toast(`Rapport non rattaché à la tournée : ${e.message}`, 'error', 6000); }
    }
  }
  const tourLink = extra.tour && extra.tour.id ? extra.tour : null;
  const lists = { ...cfg.lists, typesVerif: TYPES_VERIF.map((t) => t.label) };
  let techs = [];
  if (can('responsable')) {
    try { techs = await get('/users/technicians'); } catch { techs = [{ id: technicianId, full_name: technicianId === state.user.id ? state.user.fullName : 'Technicien #' + technicianId, code: '' }]; }
  }

  let dirty = false;
  let saving = false;
  let result = null;
  setLeaveGuard(() => dirty);

  main.innerHTML = `<div class="ed-root">
  <div class="page-head sticky-head">
    <div>
      <a class="back" href="${id ? `/rapports/${id}` : '/rapports'}">${icon('back')}${id ? 'Retour au rapport' : 'Rapports'}</a>
      <h1>${id ? 'Modifier le rapport' : 'Nouveau rapport de vérification'}</h1>
      <div class="sub"><span class="mono" id="doc-number">—</span> <span class="pill pill-draft">Brouillon</span> <span class="muted small" id="save-state"></span></div>
    </div>
    <div class="actions">
      ${!id ? `<button class="btn" id="btn-prefill">${icon('copy')}Reprendre un appareil existant</button>` : ''}
      <button class="btn" id="btn-save">${icon('save')}Enregistrer</button>
      <button class="btn primary" id="btn-validate">${icon('check')}Valider le rapport</button>
    </div>
    <div class="wiz-head">
      <div class="wiz-top">
        <button type="button" class="wiz-back" aria-label="Étape précédente">${icon('back')}</button>
        <h2 class="wiz-title"></h2>
        <span class="wiz-count"></span>
      </div>
      <div class="wiz-bar">${WIZ.map((w, i) => `<button type="button" data-wiz="${i}" aria-label="Étape ${i + 1} : ${esc(w.title)}"><span>${esc(w.title.split(' &')[0])}</span></button>`).join('')}</div>
      <div class="wiz-doc mono"></div>
    </div>
  </div>
  <div class="editor">
    <nav class="steps" aria-label="Sections du rapport">
      ${SECTIONS.map((s, i) => `<a href="#sec-${s.id}" class="step" data-sec="${s.id}"><span class="step-n">${i + 1}</span><span class="step-t">${esc(s.title)}</span><span class="step-flag"></span></a>`).join('')}
      <a href="#sec-annexes" class="step" data-sec="annexes"><span class="step-n">${SECTIONS.length + 1}</span><span class="step-t">Documents annexes</span><span class="step-flag"></span></a>
      <a href="#sec-photos" class="step" data-sec="photos"><span class="step-n">${SECTIONS.length + 2}</span><span class="step-t">Photos & pièces jointes</span><span class="step-flag"></span></a>
      <a href="#sec-signclient" class="step" data-sec="signclient"><span class="step-n">${SECTIONS.length + 3}</span><span class="step-t">Signature du client</span><span class="step-flag"></span></a>
    </nav>
    <form class="sheet" id="sheet" novalidate autocomplete="off">
      <div class="wiz-verdict wiz-only" id="wiz-verdict" data-sec="verdict" aria-live="polite"></div>
      ${tourLink ? `<section class="card tour-link" data-sec="known"><span class="wk-ico">${icon('route')}</span>
        <div><b>Intervention${tourLink.gi ? ` <span class="tag tag-gi">${esc(tourLink.gi)}</span>` : ''}${tourLink.site ? ` · ${esc(tourLink.site)}` : ''}</b><small>Tournée « ${esc(tourLink.name || '')} » — à la validation du rapport, l'intervention est cochée « faite » dans la tournée.</small></div>
        <a class="btn small" href="/tournees/${tourLink.id}">${icon('map')}Voir la tournée</a></section>` : ''}
      ${!id ? `<section class="card wiz-only wiz-known" data-sec="known"><span class="wk-ico">${icon('history')}</span>
        <div><b>Appareil déjà vérifié ?</b><small>Retrouvez-le par son n° de série : client, site et identification sont repris de son dernier rapport.</small></div>
        <button type="button" class="btn" id="wiz-known">${icon('search')}Rechercher un appareil</button></section>` : ''}
      ${can('responsable') ? `<section class="card" data-sec="tech"><div class="field-grid"><label class="field"><span>Responsable de la vérification (technicien)</span>
        <select id="technician">${techs.map((t) => `<option value="${t.id}" ${t.id === technicianId ? 'selected' : ''}>${esc(t.full_name)} — ${esc(t.code)}</option>`).join('')}</select></label></div></section>` : ''}
      ${SECTIONS.map(renderSection).join('')}
      ${renderAnnexes()}
      <section class="card sec" id="sec-photos" data-sec="photos"><div id="attach-zone" style="--n:'${SECTIONS.length + 2}.'"></div></section>
      <section class="card sec" id="sec-signclient" data-sec="signclient">
        <h2><span class="sec-ico">${icon('pen')}</span><span class="sec-n">${SECTIONS.length + 3}.</span> Signature du client</h2>
        <p class="muted small">Facultatif : faites signer le client sur l'écran en fin d'intervention, ou cochez « Client absent » s'il n'était pas là. La signature (ou la mention « Client absent ») apparaît sur la fiche mouvement GRDF (case « Signature du client ») et sur la page du rapport.</p>
        <div id="client-sign"></div>
      </section>
      <div class="wiz-result wiz-only" id="wiz-result" data-sec="result"></div>
    </form>
    <aside class="live" id="live" aria-live="polite"></aside>
  </div>
  <div class="wiz-foot">
    <small class="wiz-save" id="wiz-save"></small>
    <button type="button" class="btn primary block wiz-next" id="wiz-next"></button>
  </div>
  </div>`;

  // valeurs d'une liste du classeur (avec leur groupe pour les CET et checksums)
  function listValues(name) {
    if (name === 'approbations' && lists.approbationGroups) return lists.approbationGroups.flatMap((g) => g.items.map((v) => ({ value: String(v), group: g.group })));
    if (name === 'checksums' && lists.checksumGroups) return lists.checksumGroups.flatMap((g) => g.items.map((v) => ({ value: String(v), group: g.group })));
    return lists[name] || [];
  }

  function fieldHtml(f) {
    const v = inputs[f.key] ?? '';
    const req = f.required ? '<i class="req" title="Obligatoire">*</i>' : '';
    const helpText = f.key === 'C3' && clientList.length ? (can('admin') ? 'Liste modifiable dans Clients & sites' : '') : f.help;
    const help = helpText ? `<small class="help">${esc(helpText)}</small>` : '';
    const cls = `field w-${f.width || 'md'} ${f.type === 'textarea' ? 'full' : ''}`;
    const chip = f.check ? `<span class="chk" data-chk="${f.check}"></span>` : '';
    let control, short = false;
    if (f.key === 'C3' && clientList.length) {
      // liste fermée des clients (Administration : Clients & sites › Gérer la liste des clients)
      const names = clientList.map((c) => c.name);
      control = `<select name="C3" id="f-C3"><option value=""></option>${names.map((n) => `<option ${n === v ? 'selected' : ''}>${esc(n)}</option>`).join('')}${v && !names.includes(v) ? `<option selected>${esc(v)}</option>` : ''}</select>`;
    } else if (f.type === 'computed') {
      control = `<output class="computed" data-out="${f.key}">—</output>`;
    } else if (f.type === 'select') {
      const opts = f.options || lists[f.list] || [];
      short = opts.length > 1 && opts.length <= 3 && opts.every((o) => String(o).length <= 9);
      control = `${short ? segHtml(f, opts) : ''}<select name="${f.key}" id="f-${f.key}"${short ? ' class="seg-src" tabindex="-1"' : ''}><option value=""></option>${opts.map((o) => `<option ${String(o) === String(v) ? 'selected' : ''}>${esc(o)}</option>`).join('')}${v && !opts.map(String).includes(String(v)) ? `<option selected>${esc(v)}</option>` : ''}</select>`;
    } else if (f.type === 'combo') {
      control = `<input name="${f.key}" id="f-${f.key}" data-list="${f.list}" value="${esc(v)}">`;
    } else if (f.type === 'date') {
      control = `<input type="date" name="${f.key}" id="f-${f.key}" value="${esc(v)}" min="1950-01-01" max="2100-12-31">`;
    } else if (f.type === 'textarea') {
      control = `<textarea name="${f.key}" id="f-${f.key}" rows="3">${esc(v)}</textarea>`;
    } else if (f.type === 'number' || f.type === 'int') {
      control = `<input name="${f.key}" id="f-${f.key}" inputmode="decimal" value="${esc(v)}" class="num" ${f.expr ? 'placeholder="ex. 3,215+1,01325"' : ''}>`;
    } else {
      control = `<input name="${f.key}" id="f-${f.key}" value="${esc(v)}" ${f.maxlength ? `maxlength="${f.maxlength}"` : ''}>`;
    }
    // <div> pour les boutons : dans un <label>, toucher le libellé cocherait la première réponse
    const el = short ? 'div' : 'label';
    return `<${el} class="${cls}" data-field="${f.key}"><span class="lbl">${esc(f.label)}${req}${chip}</span>${control}${help}<small class="chk-msg" data-msg="${f.check || ''}"></small></${el}>`;
  }

  // listes de 2 ou 3 réponses courtes (OUI / NON, T / PT / PTZ…) : des boutons, un seul toucher.
  // La liste reste dans la page et garde la valeur : calculs, scan et reprise d'appareil passent par elle.
  function segHtml(f, opts) {
    return `<span class="seg-ctl" role="group" aria-label="${esc(f.label)}" data-seg="${f.key}">${opts.map((o) => `<button type="button" data-v="${esc(o)}" aria-pressed="false">${esc(o)}</button>`).join('')}</span>`;
  }
  function syncSegs() {
    for (const g of $$('[data-seg]', main)) {
      const sel = $(`#f-${g.dataset.seg}`, main), btns = [...g.children];
      // valeur hors des réponses proposées (ancien rapport) : on montre la liste
      const known = !sel.value || btns.some((b) => b.dataset.v === sel.value);
      g.hidden = !known; sel.classList.toggle('seg-src', known);
      for (const b of btns) b.setAttribute('aria-pressed', String(b.dataset.v === sel.value));
    }
  }

  function renderSection(s, i) {
    let body;
    if (s.readings) {
      const top = s.fields.filter((f) => ['C85', 'C89', 'C92'].includes(f.key));
      const rest = s.fields.filter((f) => !['C85', 'C89', 'C92'].includes(f.key));
      body = `<div class="field-grid">${top.map(fieldHtml).join('')}</div>
        <div class="readings">
          <div class="reading-block"><h4>Pression réseau relative (bar) — relevés PMANO</h4>
            <div class="reading-grid">${PRESSURE_READINGS.map((k, j) => `<label><span>${j + 1}</span><input name="${k}" id="f-${k}" inputmode="decimal" class="num" value="${esc(inputs[k] ?? '')}" aria-label="Relevé pression ${j + 1}"></label>`).join('')}</div>
          </div>
          <div class="reading-block"><h4>Température gaz (°C) — relevés Tm</h4>
            <div class="reading-grid">${TEMP_READINGS.map((k, j) => `<label><span>${j + 1}</span><input name="${k}" id="f-${k}" inputmode="decimal" class="num" value="${esc(inputs[k] ?? '')}" aria-label="Relevé température ${j + 1}"></label>`).join('')}</div>
          </div>
        </div>
        <div class="field-grid computed-grid">${rest.map(fieldHtml).join('')}</div>`;
    } else if (s.indexes) {
      const g = (grp) => s.fields.filter((f) => f.group === grp);
      const av = g('avant'), ap = g('apres'), ec = g('ecart');
      const rowLabels = ['Volume mesuré compteur (m³)', 'Volume mesuré DCVG (m³)', 'Volume de base DCVG (Nm³)', 'Volume mesuré enregistreur (m³)', 'Volume de base enregistreur (Nm³)'];
      body = `<div class="table-wrap"><table class="index-table"><thead><tr><th></th><th>Avant intervention</th><th>Après intervention</th><th>Écart</th></tr></thead><tbody>
        ${rowLabels.map((l, j) => `<tr><th scope="row">${l}</th>
          <td><input name="${av[j].key}" id="f-${av[j].key}" inputmode="decimal" class="num" value="${esc(inputs[av[j].key] ?? '')}" aria-label="${esc(l)} avant"></td>
          <td><input name="${ap[j].key}" id="f-${ap[j].key}" inputmode="decimal" class="num" value="${esc(inputs[ap[j].key] ?? '')}" aria-label="${esc(l)} après"></td>
          <td><output class="computed" data-out="${ec[j].key}">—</output></td></tr>`).join('')}
      </tbody></table></div>`;
    } else {
      body = `<div class="field-grid">${s.fields.map(fieldHtml).join('')}</div>`;
    }
    // plaque signalétique : photo → informations proposées pour les champs
    const scan = s.id === 'dcvg' || s.id === 'compteur' ? `<div class="scan-bar">
      <button type="button" class="btn scan-btn" data-scan="${s.id}">${icon('camera')}Scanner la plaque ${s.id === 'dcvg' ? 'du DCVG' : 'du compteur'}</button>
      <button type="button" class="btn ghost small" data-scan="${s.id}" data-gallery="1">ou choisir une photo</button></div>` : '';
    return `<section class="card sec" id="sec-${s.id}" data-sec="${s.id}">
      <h2><span class="sec-ico">${icon(s.icon)}</span><span class="sec-n">${i + 1}.</span> ${esc(s.title)}</h2>${scan}${body}</section>`;
  }

  function renderAnnexes() {
    const a = extra.for022 || {}, b = extra.for119 || {}, g = extra.grt || {};
    const dreets = lists.dreets || [];
    return `<section class="card sec" id="sec-annexes" data-sec="annexes">
      <h2><span class="sec-ico">${icon('layers')}</span><span class="sec-n">${SECTIONS.length + 1}.</span> Documents annexes</h2>
      <p class="muted small">Ces informations complètent le courrier d'anomalies (FOR SCE 022), la fiche d'ajournement (FOR SCE 119) et la fiche d'intervention GRT. Elles sont facultatives.</p>
      <details class="annex" ${a.anomalies?.length || a.autre ? 'open' : ''}><summary>Courrier d'anomalies à la DREETS — FOR SCE 022</summary>
        <div class="field-grid">
          <label class="field w-md"><span class="lbl">DREETS destinataire</span><select data-x="for022.region"><option value=""></option>${dreets.map(([r]) => `<option ${r === a.region ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select></label>
        </div>
        <fieldset class="checks"><legend>Anomalies constatées</legend>
          ${ANOMALIES_022.map((t, i) => `<label class="check"><input type="checkbox" data-anom="${i}" ${(a.anomalies || []).includes(i) ? 'checked' : ''}><span>${esc(t)}</span></label>`).join('')}
        </fieldset>
        <div class="field-grid">
          <label class="field full"><span class="lbl">Autre anomalie</span><input data-x="for022.autre" value="${esc(a.autre || '')}"></label>
          <label class="field full"><span class="lbl">Commentaires</span><textarea rows="2" data-x="for022.commentaires">${esc(a.commentaires || '')}</textarea></label>
        </div>
      </details>
      <details class="annex" ${b.cause ? 'open' : ''}><summary>Fiche d'ajournement de VPE DCVG — FOR SCE 119</summary>
        <div class="field-grid">
          <label class="field w-lg"><span class="lbl">Identification de la cause</span><input data-list="ajournement" data-x="for119.cause" value="${esc(b.cause || '')}"></label>
          <label class="field full"><span class="lbl">Commentaires</span><textarea rows="2" data-x="for119.commentaires">${esc(b.commentaires || '')}</textarea></label>
        </div>
      </details>
      <details class="annex" ${g.agence ? 'open' : ''}><summary>Fiche d'intervention GRT (DCVG de type PTZ)</summary>
        <div class="field-grid">
          <label class="field w-md"><span class="lbl">Territoire / agence</span><select data-x="grt.agence"><option value=""></option>${(lists.agencesGRT || []).map((v) => `<option ${v === g.agence ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
          <label class="field w-sm"><span class="lbl">Heure relevé AVANT</span><input type="time" data-x="grt.heureAvant" value="${esc(g.heureAvant || '')}"></label>
          <label class="field w-sm"><span class="lbl">Heure relevé APRÈS</span><input type="time" data-x="grt.heureApres" value="${esc(g.heureApres || '')}"></label>
        </div>
        <div class="table-wrap"><table class="index-table"><thead><tr><th>Contrôle au point de fonctionnement</th><th>Pression (barA)</th><th>Température (°C)</th><th>CC</th></tr></thead><tbody>
          <tr><th scope="row">Valeurs étalon</th>${['D20', 'F20', 'H20'].map((k) => `<td><input class="num" inputmode="decimal" data-x="grt.${k}" value="${esc(g[k] ?? '')}" placeholder="${k === 'D20' ? 'auto : pression étalon' : k === 'F20' ? 'auto : T étalon' : 'auto : coef. C'}"></td>`).join('')}</tr>
          <tr><th scope="row">Valeurs DCVG</th>${['D21', 'F21', 'H21'].map((k) => `<td><input class="num" inputmode="decimal" data-x="grt.${k}" value="${esc(g[k] ?? '')}" placeholder="${k === 'D21' ? 'auto : pression affichée' : k === 'H21' ? 'auto : coef. C affiché' : ''}"></td>`).join('')}</tr>
        </tbody></table></div>
        <label class="field full"><span class="lbl">Observations</span><textarea rows="2" data-x="grt.observations">${esc(g.observations || '')}</textarea></label>
      </details>
    </section>`;
  }

  // ---------- calcul en direct ----------
  const form = $('#sheet', main);
  function readForm() {
    for (const el of $$('[name]', form)) {
      const v = el.value;
      if (v === '' || v === null) delete inputs[el.name]; else inputs[el.name] = v;
    }
  }
  function show(v, f) {
    if (v === null || v === undefined || v === '') return '—';
    if (isErr(v)) return errCode(v);
    return fmtField(v, f?.fmt);
  }
  function recalc() {
    syncSegs();
    try {
      result = compute(inputs, { refs, lists: { plagesTempAmb: refs.plagesTempAmb || [] } });
    } catch (e) { console.error(e); return; }
    const S = result.S;
    for (const o of $$('[data-out]', form)) {
      const k = o.dataset.out;
      o.textContent = show(S[k], FIELD[k]);
      o.classList.toggle('err', isErr(S[k]));
    }
    // statut des contrôles à côté des champs
    const checkVal = {};
    for (const c of result.checks) checkVal[c.id] = c.value;
    checkVal.F53 = checkVal.F39;
    checkVal.F63 = checkVal.F37;
    for (const el of $$('[data-chk]', form)) {
      const v = checkVal[el.dataset.chk];
      el.className = 'chk ' + (BAD.has(v) ? 'bad' : WARN.has(v) ? 'warn' : v === 'OK' ? 'ok' : 'na');
      el.textContent = v === undefined || v === '' ? '' : v;
      const msg = el.closest('.field')?.querySelector('.chk-msg');
      if (msg) msg.textContent = BAD.has(v) || WARN.has(v) ? CHECK_MESSAGES[el.dataset.chk] || '' : '';
    }
    $('#doc-number', main).textContent = typeof S.C2 === 'string' ? S.C2 : 'N° de document : renseigner département, type, date et n° de série';
    $('.wiz-doc', main).textContent = typeof S.C2 === 'string' ? S.C2 : '';
    renderLive();
    renderWiz();
    flagSteps();
  }

  // champs obligatoires encore vides d'une section
  const missingIn = (s) => s.fields.filter((f) => f.required && !inputs[f.key]).length
    + (s.readings && !PRESSURE_READINGS.some((k) => inputs[k]) ? 1 : 0) + (s.readings && !TEMP_READINGS.some((k) => inputs[k]) ? 1 : 0);
  function flagSteps() {
    const badSecs = new Set();
    for (const s of SECTIONS) {
      const st = $(`.step[data-sec="${s.id}"] .step-flag`, main);
      const missing = missingIn(s);
      const bad = s.fields.some((f) => f.check && $(`[data-chk="${f.check}"]`, form)?.classList.contains('bad'));
      const warn = s.fields.some((f) => f.check && $(`[data-chk="${f.check}"]`, form)?.classList.contains('warn'));
      st.className = 'step-flag ' + (bad ? 'bad' : missing ? 'todo' : warn ? 'warn' : 'done');
      st.title = bad ? 'Contrôle en refus' : missing ? `${missing} champ(s) obligatoire(s) à remplir` : warn ? 'Point d\'attention' : 'Complet';
      if (bad) badSecs.add(s.id);
    }
    $$('.wiz-bar button', main).forEach((b, j) => b.classList.toggle('bad', WIZ[j].secs.some((x) => badSecs.has(x))));
  }

  function renderLive() {
    const S = result.S;
    const sanction = S.C113;
    const err = S.C111, tol = S.C110, inc = S.C112;
    const errNum = typeof err === 'number' ? err : null;
    const tolNum = typeof tol === 'number' ? tol : null;
    const pos = errNum !== null && tolNum ? Math.max(-1, Math.min(1, errNum / tolNum)) : null;
    const items = result.checks.filter((c) => c.value && c.value !== 'OK' && c.value !== '');
    const refused = items.filter((c) => BAD.has(c.value) && c.id !== 'F112');
    $('#live', main).innerHTML = `
      <div class="live-card ${sanction === 'RECONNU CONFORME' ? 'ok' : 'ko'}">
        <div class="live-label">Sanction en direct</div>
        <div class="live-sanction">${sanction === 'RECONNU CONFORME' ? icon('check') + 'RECONNU CONFORME' : icon('x') + esc(isErr(sanction) ? errCode(sanction) : sanction || '—')}</div>
        <div class="live-sub">${esc(show(S.C115))}${S.C116 ? ' · ' + esc(S.C116) : ''}</div>
      </div>
      <div class="live-card">
        <div class="kv"><span>Erreur</span><b class="${errNum !== null && tolNum !== null && Math.abs(errNum) > tolNum ? 'txt-ko' : ''}">${esc(show(err, { fmt: 'pct2' }))}</b></div>
        <div class="gauge" title="Erreur par rapport à la tolérance">
          <div class="gauge-track"><span class="gauge-tol"></span>${pos !== null ? `<span class="gauge-dot ${Math.abs(pos) >= 1 ? 'ko' : ''}" style="left:${50 + pos * 40}%"></span>` : ''}</div>
          <div class="gauge-scale"><span>−${esc(fmtPct(tolNum, 1))}</span><span>0</span><span>+${esc(fmtPct(tolNum, 1))}</span></div>
        </div>
        <div class="kv"><span>Tolérance (EMT)</span><b>± ${esc(show(tol, { fmt: 'pct1' }))}</b></div>
        <div class="kv"><span>Incertitude (k=2)</span><b>± ${esc(show(inc, { fmt: 'pct2' }))}</b></div>
        <div class="kv"><span>C mesuré / C théorique</span><b>${esc(show(S.C101, { fmt: 'n3' }))} / ${esc(show(S.C102, { fmt: 'n3' }))}</b></div>
        <div class="kv"><span>Pabs · Tm</span><b>${esc(show(S.C87, { fmt: 'n3' }))} bar · ${esc(show(S.C90, { fmt: 'n2' }))} °C</b></div>
      </div>
      <div class="live-card">
        <div class="live-label">Contrôles ${refused.length ? `<span class="count ko">${refused.length} refus</span>` : ''}</div>
        ${items.length ? checkItems(items)
        : `<p class="muted small">${icon('check')} Tous les contrôles sont OK.</p>`}
      </div>`;
  }

  function checkItems(items) {
    return `<ul class="check-list">${items.map((c) => `<li class="${BAD.has(c.value) ? 'bad' : 'warn'}"><a href="#" data-goto="${c.id}"><b>${esc(CHECK_LABELS[c.id] || c.id)}</b><span>${esc(c.value)}${CHECK_MESSAGES[c.id] ? ' — ' + esc(CHECK_MESSAGES[c.id]) : ''}</span></a></li>`).join('')}</ul>`;
  }
  function renderWiz() {
    const S = result.S;
    const err = S.C111, tol = S.C110;
    const errNum = typeof err === 'number' ? err : null;
    const tolNum = typeof tol === 'number' ? tol : null;
    const inTol = errNum !== null && tolNum !== null ? Math.abs(errNum) <= tolNum : null;
    const pending = errNum === null; // mesures pas encore suffisantes pour calculer l'erreur
    const conforme = S.C113 === 'RECONNU CONFORME';
    const refus = result.checks.filter((c) => BAD.has(c.value) && c.id !== 'F112');
    const r = $('#wiz-result', form);
    r.classList.toggle('ok', !pending && conforme);
    r.classList.toggle('ko', !pending && !conforme);
    r.innerHTML = `
      <div class="wr-row">${icon('gauge')}<div><small>Erreur au point de fonctionnement</small><b>${esc(show(err, { fmt: 'pct2' }))}</b></div>${inTol === null ? '' : `<span class="wr-chip ${inTol ? 'ok' : 'ko'}">${inTol ? icon('check') + 'Conforme' : icon('x') + 'Hors tolérance'}</span>`}</div>
      <div class="wr-row">${icon('target')}<div><small>Tolérance (EMT) · incertitude (k=2)</small><b>± ${esc(show(tol, { fmt: 'pct1' }))} · ± ${esc(show(S.C112, { fmt: 'pct2' }))}</b></div></div>
      <div class="wr-row">${icon('award')}<div><small>Sanction en direct</small><b class="wr-s">${pending ? 'En attente des mesures' : conforme ? 'Reconnu conforme' : 'Refusé'}</b></div>${refus.length ? `<span class="wr-chip ko">${refus.length} refus</span>` : ''}</div>`;
    const v = $('#wiz-verdict', form);
    v.classList.toggle('ok', !pending && conforme);
    v.classList.toggle('ko', !pending && !conforme);
    const code = TYPES_VERIF.find((t) => t.label === inputs.B11)?.code;
    const sub = [inputs.C32, inputs.C3, code].filter(Boolean).join(' · ');
    const items = result.checks.filter((c) => c.value && c.value !== 'OK' && c.value !== '');
    v.innerHTML = `<div class="wv-top"><span class="wv-ico">${icon(pending ? 'clock' : conforme ? 'check' : 'x')}</span>
        <div><div class="wv-title">${pending ? 'Résultat en attente' : conforme ? 'Appareil conforme' : 'Appareil refusé'}</div><div class="wv-sub">${esc(sub || 'Complétez les étapes précédentes')}</div></div></div>
      <div class="wv-kv">
        <div class="kv"><span>Erreur</span><b class="mono">${esc(show(err, { fmt: 'pct2' }))}</b></div>
        <div class="kv"><span>Tolérance (EMT)</span><b class="mono">± ${esc(show(tol, { fmt: 'pct1' }))}</b></div>
        <div class="kv"><span>Incertitude (k=2)</span><b class="mono">± ${esc(show(S.C112, { fmt: 'pct2' }))}</b></div>
        <div class="kv"><span>Vignette</span><b>${esc(show(S.C115))}${S.C116 ? ' · ' + esc(S.C116) : ''}</b></div>
      </div>
      ${items.length ? `<div class="wv-checks"><div class="wv-label">Contrôles à revoir${refus.length ? ` · <b class="txt-ko">${refus.length} refus</b>` : ''}</div>${checkItems(items)}</div>` : ''}`;
  }

  // aller au champ d'un contrôle (panneau en direct, carte de validation sur téléphone)
  function gotoCheck(id) {
    const chk = $(`[data-chk="${id}"]`, form) || $(`[data-msg="${id}"]`, form);
    const field = chk?.closest('.field') || ($(`[data-out="C111"]`, form)?.closest('.field'));
    wizReveal(field);
    if (field) { field.scrollIntoView({ behavior: 'smooth', block: 'center' }); field.classList.add('flash'); setTimeout(() => field.classList.remove('flash'), 1400); if (!window.matchMedia?.('(pointer: coarse)').matches) field.querySelector('input,select,textarea')?.focus({ preventScroll: true }); }
  }
  for (const box of [$('#live', main), $('#wiz-verdict', form)]) box.addEventListener('click', (e) => {
    const a = e.target.closest('[data-goto]');
    if (!a) return;
    e.preventDefault();
    gotoCheck(a.dataset.goto);
  });

  // ---------- extra (annexes) ----------
  function readExtra() {
    for (const el of $$('[data-x]', form)) {
      const [grp, key] = el.dataset.x.split('.');
      extra[grp] ||= {};
      if (el.value === '') delete extra[grp][key]; else extra[grp][key] = el.value;
    }
    extra.for022.anomalies = $$('[data-anom]', form).filter((c) => c.checked).map((c) => +c.dataset.anom);
  }

  // ---------- enregistrement ----------
  const saveState = $('#save-state', main);
  const hhmm = () => new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  async function save({ silent = false } = {}) {
    if (saving) return false;
    saving = true;
    readForm(); readExtra();
    const body = { inputs, extra, technicianId: $('#technician', main)?.value };
    saveState.textContent = 'Enregistrement…';
    try {
      if (!report && localKey && syncedId(localKey)) report = { id: syncedId(localKey) };
      const wasNew = !report;
      if (report) await put(`/reports/${report.id}`, body);
      else {
        const r = await post('/reports', body);
        report = { id: r.id };
        setPageUrl(`/rapports/${r.id}/modifier`, { replace: true });
      }
      if (localKey) { dropDraft(localKey); localKey = null; updateBadges(); }
      if (wasNew) showAttachments();
      dirty = false;
      saveState.textContent = `Enregistré à ${hhmm()}`;
      if (!silent) toast('Brouillon enregistré', 'success');
      return true;
    } catch (e) {
      if (e.status === 0) {
        // pas de réseau : le brouillon est gardé sur l'appareil et envoyé au retour de la connexion
        try {
          const fresh = !localKey;
          localKey = queueDraft({ key: localKey, reportId: report?.id, body });
          if (fresh && !report) setPageUrl(`/rapports/nouveau?local=${encodeURIComponent(localKey)}`, { replace: true });
          updateBadges();
          dirty = false;
          saveState.textContent = `Enregistré sur l'appareil à ${hhmm()} (hors ligne)`;
          if (!silent) toast('Hors ligne : brouillon enregistré sur cet appareil. Il sera envoyé dès le retour du réseau.', 'info', 6000);
          return false;
        } catch (err) { toast(err.message, 'error'); }
      } else toast(e.message, 'error');
      saveState.textContent = 'Non enregistré';
      return false;
    } finally { saving = false; }
  }
  function showAttachments() {
    const z = $('#attach-zone', main);
    if (!report?.id) {
      z.innerHTML = `<h3>${icon('upload')}Photos et pièces jointes</h3><p class="muted small">Enregistrez d'abord le brouillon pour pouvoir ajouter des photos.</p>`;
      return;
    }
    mountAttachments(z, report.id, { editable: true });
  }
  const autosave = debounce(() => { if (dirty && inputs.C3) save({ silent: true }); }, 4000);

  form.addEventListener('input', (e) => {
    if (e.target.matches('[name]')) { readForm(); recalc(); }
    if (e.target.matches('[data-x], [data-anom]')) readExtra();
    dirty = true;
    saveState.textContent = 'Modifications non enregistrées';
    autosave();
  });
  form.addEventListener('change', (e) => {
    if (e.target.matches('[name]')) { readForm(); recalc(); }
    if (e.target.matches('[data-x], [data-anom]')) readExtra();
    if (e.target.id === 'technician') dirty = true;
  });
  form.addEventListener('submit', (e) => e.preventDefault());
  form.addEventListener('click', (e) => {
    const b = e.target.closest('.seg-ctl button');
    if (!b) return;
    const sel = $(`#f-${b.parentElement.dataset.seg}`, form);
    sel.value = sel.value === b.dataset.v ? '' : b.dataset.v; // second toucher : efface la réponse
    sel.dispatchEvent(new Event('input', { bubbles: true }));
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  });
  // champ rempli par la plaque puis corrigé à la main : le repère disparaît
  form.addEventListener('input', (e) => { if (e.isTrusted) e.target.closest('.scanned')?.classList.remove('scanned'); });
  // virgule décimale : on accepte « 1,016 »
  form.addEventListener('blur', (e) => {
    if (e.target.classList?.contains('num') && /^\s*-?\d+,\d+\s*$/.test(e.target.value)) {
      e.target.value = e.target.value.replace(',', '.').trim();
      readForm(); recalc();
    }
  }, true);

  $('#btn-save', main).onclick = () => save();
  $('#btn-validate', main).onclick = async () => {
    if (!(await save({ silent: true }))) {
      if (localKey) toast('La validation nécessite une connexion au serveur. Le brouillon est conservé sur l\'appareil.', 'error', 6000);
      return;
    }
    const mailOk = state.config.capabilities?.mail && state.config.capabilities?.pdf;
    const S = result.S;
    const tech = state.user;
    const ok = await modal({
      title: 'Valider le rapport',
      body: `<p>Le rapport <b class="mono">${esc(typeof S.C2 === 'string' ? S.C2 : '')}</b> sera figé (il ne pourra plus être modifié, seulement remplacé par une nouvelle version).</p>
        <div class="recap ${S.C113 === 'RECONNU CONFORME' ? 'ok' : 'ko'}">${sanctionBadge(S.C113)} <span>Erreur ${esc(show(S.C111, { fmt: 'pct2' }))} · Incertitude ± ${esc(show(S.C112, { fmt: 'pct2' }))}</span></div>
        <p class="small ${extra.clientSign?.img || extra.clientAbsent ? 'txt-ok' : 'muted'}">${icon(extra.clientSign?.img || extra.clientAbsent ? 'check' : 'pen')} Signature du client : ${extra.clientAbsent ? 'client absent pendant l\'intervention (pas de signature)' : extra.clientSign?.img ? `présente${extra.clientSign.name ? ` (${esc(extra.clientSign.name)})` : ''}` : 'non faite (facultative : à faire avant la validation, ou cocher « Client absent »)'}</p>
        ${tourLink ? `<p class="small muted">${icon('route')} L'intervention${tourLink.gi ? ` ${esc(tourLink.gi)}` : ''} sera cochée « faite » dans la tournée « ${esc(tourLink.name || '')} ».</p>` : ''}
        <label class="check"><input type="checkbox" id="sign-it" checked ${tech.hasSignature ? '' : 'disabled'}><span>Apposer la signature du responsable de la vérification ${tech.hasSignature ? '' : '<small class="muted">(aucune signature enregistrée — <a href="/profil">ajouter ma signature</a>)</small>'}</span></label>
        ${mailOk ? '<label class="check"><input type="checkbox" id="mail-it"><span>Envoyer ensuite le rapport (PDF) par mail au client</span></label>' : ''}`,
      actions: [{ label: 'Annuler', value: false }, {
        label: 'Valider définitivement', kind: 'primary',
        onClick: async (w) => {
          try {
            await post(`/reports/${report.id}/validate`, { sign: !!w.querySelector('#sign-it')?.checked });
            return w.querySelector('#mail-it')?.checked ? 'mail' : true;
          } catch (e) {
            if (e.data?.problems) { showProblems(e.data.problems); return null; }
            throw e;
          }
        },
      }],
    });
    if (ok) { dirty = false; toast('Rapport validé', 'success'); navigate(`/rapports/${report.id}${ok === 'mail' ? '?send=1' : ''}`); }
  };

  function showProblems(problems) {
    modal({
      title: 'Rapport incomplet',
      body: `<p>Corrigez les points suivants avant validation :</p><ul class="problems">${problems.map((p) => `<li><a href="#" data-f="${esc(p.field)}">${esc(p.message)}</a></li>`).join('')}</ul>`,
      actions: [{ label: 'Fermer', kind: 'primary' }],
      onOpen: (w) => w.addEventListener('click', (e) => {
        const a = e.target.closest('[data-f]');
        if (!a) return;
        e.preventDefault();
        w.querySelector('[data-close]').click();
        const el = $(`#f-${a.dataset.f}`, form) || $(`[data-out="${a.dataset.f}"]`, form);
        wizReveal(el);
        el?.closest('.field, tr, .reading-block, .card')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el?.focus?.({ preventScroll: true });
      }),
    });
  }

  async function applyPrefill(fromId) {
    const p = await get(`/reports/${fromId}/prefill`);
    // le client reste dans la liste fermée (un ancien rapport peut porter un autre nom)
    if (clientList.length && !clientList.some((c) => c.name === p.inputs.C3)) delete p.inputs.C3;
    for (const [k, v] of Object.entries(p.inputs)) {
      inputs[k] = v;
      const el = $(`[name="${k}"]`, form);
      if (el) {
        if (el.tagName === 'SELECT' && ![...el.options].some((o) => o.value === v)) el.append(new Option(v, v));
        el.value = v;
      }
    }
    dirty = true;
    recalc();
    autosave();
    toast(`Données reprises depuis ${p.from.doc_number || 'le rapport #' + p.from.id}`, 'success');
  }

  $('#btn-prefill', main)?.addEventListener('click', () => {
    modal({
      title: 'Reprendre un appareil existant',
      wide: true,
      body: `<p class="muted">Comme la liste de recherche du classeur : retrouvez un site ou un appareil déjà vérifié pour reprendre ses données administratives et d'identification. Les mesures restent à saisir.</p>
        <div class="search inline">${icon('search')}<input id="pf-q" type="search" placeholder="N° de série, client, site, n° de rapport…"></div>
        <div id="pf-res" class="pf-res"><p class="muted small">Tapez au moins 2 caractères.</p></div>`,
      actions: [{ label: 'Fermer', value: null }],
      onOpen: (w) => {
        const q = w.querySelector('#pf-q');
        const res = w.querySelector('#pf-res');
        setTimeout(() => q.focus(), 30);
        q.addEventListener('input', debounce(async () => {
          if (q.value.trim().length < 2) return;
          const r = await get('/reports?limit=20&q=' + encodeURIComponent(q.value.trim()));
          res.innerHTML = r.rows.length ? `<table class="table compact"><tbody>${r.rows.map((x) => `<tr class="click" data-id="${x.id}" tabindex="0"><td><b class="mono">${esc(x.dcvg_serial || '—')}</b><br><small>${esc(x.dcvg_ident || '')}</small></td><td>${esc(x.demandeur || '')}<br><small>${esc(x.site || '')}</small></td><td>${esc(fmtDate(x.verif_date))}<br><small class="mono">${esc(x.doc_number || '')}</small></td></tr>`).join('')}</tbody></table>` : '<p class="muted small">Aucun résultat.</p>';
        }, 250));
        const pick = async (e) => {
          const tr = e.target.closest('[data-id]');
          if (!tr || (e.type === 'keydown' && e.key !== 'Enter')) return;
          try { await applyPrefill(tr.dataset.id); w.querySelector('[data-close]').click(); } catch (err) { toast(err.message, 'error'); }
        };
        res.addEventListener('click', pick);
        res.addEventListener('keydown', pick);
      },
    });
  });

  // navigation des sections : surbrillance de l'étape visible
  const io = new IntersectionObserver((entries) => {
    for (const en of entries) if (en.isIntersecting) {
      $$('.step', main).forEach((s) => s.classList.toggle('active', s.dataset.sec === en.target.dataset.sec));
    }
  }, { rootMargin: '-30% 0px -60% 0px' });
  $$('.sec', main).forEach((s) => io.observe(s));
  $$('.step', main).forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault();
    $(`#sec-${a.dataset.sec}`, main).scrollIntoView({ behavior: 'smooth', block: 'start' });
  }));

  // ---------- signature du client ----------
  const signZone = $('#client-sign', form);
  function renderClientSign() {
    const cs = extra.clientSign;
    const absent = `<label class="check csign-absent"><input type="checkbox" data-sign-absent ${extra.clientAbsent ? 'checked' : ''}><span>Client absent pendant l'intervention <small class="muted">(pas de signature)</small></span></label>`;
    pad = null;
    if (extra.clientAbsent) {
      signZone.innerHTML = `${absent}<p class="csign-note">${icon('info')} Le rapport indiquera « Client absent lors de l'intervention » à la place de la signature.</p>`;
      return;
    }
    if (cs?.img) {
      signZone.innerHTML = `${absent}<div class="csign-done"><div class="sig-box"><img src="${esc(cs.img)}" alt="Signature du client"></div>
        <div><b>${esc(cs.name || 'Client')}</b><small class="muted">Signé le ${esc(cs.at ? new Date(cs.at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '')}</small>
        <span class="row tight"><button type="button" class="btn small" data-sign-redo>${icon('pen')}Refaire</button><button type="button" class="btn small ghost danger" data-sign-del>${icon('trash')}Supprimer</button></span></div></div>`;
      return;
    }
    signZone.innerHTML = `${absent}<canvas class="csign-pad" width="600" height="220" aria-label="Zone de signature du client"></canvas>
      <div class="csign-row"><label class="field w-md"><span class="lbl">Nom du signataire</span><input data-sign-name maxlength="80" autocomplete="off" placeholder="Nom et prénom"></label>
        <span class="row tight"><button type="button" class="btn small" data-sign-clear>Effacer</button><button type="button" class="btn small primary" data-sign-ok>${icon('check')}Enregistrer la signature</button></span></div>`;
    pad = mountPad($('.csign-pad', signZone));
  }
  let pad = null;
  signZone.addEventListener('change', async (e) => {
    const box = e.target.closest('[data-sign-absent]');
    if (!box) return;
    if (box.checked) {
      if (extra.clientSign?.img && !(await modal({ title: 'Client absent', body: '<p>La signature du client déjà faite sera retirée du rapport.</p>', actions: [{ label: 'Annuler', value: false }, { label: 'Retirer la signature', kind: 'danger', value: true }] }))) { box.checked = false; return; }
      extra.clientAbsent = true;
      delete extra.clientSign;
    } else delete extra.clientAbsent;
    dirty = true;
    renderClientSign();
    save({ silent: true });
  });
  signZone.addEventListener('click', async (e) => {
    if (e.target.closest('[data-sign-clear]')) { pad?.clear(); return; }
    if (e.target.closest('[data-sign-redo]') || e.target.closest('[data-sign-del]')) {
      if (e.target.closest('[data-sign-del]') && !(await modal({ title: 'Supprimer la signature du client', body: '<p>La signature sera retirée du rapport.</p>', actions: [{ label: 'Annuler', value: false }, { label: 'Supprimer', kind: 'danger', value: true }] }))) return;
      delete extra.clientSign; dirty = true; renderClientSign();
      if (e.target.closest('[data-sign-del]')) save({ silent: true });
      return;
    }
    if (e.target.closest('[data-sign-ok]')) {
      if (!pad || pad.isEmpty()) { toast('Faites signer le client dans le cadre.', 'error'); return; }
      const img = pad.toDataURL();
      if (!img) { toast('Signature trop détaillée : effacez et recommencez plus simplement.', 'error'); return; }
      extra.clientSign = { img, name: $('[data-sign-name]', signZone).value.trim().slice(0, 80), at: new Date().toISOString() };
      dirty = true;
      renderClientSign();
      if (await save({ silent: true })) toast('Signature du client enregistrée', 'success');
    }
  });
  renderClientSign();

  // ---------- listes déroulantes : client, appareils, listes du classeur ----------
  for (const el of $$('[data-list]', form)) listPicker(el, listValues(el.dataset.list));
  const cache = {};
  const getList = (name, url) => (cache[name] ||= lookup(name, () => get(url)).catch((e) => { cache[name] = null; throw e; }));
  const sameClient = (a, b) => !!a && !!b && String(a).trim().toUpperCase() === String(b).trim().toUpperCase();
  function setValues(obj) {
    for (const [k, v] of Object.entries(obj)) {
      if (v === undefined || v === null || v === '') continue;
      inputs[k] = v;
      const el = $(`[name="${k}"]`, form);
      if (!el) continue;
      if (el.tagName === 'SELECT' && ![...el.options].some((o) => o.value === String(v))) el.append(new Option(v, v));
      el.value = v;
    }
    dirty = true;
    saveState.textContent = 'Modifications non enregistrées';
    recalc();
    autosave();
  }

  // Client (demandeur) : liste fermée ; adresse et département repris s'ils sont renseignés dans la liste
  $('#f-C3', form)?.addEventListener('change', (e) => {
    const c = clientList.find((x) => x.name === e.target.value);
    if (c) setValues({ C4: c.address, C5: c.departement });
  });

  // DCVG : appareils déjà vérifiés ; le choix reprend leur fiche (comme « Reprendre un appareil existant »)
  async function equipment(kind, q) {
    const all = await getList('eq-' + kind, `/equipment?kind=${kind}`);
    let rows = all.rows;
    if (all.total > all.rows.length && q) { try { rows = (await get(`/equipment?kind=${kind}&q=${encodeURIComponent(q)}`)).rows; } catch { /* hors ligne : liste locale */ } }
    return rows.filter((e) => matches(q, e.serial, e.ident, e.fabricant, e.client, e.site, e.pdc, e.linked));
  }
  const c32 = $('#f-C32', form);
  if (c32) attachPicker(c32, {
    load: async (q) => {
      const rows = await equipment('dcvg', q);
      const client = $('#f-C3', form)?.value;
      return [...rows.filter((e) => sameClient(e.client, client)), ...rows.filter((e) => !sameClient(e.client, client))];
    },
    text: (e) => e.serial,
    render: (e) => `<b class="mono">${esc(e.serial)}</b> <span class="muted">${esc([e.fabricant, e.ident].filter(Boolean).join(' '))}</span>${sameClient(e.client, $('#f-C3', form)?.value) ? ' <span class="tag">ce client</span>' : ''}
      <br><small class="muted">${esc(e.client || '')}${e.site ? ' — ' + esc(e.site) : ''}${e.lastDate ? ' · dernier rapport ' + esc(fmtDate(e.lastDate)) : ''}</small>`,
    onPick: (e) => { if (e.lastReportId) applyPrefill(e.lastReportId).catch((err) => toast(err.message, 'error')); },
    empty: 'Appareil jamais vérifié : continuez la saisie de son identification',
    hint: 'Choisir un appareil reprend son identification, son client et son site depuis son dernier rapport.',
  });

  // Scan d'une plaque signalétique (DCVG, compteur) : rien n'est rempli sans confirmation
  const serialKey = (v) => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  form.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-scan]');
    if (!b) return;
    const kind = b.dataset.scan;
    const r = await scanPlate(kind, {
      lists,
      camera: !b.dataset.gallery,
      // n° déjà vérifié (ou qui y ressemble, la lecture d'un n° étant souvent imparfaite) :
      // on propose ce n° et, pour un DCVG, de reprendre la fiche de son dernier rapport
      known: async (serial) => {
        const rows = await equipment(kind, '');
        const exact = rows.find((x) => serialKey(x.serial) === serialKey(serial));
        const near = exact ? null : nearSerial(serial, rows.map((x) => x.serial));
        const row = exact || (near && rows.find((x) => x.serial === near.serial));
        if (!row) return null;
        return {
          serial: row.serial, exact: !!exact, reportId: kind === 'dcvg' ? row.lastReportId || null : null,
          text: [row.lastDate ? 'dernier rapport du ' + fmtDate(row.lastDate) : 'déjà vérifié', row.client, row.site].filter(Boolean).join(' · '),
        };
      },
    });
    if (!r) return;
    if (r.prefillFrom) { try { await applyPrefill(r.prefillFrom); } catch (err) { toast(err.message, 'error'); } }
    const keys = Object.keys(r.values);
    if (!keys.length) return;
    setValues(r.values);
    for (const k of keys) { const f = $(`[data-field="${k}"]`, form); f?.classList.add('flash', 'scanned'); setTimeout(() => f?.classList.remove('flash'), 1400); }
    const bar = b.closest('.scan-bar');
    if (bar && !bar.nextElementSibling?.classList.contains('scan-note')) bar.insertAdjacentHTML('afterend', '<p class="scan-note"><b>Plaque lue.</b> Les champs soulignés en jaune viennent de la photo : vérifiez-les.</p>');
    toast(`${keys.length} champ${keys.length > 1 ? 's' : ''} rempli${keys.length > 1 ? 's' : ''} depuis la plaque`, 'success');
  });

  // Compteur associé
  const c59 = $('#f-C59', form);
  if (c59) attachPicker(c59, {
    load: async (q) => {
      const rows = await equipment('compteur', q);
      const dcvg = $('#f-C32', form)?.value;
      return [...rows.filter((e) => dcvg && e.linked === dcvg), ...rows.filter((e) => !dcvg || e.linked !== dcvg)];
    },
    text: (e) => e.serial,
    render: (e) => `<b class="mono">${esc(e.serial)}</b> <span class="muted">${esc([e.fabricant, e.ident].filter(Boolean).join(' '))}${e.calibre ? ' · ' + esc(e.calibre) : ''}</span>
      <br><small class="muted">${esc(e.client || '')}${e.site ? ' — ' + esc(e.site) : ''}${e.linked ? ' · DCVG ' + esc(e.linked) : ''}</small>`,
    onPick: (e) => setValues({ C57: e.ident, C58: e.fabricant, C61: e.calibre }),
    empty: 'Compteur jamais rencontré : continuez la saisie',
  });

  // ---------- téléphone : une étape par écran ----------
  const wizRoot = $('.ed-root', main);
  const wizMq = matchMedia(WIZ_MQ);
  const wizParts = [...form.children].filter((el) => el.dataset.sec);
  let wizStep = 0;
  const isWizard = () => wizRoot.classList.contains('wizard');
  function wizGo(i, { scroll = true } = {}) {
    wizStep = Math.max(0, Math.min(WIZ.length - 1, i));
    const w = WIZ[wizStep];
    for (const el of wizParts) el.classList.toggle('wiz-off', !w.secs.includes(el.dataset.sec));
    $('.wiz-title', wizRoot).textContent = w.title;
    $('.wiz-count', wizRoot).textContent = `${wizStep + 1}/${WIZ.length}`;
    // une étape déjà passée avec un contrôle en refus apparaît en rouge
    $$('.wiz-bar button', wizRoot).forEach((b, j) => { b.classList.toggle('on', j <= wizStep); b.classList.toggle('past', j < wizStep); b.toggleAttribute('aria-current', j === wizStep); });
    const next = WIZ[wizStep + 1];
    $('#wiz-next', wizRoot).innerHTML = next ? `<span>Suivant : ${esc(next.title.toLowerCase())}</span>${icon('chevron')}` : `${icon('pen')}<span>Valider le rapport</span>`;
    if (scroll && isWizard()) window.scrollTo({ top: 0 });
  }
  // un champ à corriger (contrôle, validation refusée) : on ouvre son étape
  function wizReveal(el) {
    if (!el || !isWizard()) return;
    const part = wizParts.find((p) => p.contains(el));
    const i = part ? WIZ.findIndex((w) => w.secs.includes(part.dataset.sec)) : -1;
    if (i >= 0 && i !== wizStep) wizGo(i, { scroll: false });
  }
  function wizMode() {
    if (!wizRoot.isConnected) { wizMq.removeEventListener('change', wizMode); return; }
    wizRoot.classList.toggle('wizard', wizMq.matches);
    const bar = document.querySelector('.topbar');
    wizRoot.style.setProperty('--wiz-top', `${Math.max(0, Math.round(bar ? bar.getBoundingClientRect().bottom : 0))}px`);
  }
  $('#wiz-next', wizRoot).onclick = () => {
    if (WIZ[wizStep].final) { $('#btn-validate', main).click(); return; }
    const miss = SECTIONS.filter((s) => WIZ[wizStep].secs.includes(s.id)).reduce((n, s) => n + missingIn(s), 0);
    if (miss) toast(`${miss} champ${miss > 1 ? 's' : ''} obligatoire${miss > 1 ? 's' : ''} encore vide${miss > 1 ? 's' : ''} dans cette étape : vous pourrez y revenir.`, 'info', 3500);
    if (dirty && inputs.C3) save({ silent: true });
    wizGo(wizStep + 1);
  };
  $('.wiz-back', wizRoot).onclick = () => { if (wizStep > 0) wizGo(wizStep - 1); else $('.page-head .back', main).click(); };
  $('.wiz-bar', wizRoot).onclick = (e) => { const b = e.target.closest('[data-wiz]'); if (b) wizGo(+b.dataset.wiz); };
  $('#wiz-known', wizRoot)?.addEventListener('click', () => $('#btn-prefill', main).click());
  // état de l'enregistrement repris au-dessus du bouton
  const wizSave = $('#wiz-save', wizRoot);
  const mirrorSave = () => { wizSave.textContent = saveState.textContent || 'Enregistrement automatique, même sans réseau.'; };
  new MutationObserver(mirrorSave).observe(saveState, { childList: true, characterData: true, subtree: true });
  mirrorSave();
  wizMq.addEventListener('change', wizMode);
  wizGo(0, { scroll: false });
  wizMode();

  recalc();
  showAttachments();
  if (local) saveState.textContent = `Brouillon local du ${new Date(local.savedAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })} (non synchronisé)`;
  if (!id && !query.get('from') && !local && !isWizard()) $('#f-C3', main)?.focus();
}
