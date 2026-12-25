// Administration : utilisateurs, paramètres & étalons, listes, modèle Excel, journal
import { get, post, put, del, api, readFile } from '../api.js';
import { STATIC, fileHref } from '../env.js';
import { $, $$, esc, icon, toast, modal, confirmBox, fmtDate, fmtDateTime, ROLE_LABELS, download } from '../util.js';
import { state, loadConfig, navigate } from '../main.js';

const TABS = [
  ['utilisateurs', 'users', 'Utilisateurs'],
  ['parametres', 'settings', 'Paramètres'],
  ['etalons', 'award', 'Étalons'],
  ['listes', 'list', 'Listes'],
  ['modele', 'sheet', 'Modèle Excel'],
  ['securite', 'shield', 'Sécurité'],
  ['messagerie', 'bell', 'Mails & rappels'],
  ['sauvegardes', 'hdd', 'Sauvegardes'],
  ['journal', 'history', "Journal d'activité"],
].filter(([t]) => !STATIC || t !== 'sauvegardes');

export default async function admin(main, params) {
  const tab = TABS.some(([t]) => t === params[0]) ? params[0] : 'utilisateurs';
  main.innerHTML = `
  <div class="page-head"><div><h1>Administration</h1></div></div>
  <div class="tabs wrap">${TABS.map(([t, ic, l]) => `<a href="/admin/${t}" role="tab" aria-selected="${t === tab}">${icon(ic)}${l}</a>`).join('')}</div>
  <div id="admin-body"></div>`;
  const body = $('#admin-body', main);
  await ({ utilisateurs: users, parametres: settings, etalons: certificates, listes: lists, modele: template, securite: security, messagerie: mail, sauvegardes: backups, journal })[tab](body);
}

