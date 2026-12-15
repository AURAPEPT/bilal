// Administration : utilisateurs, paramètres & étalons, listes, modèle Excel, journal
import { get, post, put, api } from '../api.js';
import { $, $$, esc, icon, toast, modal, fmtDate, fmtDateTime, ROLE_LABELS, download } from '../util.js';
import { state, loadConfig, navigate } from '../main.js';

const TABS = [
  ['utilisateurs', 'users', 'Utilisateurs'],
  ['parametres', 'settings', 'Paramètres & étalons'],
  ['listes', 'list', 'Listes déroulantes'],
  ['modele', 'sheet', 'Modèle Excel'],
  ['journal', 'history', "Journal d'activité"],
];

export default async function admin(main, params) {
  const tab = TABS.some(([t]) => t === params[0]) ? params[0] : 'utilisateurs';
  main.innerHTML = `
  <div class="page-head"><div><h1>Administration</h1></div></div>
  <div class="tabs">${TABS.map(([t, ic, l]) => `<a href="/admin/${t}" role="tab" aria-selected="${t === tab}">${icon(ic)}${l}</a>`).join('')}</div>
  <div id="admin-body"></div>`;
  const body = $('#admin-body', main);
  await ({ utilisateurs: users, parametres: settings, listes: lists, modele: template, journal })[tab](body);
}

// ---------------- utilisateurs ----------------
async function users(body) {
  const list = await get('/admin/users');
  const opts = await get('/config');
  body.innerHTML = `
  <div class="card">
    <div class="card-head"><h3>Comptes (${list.length})</h3><button class="btn primary" id="add">${icon('plus')}Nouvel utilisateur</button></div>
    <div class="table-wrap"><table class="table"><thead><tr><th>Nom</th><th>Identifiant</th><th>Nom imprimé</th><th>Rôle</th><th>Signature</th><th>Dernière connexion</th><th>État</th><th></th></tr></thead><tbody>
    ${list.map((u) => `<tr class="${u.active ? '' : 'inactive'}"><td><b>${esc(u.fullName)}</b><br><small class="muted">${esc(u.title || '')}</small></td><td class="mono">${esc(u.username)}</td><td class="mono">${esc(u.code)}</td>
      <td><span class="tag role-${u.role}">${esc(ROLE_LABELS[u.role])}</span></td><td>${u.hasSignature ? icon('check', 'txt-ok') : '<span class="muted">—</span>'}</td>
      <td class="small">${esc(fmtDateTime(u.lastLogin))}</td><td>${u.active ? '<span class="pill pill-valid">Actif</span>' : '<span class="pill pill-cancel">Désactivé</span>'}</td>
      <td class="r"><button class="btn small" data-edit="${u.id}">${icon('edit')}Modifier</button></td></tr>`).join('')}
    </tbody></table></div>
  </div>
  <div class="card">
    <h3>${icon('shield')}Droits d'accès</h3>
    <ul class="rights">
      <li><b>Technicien</b> : crée ses rapports, modifie ses brouillons, valide et signe ses rapports, consulte l'historique${opts.options.techniciansSeeAll ? ' de tous les rapports' : ' de ses propres rapports'}.</li>
      <li><b>Responsable</b> : consulte et modifie tous les brouillons, valide pour un technicien, annule un rapport validé, exporte la base complète.</li>
      <li><b>Administrateur</b> : droits du responsable + comptes, paramètres, étalons, listes et modèle Excel.</li>
    </ul>
    <label class="check"><input type="checkbox" id="see-all" ${opts.options.techniciansSeeAll ? 'checked' : ''}><span>Les techniciens peuvent consulter les rapports de leurs collègues (utile pour retrouver l'historique d'un appareil)</span></label>
  </div>`;
  $('#see-all', body).onchange = async (e) => { await put('/admin/options', { techniciansSeeAll: e.target.checked }); await loadConfig(); toast('Option enregistrée', 'success'); users(body); };
  $('#add', body).onclick = () => userForm(null, () => users(body));
  body.addEventListener('click', (e) => { const b = e.target.closest('[data-edit]'); if (b) userForm(list.find((u) => u.id === +b.dataset.edit), () => users(body)); });
}