// ---------------- utilisateurs ----------------
async function users(body) {
  const list = await get('/admin/users');
  const opts = await get('/config');
  body.innerHTML = `
  <div class="card">
    <div class="card-head"><h3>Comptes (${list.length})</h3><button class="btn primary" id="add">${icon('plus')}Nouvel utilisateur</button></div>
    <p class="muted small">Chaque compte est créé avec l'<b>adresse mail</b> de la personne. Elle crée ensuite son mot de passe elle-même : page de connexion › <b>« Première connexion ou mot de passe oublié ? »</b>, puis le code à 6 chiffres reçu par mail.${opts.capabilities?.mail ? '' : STATIC ? ' Dans cette version test, le code s\'affiche à l\'écran.' : ' <b class="txt-ko">L\'envoi de mails n\'est pas encore configuré sur le serveur : les codes ne peuvent pas partir.</b>'}</p>
    <div class="table-wrap"><table class="table"><thead><tr><th>Nom</th><th>Adresse mail</th><th>Nom imprimé</th><th>Rôle</th><th>Signature</th><th>2FA</th><th>Dernière connexion</th><th>État</th><th></th></tr></thead><tbody>
    ${list.map((u) => `<tr class="${u.active ? '' : 'inactive'}"><td><b>${esc(u.fullName)}</b><br><small class="muted">${esc(u.title || '')}</small></td><td class="small">${esc(u.email || u.username)}</td><td class="mono">${esc(u.code)}</td>
      <td><span class="tag role-${u.role}">${esc(ROLE_LABELS[u.role])}</span></td><td>${u.hasSignature ? icon('check', 'txt-ok') : '<span class="muted">—</span>'}</td>
      <td>${u.totpEnabled ? '<span class="pill pill-valid">Active</span>' : '<span class="muted">—</span>'}</td>
      <td class="small">${esc(fmtDateTime(u.lastLogin))}</td><td>${!u.active ? '<span class="pill pill-cancel">Désactivé</span>' : u.hasPassword ? '<span class="pill pill-valid">Actif</span>' : '<span class="pill pill-draft" title="La personne n\'a pas encore créé son mot de passe">En attente</span>'}</td>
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
  modal({
    title: isNew ? 'Nouvel utilisateur' : `Modifier ${u.fullName}`,
    body: `<form class="field-grid" id="uf">
      <label class="field w-md"><span class="lbl">Nom complet<i class="req">*</i></span><input name="fullName" value="${esc(u?.fullName || '')}" required></label>
      <label class="field w-sm"><span class="lbl">Nom imprimé<i class="req">*</i></span><input name="code" value="${esc(u?.code || '')}" placeholder="ex. SM.DUPONT" required></label>
      <label class="field w-md"><span class="lbl">Adresse mail<i class="req">*</i></span><input name="email" type="email" value="${esc(u?.email || '')}" required autocomplete="off" autocapitalize="off" spellcheck="false"><small class="help">Sert à se connecter et à recevoir le code pour créer le mot de passe.</small></label>
      <label class="field w-sm"><span class="lbl">Rôle</span><select name="role">${Object.entries(ROLE_LABELS).map(([k, v]) => `<option value="${k}" ${(u?.role || 'technicien') === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <label class="field w-md"><span class="lbl">Fonction</span><input name="title" value="${esc(u?.title || '')}"></label>
      <label class="field w-sm"><span class="lbl">Téléphone</span><input name="phone" value="${esc(u?.phone || '')}"></label>
      ${isNew ? '' : `<details class="full"><summary class="small">Dépannage : définir un mot de passe provisoire</summary>
        <label class="field w-md"><span class="lbl">Mot de passe provisoire</span><input name="password" autocomplete="off" class="mono" placeholder="laisser vide pour ne pas changer"><small class="help">Seulement si l'envoi de mails ne fonctionne pas : la personne devra le changer à sa connexion. Sinon, elle utilise « Mot de passe oublié ? ».</small></label></details>`}
      ${isNew ? '' : `<label class="check full"><input type="checkbox" name="active" ${u.active ? 'checked' : ''}><span>Compte actif</span></label>`}
      ${!isNew && u.totpEnabled ? `<div class="full banner info">${icon('shield')}<span>Double authentification active. Si l'utilisateur a perdu son téléphone et ses codes de secours : <button type="button" class="btn small" id="reset2fa">Réinitialiser la 2FA</button></span></div>` : ''}
    </form>`,
    onOpen: (w) => w.querySelector('#reset2fa')?.addEventListener('click', async () => {
      if (!(await confirmBox('Réinitialiser la double authentification', `${u.fullName} devra la configurer à nouveau. Ses sessions ouvertes sont fermées.`, 'Réinitialiser', 'danger'))) return;
      try { await post(`/admin/users/${u.id}/reset-2fa`); toast('Double authentification réinitialisée', 'success'); w.querySelector('#reset2fa').closest('.banner').remove(); } catch (e) { toast(e.message, 'error'); }
    }),
    wide: true,
    actions: [{ label: 'Annuler', value: false }, {
      label: isNew ? 'Créer le compte' : 'Enregistrer', kind: 'primary',
      onClick: async (w) => {
        const f = w.querySelector('#uf');
        const d = Object.fromEntries(new FormData(f));
        if (!isNew) { d.active = f.querySelector('[name=active]').checked; if (!d.password) delete d.password; }
        if (isNew) await post('/admin/users', d); else await put(`/admin/users/${u.id}`, d);
        toast(isNew ? `Compte créé pour ${d.email}. Prévenez la personne : sur la page de connexion, « Première connexion ou mot de passe oublié ? » pour recevoir son code.` : 'Utilisateur mis à jour', 'success', isNew ? 12000 : 3800);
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
      <input type="file" id="file" hidden>
    </div>
    ${m ? `<fieldset class="radio-row"><legend>À l'import d'un nouveau modèle :</legend>
      <label class="check"><input type="radio" name="mode" value="all" checked><span>remplacer les listes et paramètres par ceux du classeur</span></label>
      <label class="check"><input type="radio" name="mode" value="keep"><span>garder les listes et paramètres actuels (remplacer seulement le gabarit d'export)</span></label></fieldset>` : ''}
    <div id="import-res"></div>
    ${m || cfg.hasReference ? `<div class="row">${m ? `<button class="btn" id="dl">${icon('download')}Télécharger le modèle actuel</button>` : ''}${cfg.hasReference ? `<button class="btn" id="ref">${icon('history')}Revenir au modèle de référence</button>` : ''}</div>` : ''}
  </section>
  <section class="card">
    <h3>${icon('shield')}Confidentialité</h3>
    <p class="small muted">Le classeur et les données (base SQLite) sont stockés uniquement sur le serveur, dans le dossier <code>data/</code>, jamais dans le dépôt de code. Les signatures présentes dans le classeur ne sont pas importées : chaque utilisateur dépose la sienne depuis son profil.</p>
  </section>`;
  const drop = $('#drop', body), file = $('#file', body);
  // Sur téléphone, le filtre par extension (.xlsm) peut griser le classeur dans le sélecteur
  // de fichiers : on n'y filtre pas, le contenu est vérifié après le choix.
  if (!matchMedia('(pointer: coarse)').matches) file.accept = '.xlsm,.xlsx';
  drop.onclick = () => file.click();
  drop.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') file.click(); };
  drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files[0]) upload(e.dataTransfer.files[0]); };
  file.onchange = () => { const f = file.files[0]; file.value = ''; if (f) upload(f); };
  $('#dl', body)?.addEventListener('click', async () => { const r = await api('/admin/template', { raw: true }); download(await r.blob(), m.name || 'modele.xlsm'); });
  // modèle de référence installé sur le serveur (remplacé par un import, rétabli ici)
  $('#ref', body)?.addEventListener('click', async () => {
    if (!(await confirmBox('Revenir au modèle de référence', "Le classeur de référence installé sur le serveur redevient le modèle (listes, paramètres et gabarit d'export).", 'Rétablir'))) return;
    const mode = $('[name=mode]:checked', body)?.value || 'all';
    const res = $('#import-res', body);
    res.innerHTML = '<div class="loader small"><span></span></div>';
    try {
      await post(`/admin/template/reference?mode=${mode}`);
      await loadConfig();
      toast('Modèle de référence rétabli', 'success');
      navigate('/admin/modele', { replace: true });
    } catch (e) { res.innerHTML = `<div class="banner error">${icon('alert')}<span>${esc(e.message)}</span></div>`; }
  });
  async function upload(f) {
    const res = $('#import-res', body);
    const fail = (msg) => { res.innerHTML = `<div class="banner error">${icon('alert')}<span>${esc(msg)}<br><small>Fichier reçu : « ${esc(f.name || 'sans nom')} », ${esc(fmtKo(f.size))}${f.type ? `, ${esc(f.type)}` : ''}.</small></span></div>`; res.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };
    const mode = $('[name=mode]:checked', body)?.value || 'all';
    res.innerHTML = '<div class="loader small"><span></span></div>';
    // lu tout de suite (sur téléphone, le fichier peut ne plus être lisible plus tard)
    let buf;
    try { buf = await readFile(f); } catch (e) { return fail(e.message); }
    // un classeur .xlsm/.xlsx est une archive ZIP : elle commence par « PK »
    const b = new Uint8Array(buf, 0, Math.min(4, buf.byteLength));
    if (b[0] !== 0x50 || b[1] !== 0x4b || b[2] !== 0x03 || b[3] !== 0x04) return fail("Ce fichier n'est pas un classeur Excel (.xlsm). Choisissez le fichier « Logiciel VP VPe DCVG ».");
    // certains téléphones donnent un nom sans extension
    const name = /\.xls[mx]$/i.test(f.name) ? f.name : `${(f.name || 'modele').replace(/[^\w .()-]+/g, '_')}.xlsm`;
    try {
      const r = await api(`/admin/template?mode=${mode}`, { method: 'POST', body: buf, headers: { 'X-File-Name': encodeURIComponent(name) } });
      await loadConfig();
      $('#import-res', body).innerHTML = `<div class="banner ok">${icon('check')}<span>Modèle importé : ${Object.entries(r.counts).filter(([k, n]) => n && LIST_LABELS[k]).map(([k, n]) => `${esc(LIST_LABELS[k])} (${n})`).join(', ')}.</span></div>`;
      toast('Modèle importé', 'success');
      setTimeout(() => navigate('/admin/modele', { replace: true }), 1500);
    } catch (e) { fail(e.message); }
  }
}
const fmtKo = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1).replace('.', ',')} Mo` : `${Math.max(0, Math.round(n / 1024))} Ko`);

// ---------------- journal ----------------
const ACTIONS = {
  'login': 'Connexion', 'login.fail': 'Échec de connexion', 'logout': 'Déconnexion', 'setup': 'Installation', 'password.change': 'Changement de mot de passe',
  'signature.update': 'Signature modifiée', 'report.create': 'Rapport créé', 'report.update': 'Rapport modifié', 'report.delete': 'Brouillon supprimé',
  'report.validate': 'Rapport validé', 'report.newVersion': 'Nouvelle version', 'report.cancel': 'Rapport annulé', 'report.excel': 'Export Excel',
  'export.base': 'Export de la base', 'user.create': 'Utilisateur créé', 'user.update': 'Utilisateur modifié', 'refs.update': 'Paramètres modifiés',
  'lists.update': 'Liste modifiée', 'template.import': 'Modèle importé', 'template.reference': 'Modèle de référence appliqué', 'password.forgot': 'Code de mot de passe demandé', 'password.reset': 'Mot de passe créé avec un code mail', 'password.reset.fail': 'Code de mot de passe erroné', '2fa.enable': '2FA activée', '2fa.disable': '2FA désactivée',
  '2fa.reset': '2FA réinitialisée', '2fa.recovery': 'Code de secours utilisé', 'attachment.add': 'Pièce jointe ajoutée',
  'attachment.delete': 'Pièce jointe supprimée', 'report.pdf': 'PDF généré', 'report.email': 'Rapport envoyé par mail', 'certificate.add': 'Certificat ajouté',
  'certificate.delete': 'Certificat supprimé', 'reminders.run': 'Rappels envoyés', 'reminders.sent': 'Rappels automatiques', 'backup.run': 'Sauvegarde manuelle',
  'backup.download': 'Sauvegarde téléchargée', 'clients.import': 'Annuaire clients importé', 'backup.fail': 'ÉCHEC de sauvegarde', 'options.update': 'Options modifiées',
};
async function journal(body) {
  const rows = await get('/admin/audit');
  body.innerHTML = `<div class="card no-pad"><div class="table-wrap"><table class="table compact"><thead><tr><th>Date</th><th>Utilisateur</th><th>Action</th><th>Rapport</th><th>Détails</th></tr></thead><tbody>
    ${rows.map((a) => `<tr><td class="nowrap small">${esc(fmtDateTime(a.at))}</td><td>${esc(a.full_name || '—')}</td><td>${esc(ACTIONS[a.action] || a.action)}</td>
      <td>${a.report_id ? `<a href="/rapports/${a.report_id}">#${a.report_id}</a>` : ''}</td><td class="small muted mono">${esc(a.details || '')}</td></tr>`).join('')}
  </tbody></table></div></div>`;
}
export { fmtDate };

// ---------------- étalons & certificats ----------------
const KINDS = { mano: 'Manomètre', baro: 'Baromètre', temp: 'Thermomètre', autre: 'Autre' };
async function certificates(body) {
  const list = await get('/certificates');
  const t = new Date().toISOString().slice(0, 10);
  const in45 = new Date(Date.now() + 45 * 86400000).toISOString().slice(0, 10);
  const st = (c) => (!c.current ? '<span class="pill pill-cancel">Remplacé</span>' : c.valid_until < t ? '<span class="pill pill-ko">Expiré</span>'
    : c.valid_until <= in45 ? '<span class="pill pill-warn">Expire bientôt</span>' : '<span class="pill pill-valid">Valide</span>');
  const refs = state.config.refs || {};
  body.innerHTML = `
  <div class="card">
    <div class="card-head"><h3>${icon('award')}Certificats d'étalonnage (${list.length})</h3><button class="btn primary" id="add-cert">${icon('plus')}Nouveau certificat</button></div>
    <p class="muted small">Historique des certificats des étalons. Une alerte apparaît sur le tableau de bord et dans les rappels par mail 45 jours avant l'échéance.
    Étalons utilisés actuellement dans les rapports : manomètre <b class="mono">${esc(refs.mano?.ref || '—')}</b>, baromètre <b class="mono">${esc(refs.baro?.ref || '—')}</b>, thermomètre <b class="mono">${esc(refs.temp?.ref || '—')}</b>.</p>
    ${list.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>Type</th><th>Étalon</th><th>N° certificat</th><th>Laboratoire</th><th>Étalonné le</th><th>Échéance</th><th>État</th><th>Fichier</th><th></th></tr></thead><tbody>
    ${list.map((c) => `<tr class="${c.current ? '' : 'inactive'}"><td>${esc(KINDS[c.kind])}</td><td class="mono">${esc(c.instrument)}</td><td class="mono">${esc(c.number || '')}</td><td>${esc(c.lab || '')}</td>
      <td>${esc(fmtDate(c.calibrated_on))}</td><td><b>${esc(fmtDate(c.valid_until))}</b></td><td>${st(c)}</td>
      <td>${c.file_name ? `<a ${fileHref(`/api/certificates/${c.id}/file`)}>${icon('download')}${esc(c.file_name)}</a>` : `<label class="btn small">${icon('upload')}Joindre<input type="file" accept="application/pdf,image/*" hidden data-file="${c.id}"></label>`}</td>
      <td class="r"><button class="icon-btn danger" data-del="${c.id}" aria-label="Supprimer">${icon('trash')}</button></td></tr>`).join('')}
    </tbody></table></div>` : `<p class="muted">Aucun certificat enregistré.</p>`}
  </div>`;
  $('#add-cert', body).onclick = () => modal({
    title: 'Nouveau certificat d\'étalonnage', wide: true,
    body: `<form class="field-grid" id="cf">
      <label class="field w-sm"><span class="lbl">Type<i class="req">*</i></span><select name="kind">${Object.entries(KINDS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
      <label class="field w-md"><span class="lbl">Étalon (référence / n° de série)<i class="req">*</i></span><input name="instrument" required></label>
      <label class="field w-sm"><span class="lbl">N° de certificat</span><input name="number"></label>
      <label class="field w-md"><span class="lbl">Laboratoire</span><input name="lab"></label>
      <label class="field w-sm"><span class="lbl">Date d'étalonnage<i class="req">*</i></span><input name="calibrated_on" type="date" required></label>
      <label class="field w-sm"><span class="lbl">Échéance<i class="req">*</i></span><input name="valid_until" type="date" required></label>
      <label class="field full"><span class="lbl">Notes</span><textarea name="notes" rows="2"></textarea></label>
      <label class="field full"><span class="lbl">Certificat (PDF ou image, 10 Mo max.)</span><input type="file" name="file" accept="application/pdf,image/*"></label>
      <label class="check full"><input type="checkbox" name="updateRefs"><span>Utiliser cet étalon dans les nouveaux rapports (met à jour la référence et la date d'étalonnage dans les Paramètres ; la table de correction reste à saisir dans Paramètres)</span></label>
    </form>`,
    actions: [{ label: 'Annuler', value: false }, {
      label: 'Enregistrer', kind: 'primary',
      onClick: async (w) => {
        const f = w.querySelector('#cf');
        const d = Object.fromEntries(new FormData(f));
        const file = f.file.files[0];
        delete d.file;
        d.updateRefs = f.updateRefs.checked;
        const r = await post('/admin/certificates', d);
        if (file) await api(`/admin/certificates/${r.id}/file`, { method: 'PUT', body: file, headers: { 'X-File-Name': encodeURIComponent(file.name) } });
        if (d.updateRefs) await loadConfig();
        toast('Certificat enregistré', 'success');
        return true;
      },
    }],
  }).then((ok) => ok && certificates(body));
  body.addEventListener('change', async (e) => {
    const inp = e.target.closest('[data-file]');
    if (!inp?.files[0]) return;
    try { await api(`/admin/certificates/${inp.dataset.file}/file`, { method: 'PUT', body: inp.files[0], headers: { 'X-File-Name': encodeURIComponent(inp.files[0].name) } }); certificates(body); }
    catch (err) { toast(err.message, 'error'); }
  });
  body.onclick = async (e) => {
    const b = e.target.closest('[data-del]');
    if (!b) return;
    if (!(await confirmBox('Supprimer le certificat', 'Le certificat et son fichier seront supprimés de l\'historique.', 'Supprimer', 'danger'))) return;
    await del(`/admin/certificates/${b.dataset.del}`);
    certificates(body);
  };
}

// ---------------- sécurité ----------------
async function security(body) {
  const cfg = await loadConfig();
  const o = cfg.options;
  const usersList = await get('/admin/users');
  const active = usersList.filter((u) => u.active);
  const with2fa = active.filter((u) => u.totpEnabled).length;
  if (STATIC) {
    body.innerHTML = `<section class="card"><h3>${icon('shield')}Sécurité</h3>
      <p class="muted">La double authentification n'est disponible que sur la version installée sur un serveur. Dans cette version test, les comptes servent uniquement à essayer les rôles (technicien, responsable, administrateur) ; le code « mot de passe oublié » s'affiche à l'écran au lieu d'être envoyé par mail.</p></section>`;
    return;
  }
  body.innerHTML = `
  <div class="grid-2">
    <section class="card">
      <h3>${icon('shield')}Double authentification (2FA)</h3>
      <p class="muted small">Code à 6 chiffres d'une application d'authentification (Google Authenticator, Microsoft Authenticator, FreeOTP…) demandé après le mot de passe.</p>
      <p><b>${with2fa}</b> / ${active.length} comptes actifs l'ont activée.</p>
      <fieldset class="radios">
        ${[['aucun', 'Facultative', 'chacun peut l\'activer dans son profil'], ['responsables', 'Obligatoire pour les responsables et administrateurs', ''], ['tous', 'Obligatoire pour tous', '']].map(([v, l, h]) =>
          `<label class="check"><input type="radio" name="r2fa" value="${v}" ${(o.require2fa || 'aucun') === v ? 'checked' : ''}><span>${l}${h ? ` <small class="muted">(${h})</small>` : ''}</span></label>`).join('')}
      </fieldset>
      <p class="muted small">Quand elle est obligatoire, les comptes concernés doivent la configurer à leur prochaine connexion avant d'accéder à l'application.</p>
    </section>
    <section class="card">
      <h3>${icon('key')}Comptes et mots de passe</h3>
      <p class="muted small">Les comptes sont créés par un administrateur avec l'adresse mail de chaque personne (onglet Utilisateurs). Personne ne connaît le mot de passe des autres : chacun crée le sien avec un <b>code à 6 chiffres reçu par mail</b>, valable 15 minutes et utilisable une fois (5 essais au plus).</p>
      ${cfg.capabilities?.mail ? `<p class="ok-line">${icon('check')}Envoi de mails configuré.</p>`
    : `<p class="txt-ko"><b>Envoi de mails non configuré :</b> les codes ne peuvent pas être envoyés. L'administrateur du serveur doit renseigner <code>SMTP_URL</code> (voir le guide de déploiement).</p>`}
      <p class="muted small">${usersList.filter((u) => u.active && !u.hasPassword).length} compte(s) actif(s) en attente de création du mot de passe.</p>
    </section>
  </div>`;
  body.addEventListener('change', async (e) => {
    if (e.target.name !== 'r2fa') return;
    try { await put('/admin/options', { require2fa: e.target.value }); await loadConfig(); toast('Règle enregistrée', 'success'); } catch (err) { toast(err.message, 'error'); }
  });
}

// ---------------- mails & rappels ----------------
async function mail(body) {
  if (STATIC) {
    body.innerHTML = `<section class="card"><h3>${icon('bell')}Mails & rappels</h3>
      <p class="muted">L'envoi des rapports par mail et les rappels d'échéances automatiques ont besoin d'un serveur de messagerie : ils seront disponibles sur la version installée sur un serveur, pas dans cette version test. Les échéances restent visibles dans le tableau de bord et dans Appareils.</p></section>`;
    return;
  }
  const cfg = await loadConfig();
  const o = cfg.options;
  const m = await get('/admin/mail');
  body.innerHTML = `
  <div class="grid-2">
    <section class="card">
      <h3>${icon('bell')}Envoi de mails</h3>
      ${m.enabled ? `<p class="ok-line">${icon('check')}Configuré${m.from ? ` (expéditeur : <span class="mono">${esc(m.from)}</span>)` : ''}.</p>` : `<p class="muted">Non configuré : définissez <code>SMTP_URL</code> (et <code>MAIL_FROM</code>) sur le serveur. Voir le README.</p>`}
      ${m.pdf ? '' : `<p class="small txt-ko">Génération PDF indisponible sur ce serveur (Chromium introuvable) : l'envoi des rapports par mail est désactivé.</p>`}
      ${m.enabled ? `<div class="row"><input id="test-to" placeholder="adresse de test" value="${esc(state.user.email || '')}"><button class="btn" id="test-mail">Envoyer un mail de test</button></div>` : ''}
    </section>
    <section class="card">
      <h3>${icon('calendar')}Rappels d'échéances</h3>
      <form id="rem" class="stack">
        <label class="check"><input type="checkbox" name="remindersEnabled" ${o.remindersEnabled ? 'checked' : ''}><span>Envoyer chaque matin un récapitulatif des nouvelles échéances (VPE DCVG, VPE compteur, certificats d'étalonnage, validité des moyens)</span></label>
        <label class="field"><span class="lbl">Prévenir combien de jours avant</span><input name="reminderDays" type="number" min="7" max="180" value="${esc(o.reminderDays || 60)}"></label>
        <label class="field"><span class="lbl">Destinataires supplémentaires</span><input name="reminderRecipients" value="${esc(o.reminderRecipients || '')}" placeholder="planning@exemple.fr"><small class="help">Les responsables et administrateurs ayant une adresse mail les reçoivent toujours.</small></label>
        <label class="check"><input type="checkbox" name="reminderToTechnicians" ${o.reminderToTechnicians !== false ? 'checked' : ''}><span>Envoyer aussi à chaque technicien les échéances de ses appareils</span></label>
        <div class="row"><button class="btn primary">${icon('save')}Enregistrer</button><button type="button" class="btn" id="run-rem" ${m.enabled ? '' : 'disabled'}>Envoyer maintenant</button></div>
        <p class="muted small">Chaque échéance n'est signalée qu'une fois.</p>
      </form>
    </section>
    <section class="card span2">
      <h3>Échéances qui seront signalées au prochain envoi (${m.due.length})</h3>
      ${m.due.length ? `<div class="table-wrap"><table class="table compact"><thead><tr><th>Type</th><th>Appareil</th><th>Client / site</th><th>Échéance</th></tr></thead><tbody>
        ${m.due.map((i) => `<tr><td>${esc(i.type)}</td><td class="mono">${esc(i.serial)}<br><small class="muted">${esc(i.label)}</small></td><td>${esc(i.client)}<br><small class="muted">${esc(i.site)}</small></td><td>${esc(fmtDate(i.due))}</td></tr>`).join('')}
      </tbody></table></div>` : '<p class="muted small">Aucune nouvelle échéance.</p>'}
    </section>
    <section class="card span2 no-pad">
      <div class="card-head pad"><h3>Historique des envois</h3></div>
      ${m.history.length ? `<div class="table-wrap"><table class="table compact"><thead><tr><th>Date</th><th>Type</th><th>Destinataires</th><th>Objet</th><th>État</th><th>Par</th></tr></thead><tbody>
        ${m.history.map((h) => `<tr><td class="nowrap small">${esc(fmtDateTime(h.sent_at))}</td><td>${esc(h.kind)}</td><td class="small">${esc(h.recipients)}</td><td class="small">${h.report_id ? `<a href="/rapports/${h.report_id}">${esc(h.subject)}</a>` : esc(h.subject)}</td>
        <td>${h.status === 'envoye' ? '<span class="pill pill-valid">Envoyé</span>' : `<span class="pill pill-ko" title="${esc(h.error || '')}">Échec</span>`}</td><td class="small">${esc(h.sender || 'automatique')}</td></tr>`).join('')}
      </tbody></table></div>` : '<p class="muted small pad">Aucun envoi.</p>'}
    </section>
  </div>`;
  $('#test-mail', body)?.addEventListener('click', async () => {
    try { await post('/admin/mail/test', { to: $('#test-to', body).value }); toast('Mail de test envoyé', 'success'); mail(body); } catch (e) { toast(e.message, 'error', 7000); }
  });
  $('#rem', body).addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    try {
      await put('/admin/options', { remindersEnabled: f.remindersEnabled.checked, reminderDays: f.reminderDays.value, reminderRecipients: f.reminderRecipients.value, reminderToTechnicians: f.reminderToTechnicians.checked });
      await loadConfig(); toast('Rappels enregistrés', 'success');
    } catch (err) { toast(err.message, 'error'); }
  });
  $('#run-rem', body).onclick = async () => {
    try {
      const r = await post('/admin/reminders/run');
      toast(r.skipped ? `Rien envoyé : ${r.skipped}` : r.items ? `${r.sent} mail(s) envoyé(s) pour ${r.items} échéance(s)` : 'Aucune nouvelle échéance', r.sent ? 'success' : 'info', 6000);
      mail(body);
    } catch (e) { toast(e.message, 'error'); }
  };
}

// ---------------- sauvegardes ----------------
async function backups(body) {
  const b = await get('/admin/backups');
  const fmtSize = (n) => (n > 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' Mo' : Math.round(n / 1024) + ' Ko');
  body.innerHTML = `
  <div class="card">
    <div class="card-head"><h3>${icon('hdd')}Sauvegardes (${b.backups.length})</h3><button class="btn primary" id="run-bk">${icon('save')}Sauvegarder maintenant</button></div>
    <p class="muted small">Sauvegarde automatique chaque nuit (${b.hour} h) de la base, du classeur modèle et des logos, avec un <b>test de restauration</b> (ouverture de la copie, contrôle d'intégrité, comparaison du nombre de rapports, comptes, pièces jointes…). Les ${b.keep} dernières sont conservées.
    Pour se protéger d'une panne de disque, faites pointer <code>BACKUP_DIR</code> vers un autre disque ou un partage réseau, ou téléchargez régulièrement une sauvegarde. Restauration : <code>npm run restore</code> (serveur arrêté, voir README).</p>
    ${b.backups.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>Sauvegarde</th><th>Origine</th><th>Taille</th><th>Contenu</th><th>Test de restauration</th><th></th></tr></thead><tbody>
    ${b.backups.map((x) => `<tr><td class="mono">${esc(x.name)}</td><td>${esc(x.reason || '')}</td><td>${esc(fmtSize(x.size || 0))}</td>
      <td class="small">${x.counts ? `${x.counts.reports} rapports · ${x.counts.users} comptes · ${x.counts.attachments} pièces · ${x.counts.certificates} certificats` : ''}</td>
      <td>${x.restoreTest === 'ok' ? '<span class="pill pill-valid">Réussi</span>' : `<span class="pill pill-ko" title="${esc(x.detail || '')}">Échec</span>`}</td>
      <td class="r"><button class="btn small" data-dl="${esc(x.name)}">${icon('download')}Télécharger</button></td></tr>`).join('')}
    </tbody></table></div>` : '<p class="muted">Aucune sauvegarde pour l\'instant.</p>'}
  </div>`;
  $('#run-bk', body).onclick = async (e) => {
    e.target.disabled = true;
    try {
      const m = await post('/admin/backups');
      toast(m.restoreTest === 'ok' ? 'Sauvegarde effectuée, test de restauration réussi' : 'Sauvegarde effectuée mais le test de restauration a ÉCHOUÉ', m.restoreTest === 'ok' ? 'success' : 'error', 6000);
      backups(body);
    } catch (err) { e.target.disabled = false; toast(err.message, 'error'); }
  };
  body.onclick = async (e) => {
    const x = e.target.closest('[data-dl]');
    if (!x) return;
    x.disabled = true;
    try { const res = await api(`/admin/backups/${encodeURIComponent(x.dataset.dl)}`, { raw: true }); download(await res.blob(), `report-dresser-${x.dataset.dl}.zip`); }
    catch (err) { toast(err.message, 'error'); }
    x.disabled = false;
  };
}