function userForm(u, done) {
  const isNew = !u;
  const genPw = () => { const a = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ'; const d = '23456789'; const r = (s) => s[crypto.getRandomValues(new Uint32Array(1))[0] % s.length]; let p = ''; for (let i = 0; i < 9; i++) p += r(a); return p + r(d) + r(d) + r(d); };
  modal({
    title: isNew ? 'Nouvel utilisateur' : `Modifier ${u.fullName}`,
    body: `<form class="field-grid" id="uf">
      <label class="field w-md"><span class="lbl">Nom complet<i class="req">*</i></span><input name="fullName" value="${esc(u?.fullName || '')}" required></label>
      <label class="field w-sm"><span class="lbl">Nom imprimé<i class="req">*</i></span><input name="code" value="${esc(u?.code || '')}" placeholder="ex. SM.DUPONT" required></label>
      <label class="field w-sm"><span class="lbl">Identifiant<i class="req">*</i></span><input name="username" value="${esc(u?.username || '')}" ${isNew ? '' : 'disabled'} autocomplete="off"></label>
      <label class="field w-sm"><span class="lbl">Rôle</span><select name="role">${Object.entries(ROLE_LABELS).map(([k, v]) => `<option value="${k}" ${(u?.role || 'technicien') === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <label class="field w-md"><span class="lbl">Fonction</span><input name="title" value="${esc(u?.title || '')}"></label>
      <label class="field w-sm"><span class="lbl">Téléphone</span><input name="phone" value="${esc(u?.phone || '')}"></label>
      <label class="field w-md"><span class="lbl">E-mail</span><input name="email" type="email" value="${esc(u?.email || '')}"></label>
      <label class="field w-md"><span class="lbl">${isNew ? 'Mot de passe provisoire<i class="req">*</i>' : 'Réinitialiser le mot de passe'}</span><input name="password" value="${isNew ? genPw() : ''}" autocomplete="off" class="mono" placeholder="${isNew ? '' : 'laisser vide pour ne pas changer'}"><small class="help">L'utilisateur devra le changer à sa première connexion.</small></label>
      ${isNew ? '' : `<label class="check full"><input type="checkbox" name="active" ${u.active ? 'checked' : ''}><span>Compte actif</span></label>`}
    </form>`,
    wide: true,
    actions: [{ label: 'Annuler', value: false }, {
      label: isNew ? 'Créer le compte' : 'Enregistrer', kind: 'primary',
      onClick: async (w) => {
        const f = w.querySelector('#uf');
        const d = Object.fromEntries(new FormData(f));
        if (!isNew) { d.active = f.querySelector('[name=active]').checked; if (!d.password) delete d.password; delete d.username; }
        if (isNew) await post('/admin/users', d); else await put(`/admin/users/${u.id}`, d);
        toast(isNew ? `Compte créé. Communiquez le mot de passe provisoire : ${d.password}` : 'Utilisateur mis à jour', 'success', isNew ? 12000 : 3800);
        return true;
      },
    }],
  }).then((ok) => ok && done());
}

// ---------------- paramètres & étalons ----------------
async function settings(body) {
  const cfg = await get('/config');
  const R = cfg.refs;
  if (!R) { body.innerHTML = `<div class="empty">${icon('sheet')}<p>Importez d'abord le classeur modèle.</p><a class="btn primary" href="/admin/modele">Modèle Excel</a></div>`; return; }
  const f = (path, label, v, type = 'text', cls = 'w-md') => `<label class="field ${cls}"><span class="lbl">${esc(label)}</span><input data-p="${path}" type="${type}" value="${esc(v ?? '')}" ${type === 'number' ? 'step="any"' : ''}></label>`;
  const etalon = (k, title) => `<section class="card">
    <h3>${icon('target')}${title}</h3>
    <div class="field-grid">${f(`${k}.ref`, 'Référence / n° de série', R[k].ref, 'text', 'w-lg')}${f(`${k}.date`, "Date d'étalonnage", R[k].date, 'date', 'w-sm')}
      ${f(`${k}.resolution`, 'Résolution', R[k].resolution, 'number', 'w-sm')}${f(`${k}.derive`, 'Dérive', R[k].derive, 'number', 'w-sm')}</div>
    <details><summary>Table d'étalonnage (30 points : valeur lue · correction · incertitude)</summary>
      <div class="table-wrap"><table class="table compact etal" data-k="${k}"><thead><tr><th>#</th><th>Valeur</th><th>Correction</th><th>Incertitude</th></tr></thead><tbody>
      ${R[k].table.map((row, i) => `<tr><td class="muted">${i + 1}</td>${[0, 1, 2].map((j) => `<td><input class="num" data-t="${i}.${j}" value="${row[j] ?? ''}" inputmode="decimal"></td>`).join('')}</tr>`).join('')}
      </tbody></table></div></details>
  </section>`;
  body.innerHTML = `
  <div class="banner info">${icon('info')}<span>Ces paramètres correspondent à la feuille « Références » du classeur. Chaque rapport fige les paramètres en vigueur à sa création : une modification ne change pas les rapports existants.</span></div>
  <section class="card"><h3>${icon('settings')}Général</h3><div class="field-grid">
    ${f('dateFinValidite', 'Date de fin de validité des moyens', R.dateFinValidite, 'date', 'w-sm')}
    ${f('fichierParametres', 'Fichier de paramètres', R.fichierParametres)}
    ${f('referenceTableur', 'Référence du tableur', R.referenceTableur)}
    ${f('procedure', 'Procédure interne', R.procedure)}
    ${f('rapportRef', 'Référence rapport', R.rapportRef)}
    ${f('constatRef', 'Référence constat', R.constatRef)}
    ${f('organisme.nom', 'Organisme', R.organisme?.nom)}
    ${f('organisme.agrement', 'Agrément', R.organisme?.agrement)}
    ${f('organisme.adresse', 'Adresse organisme', R.organisme?.adresse, 'text', 'w-lg')}
    ${f('adresseEntete', "Adresse d'en-tête des documents", R.adresseEntete, 'text', 'full')}
    ${f('categorie', "Catégorie d'instrument", R.categorie, 'text', 'w-lg')}
    ${f('tolerance', 'Tolérance (EMT) vérification périodique', R.tolerance, 'number', 'w-sm')}
    ${f('periodeNonTiers', 'Période sans organisme tiers (ans)', R.periodeNonTiers, 'number', 'w-sm')}
    ${f('periodeCompteur', 'Période compteur (mois)', R.periodeCompteur, 'number', 'w-sm')}
    ${f('responsableMaj', 'Responsable mise à jour', R.responsableMaj)}
  </div></section>
  ${etalon('mano', 'Manomètre (pression relative)')}
  ${etalon('baro', 'Baromètre (pression atmosphérique)')}
  ${etalon('temp', 'Thermomètre')}
  <div class="sticky-foot"><button class="btn primary" id="save">${icon('save')}Enregistrer les paramètres</button></div>`;
  $('#save', body).onclick = async () => {
    const refs = structuredClone(R);
    for (const el of $$('[data-p]', body)) {
      const parts = el.dataset.p.split('.');
      let o = refs;
      while (parts.length > 1) o = o[parts.shift()] ||= {};
      o[parts[0]] = el.type === 'number' ? (el.value === '' ? null : Number(el.value)) : el.value;
    }
    for (const t of $$('table.etal', body)) {
      const k = t.dataset.k;
      for (const el of $$('[data-t]', t)) {
        const [i, j] = el.dataset.t.split('.').map(Number);
        const v = el.value.trim().replace(',', '.');
        refs[k].table[i][j] = v === '' ? null : Number(v);
      }
    }
    try { await put('/admin/refs', refs); await loadConfig(); toast('Paramètres enregistrés', 'success'); } catch (e) { toast(e.message, 'error'); }
  };
}

// ---------------- listes ----------------
const LIST_LABELS = {
  conversions: 'Types de conversion', fabDcvg: 'Fabricants DCVG', identDcvg: 'Identifications DCVG', approbations: "Décisions d'approbation (CET)",
  gaz: 'Natures de gaz', plagesT: 'Plages de température', plagesP: 'Plages de pression', fabCompteur: 'Fabricants compteurs',
  identCompteur: 'Identifications compteurs', calibres: 'Calibres', choix1: 'Choix (alarmes, etc.)', ouiNon: 'Oui / Non', conformite: 'Conformité',
  identEnreg: 'Identifications enregistreurs', fabEnreg: 'Fabricants enregistreurs', motifs: 'Motifs de refus', versions: 'Versions de document',
  checksums: 'Checksums', ajournement: "Causes d'ajournement", detenteurs: 'Détenteurs', agencesGRT: 'Agences GRT',
};
async function lists(body) {
  const cfg = await get('/config');
  const L = cfg.lists;
  if (!L) { body.innerHTML = `<div class="empty">${icon('sheet')}<p>Importez d'abord le classeur modèle.</p><a class="btn primary" href="/admin/modele">Modèle Excel</a></div>`; return; }
  const keys = Object.keys(LIST_LABELS).filter((k) => Array.isArray(L[k]));
  body.innerHTML = `<div class="banner info">${icon('info')}<span>Une valeur par ligne. Les listes groupées (approbations, checksums) sont modifiables dans le classeur modèle puis réimportées ; ici, la liste à plat est éditée.</span></div>
  <div class="list-grid">${keys.map((k) => `<section class="card"><div class="card-head"><h3>${esc(LIST_LABELS[k])}</h3><small class="muted">${L[k].length}</small></div>
    <textarea rows="8" data-l="${k}" class="mono small">${esc(L[k].join('\n'))}</textarea>
    <div class="row"><button class="btn small" data-save="${k}">${icon('save')}Enregistrer</button></div></section>`).join('')}</div>`;
  body.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-save]');
    if (!b) return;
    const k = b.dataset.save;
    const items = $(`[data-l="${k}"]`, body).value.split('\n').map((s) => s.trim()).filter(Boolean);
    try { await put(`/admin/lists/${k}`, { items }); await loadConfig(); toast('Liste enregistrée', 'success'); } catch (err) { toast(err.message, 'error'); }
  });
}

// ---------------- modèle Excel ----------------
async function template(body) {
  const cfg = await get('/config');
  const m = cfg.template;
  body.innerHTML = `
  <section class="card">
    <h3>${icon('sheet')}Classeur modèle « Logiciel VP VPe DCVG »</h3>
    <p>Le classeur d'origine (.xlsm) sert de modèle : ses listes, ses références d'étalons et ses logos sont importés, et chaque export Excel d'un rapport est généré <b>dans ce même classeur</b> (mêmes feuilles, formules, mises en page et macros).</p>
    ${m ? `<div class="kv"><span>Modèle actuel</span><b>${esc(m.name)} — ${(m.size / 1024).toFixed(0)} Ko</b></div><div class="kv"><span>Importé le</span><b>${esc(fmtDateTime(m.uploadedAt))} par ${esc(m.by)}</b></div>` : `<div class="banner warn">${icon('alert')}<span>Aucun modèle importé : l'application n'est pas utilisable tant que le classeur n'est pas chargé.</span></div>`}
    <div class="drop" id="drop" tabindex="0">
      ${icon('upload')}<p><b>Déposez le fichier .xlsm ici</b> ou cliquez pour le choisir</p>
      <input type="file" id="file" accept=".xlsm,.xlsx" hidden>
    </div>
    ${m ? `<fieldset class="radio-row"><legend>À l'import d'un nouveau modèle :</legend>
      <label class="check"><input type="radio" name="mode" value="all" checked><span>remplacer les listes et paramètres par ceux du classeur</span></label>
      <label class="check"><input type="radio" name="mode" value="keep"><span>garder les listes et paramètres actuels (remplacer seulement le gabarit d'export)</span></label></fieldset>` : ''}
    <div id="import-res"></div>
    ${m ? `<div class="row"><button class="btn" id="dl">${icon('download')}Télécharger le modèle actuel</button></div>` : ''}
  </section>
  <section class="card">
    <h3>${icon('shield')}Confidentialité</h3>
    <p class="small muted">Le classeur et les données (base SQLite) sont stockés uniquement sur le serveur, dans le dossier <code>data/</code>, jamais dans le dépôt de code. Les signatures présentes dans le classeur ne sont pas importées : chaque utilisateur dépose la sienne depuis son profil.</p>
  </section>`;
  const drop = $('#drop', body), file = $('#file', body);
  drop.onclick = () => file.click();
  drop.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') file.click(); };
  drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files[0]) upload(e.dataTransfer.files[0]); };
  file.onchange = () => file.files[0] && upload(file.files[0]);
  $('#dl', body)?.addEventListener('click', async () => { const r = await api('/admin/template', { raw: true }); download(await r.blob(), m.name || 'modele.xlsm'); });
  async function upload(f) {
    if (!/\.xls[mx]$/i.test(f.name)) return toast('Fichier .xlsm attendu', 'error');
    const mode = $('[name=mode]:checked', body)?.value || 'all';
    $('#import-res', body).innerHTML = '<div class="loader small"><span></span></div>';
    try {
      const r = await api(`/admin/template?mode=${mode}`, { method: 'POST', body: f, headers: { 'X-File-Name': encodeURIComponent(f.name) } });
      await loadConfig();
      $('#import-res', body).innerHTML = `<div class="banner ok">${icon('check')}<span>Modèle importé : ${Object.entries(r.counts).filter(([, n]) => n).map(([k, n]) => `${esc(LIST_LABELS[k] || k)} (${n})`).join(', ')}.</span></div>`;
      toast('Modèle importé', 'success');
      setTimeout(() => navigate('/admin/modele', { replace: true }), 1500);
    } catch (e) { $('#import-res', body).innerHTML = `<div class="banner error">${icon('alert')}<span>${esc(e.message)}</span></div>`; }
  }
}

// ---------------- journal ----------------
const ACTIONS = {
  'login': 'Connexion', 'login.fail': 'Échec de connexion', 'logout': 'Déconnexion', 'setup': 'Installation', 'password.change': 'Changement de mot de passe',
  'signature.update': 'Signature modifiée', 'report.create': 'Rapport créé', 'report.update': 'Rapport modifié', 'report.delete': 'Brouillon supprimé',
  'report.validate': 'Rapport validé', 'report.newVersion': 'Nouvelle version', 'report.cancel': 'Rapport annulé', 'report.excel': 'Export Excel',
  'export.base': 'Export de la base', 'user.create': 'Utilisateur créé', 'user.update': 'Utilisateur modifié', 'refs.update': 'Paramètres modifiés',
  'lists.update': 'Liste modifiée', 'template.import': 'Modèle importé',
};
async function journal(body) {
  const rows = await get('/admin/audit');
  body.innerHTML = `<div class="card no-pad"><div class="table-wrap"><table class="table compact"><thead><tr><th>Date</th><th>Utilisateur</th><th>Action</th><th>Rapport</th><th>Détails</th></tr></thead><tbody>
    ${rows.map((a) => `<tr><td class="nowrap small">${esc(fmtDateTime(a.at))}</td><td>${esc(a.full_name || '—')}</td><td>${esc(ACTIONS[a.action] || a.action)}</td>
      <td>${a.report_id ? `<a href="/rapports/${a.report_id}">#${a.report_id}</a>` : ''}</td><td class="small muted mono">${esc(a.details || '')}</td></tr>`).join('')}
  </tbody></table></div></div>`;
}
export { fmtDate };
