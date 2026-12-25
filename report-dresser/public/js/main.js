// Report-dresser — routeur et mise en page
import { api, get, post, setCsrf, setUnauthorizedHandler, localServer, localFile, readFile } from './api.js';
import { $, esc, icon, toast, debounce, sanctionBadge, fmtDate, ROLE_LABELS, download, confirmBox, modal } from './util.js';
import { outbox, syncOutbox, cacheSession, cachedSession, clearCache } from './offline.js';
import { STATIC, DEMO, pagePath, pageQuery, pageSearch, setPageUrl } from './env.js';
import { installApp, isInstalled } from './install.js';

export const state = { user: null, config: null, offline: false };
const RANK = { technicien: 1, responsable: 2, admin: 3 };
export const can = (role) => state.user && RANK[state.user.role] >= RANK[role];

const routes = [
  [/^\/$/, () => import('./views/dashboard.js')],
  [/^\/rapports$/, () => import('./views/reports.js')],
  [/^\/rapports\/nouveau$/, () => import('./views/editor.js')],
  [/^\/rapports\/(\d+)\/modifier$/, () => import('./views/editor.js')],
  [/^\/rapports\/(\d+)$/, () => import('./views/report.js')],
  [/^\/tournees$/, () => import('./views/tours.js')],
  [/^\/tournees\/(\d+)$/, () => import('./views/tour.js')],
  [/^\/avancement$/, () => import('./views/progress.js')],
  [/^\/planification$/, () => import('./views/planning.js'), 'responsable'],
  [/^\/appareils$/, () => import('./views/equipment.js')],
  [/^\/appareils\/(dcvg|compteur)\/(.+)$/, () => import('./views/equipment-detail.js')],
  [/^\/clients$/, () => import('./views/clients.js')],
  [/^\/profil$/, () => import('./views/profile.js')],
  [/^\/admin(?:\/(\w+))?$/, () => import('./views/admin.js'), 'admin'],
];

export function navigate(path, { replace = false } = {}) {
  if (leaveGuard && leaveGuard() && !window.confirm('Des modifications ne sont pas enregistrées. Quitter quand même ?')) return;
  setPageUrl(path, { replace });
  render();
}
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href]');
  if (!a) return;
  if (STATIC && a.dataset.rdHref) { e.preventDefault(); openLocalFile(a.dataset.rdHref); return; }
  if (a.target || a.hasAttribute('download') || e.ctrlKey || e.metaKey || e.shiftKey) return;
  let href = a.getAttribute('href');
  if (STATIC && href.startsWith('#/')) href = href.slice(1);
  if (!href.startsWith('/') || href.startsWith('/api') || href.startsWith('/assets')) return;
  e.preventDefault();
  navigate(href);
});
window.addEventListener('popstate', () => render());

let leaveGuard = null;
export const setLeaveGuard = (fn) => { leaveGuard = fn; };
window.addEventListener('beforeunload', (e) => { if (leaveGuard && leaveGuard()) { e.preventDefault(); e.returnValue = ''; } });

export async function loadConfig() {
  state.config = await get('/config');
  cacheSession(state.user, state.config);
  return state.config;
}

// mode impression (PDF généré par le serveur) : ?print=rapport,constat
const PRINT = STATIC ? null : pageQuery().get('print');

async function boot() {
  setUnauthorizedHandler(() => { if (state.user) { state.user = null; toast('Session expirée, reconnectez-vous.', 'error'); navigate('/login', { replace: true }); } });
  if (STATIC) setupStatic();
  try {
    const me = await get('/me');
    if (me.user) { state.user = me.user; setCsrf(me.csrf); await loadConfig(); }
    else { clearCache(); if (me.needsSetup && pagePath() !== '/installation') setPageUrl('/installation', { replace: true }); }
  } catch (err) {
    if (STATIC) { staticFailure(err); return; }
    // pas de réseau : on reprend la dernière session connue (consultation et brouillons hors ligne)
    const c = cachedSession();
    if (c) { state.user = c.user; state.config = c.config; setOffline(true); }
  }
  // service worker : installation comme application et interface disponible hors ligne
  if (!PRINT && 'serviceWorker' in navigator) navigator.serviceWorker.register(STATIC ? 'sw.js' : '/sw.js').catch(() => {});
  // animation du logo à chaque ouverture ; la page se prépare d'abord dessous, pour que le mouvement reste fluide
  const launch = !PRINT && state.user && (await import('./logo.js')).prepareLaunch();
  try { await (launch ? Promise.race([render(), new Promise((ok) => setTimeout(ok, 1500))]) : render()); } finally { launch?.(); }
}

function setOffline(v) {
  state.offline = v;
  document.body.classList.toggle('is-offline', v);
  updateBadges();
}
export function updateBadges() {
  const n = outbox().length;
  const el = $('#net-status');
  if (!el) return;
  el.hidden = !state.offline && !n;
  el.className = 'net-status ' + (state.offline ? 'off' : 'pending');
  el.innerHTML = state.offline ? `${icon('alert')}<span>Hors ligne${n ? ` · ${n} brouillon(s) en attente` : ''}</span>`
    : `${icon('upload')}<span>${n} brouillon(s) à synchroniser</span><button class="btn small" id="sync-now">Synchroniser</button>`;
  $('#sync-now')?.addEventListener('click', () => trySync(true));
}
// remise en ligne : on renvoie les brouillons enregistrés hors ligne
export async function trySync(verbose = false) {
  if (!state.user || !outbox().length) { updateBadges(); return; }
  try {
    const me = await get('/me');
    if (!me.user) { updateBadges(); return; }
    setCsrf(me.csrf);
    if (state.offline) { state.user = me.user; setOffline(false); }
    const r = await syncOutbox();
    if (r.ok) toast(`${r.ok} brouillon(s) synchronisé(s)`, 'success');
    if (r.failed.length) toast(`Synchronisation impossible : ${r.failed[0]}`, 'error', 7000);
    else if (verbose && !r.ok) toast('Rien à synchroniser', 'info');
  } catch { if (verbose) toast('Toujours hors ligne', 'error'); }
  updateBadges();
}
window.addEventListener('online', async () => {
  if (STATIC) return;
  if (state.offline) {
    try { const me = await get('/me'); if (me.user) { state.user = me.user; setCsrf(me.csrf); setOffline(false); await loadConfig(); toast('Connexion rétablie', 'success'); } } catch { return; }
  }
  trySync();
});
window.addEventListener('offline', () => { if (state.user && !STATIC) setOffline(true); });

let renderId = 0;
let renderedHash = null;
let shownPath = null;
export async function render() {
  const id = ++renderId;
  renderedHash = location.hash;
  const path = pagePath().replace(/\/+$/, '') || '/';
  const app = $('#app');
  if (leaveGuard) leaveGuard = null;
  if (path === '/installation') { const m = await import('./views/setup.js'); return m.default(app); }
  if (PRINT && state.user && /^\/rapports\/\d+$/.test(path)) {
    app.innerHTML = '<main id="main" class="print-mode"></main>';
    const m = await import('./views/report.js');
    return m.default($('#main'), path.match(/(\d+)$/).slice(1), pageQuery());
  }
  if (!state.user) {
    if (path !== '/login') setPageUrl('/login?next=' + encodeURIComponent(path + pageSearch()), { replace: true });
    const m = await import('./views/login.js');
    return m.default(app);
  }
  if (path === '/login') { setPageUrl('/', { replace: true }); return render(); }
  if ((state.user.mustChangePassword || state.user.needs2fa) && path !== '/profil') {
    setPageUrl('/profil', { replace: true });
    toast(state.user.mustChangePassword ? 'Choisissez votre mot de passe personnel pour accéder à Report-dresser.'
      : 'La double authentification est obligatoire pour votre compte : activez-la pour continuer.', 'info', 6000);
    return render();
  }
  const route = routes.find(([re]) => re.test(path));
  shell(app, path);
  const main = $('#main');
  if (!route) { main.innerHTML = `<div class="empty">${icon('alert')}<h2>Page introuvable</h2><a class="btn" href="/">Retour à l'accueil</a></div>`; return; }
  if (route[2] && !can(route[2])) { main.innerHTML = `<div class="empty">${icon('shield')}<h2>Accès réservé</h2><p>Cette page est réservée aux ${route[2] === 'admin' ? 'administrateurs' : 'responsables'}.</p></div>`; return; }
  main.innerHTML = '<div class="loader"><span></span></div>';
  if (path !== shownPath) { shownPath = path; window.scrollTo(0, 0); } // nouvelle page : on repart du haut
  try {
    const m = await route[1]();
    if (id !== renderId) return;
    const params = path.match(route[0]).slice(1);
    await m.default(main, params, pageQuery());
    if (id === renderId) main.focus({ preventScroll: true });
    if (STATIC && !DEMO) checkBackup();
  } catch (err) {
    console.error(err);
    if (id === renderId) main.innerHTML = `<div class="empty">${icon('alert')}<h2>Impossible d'afficher la page</h2><p>${esc(err.message)}</p></div>`;
  }
}

function navItem(href, ic, label, path, exact = false) {
  const active = exact ? path === href : path === href || path.startsWith(href + '/');
  return `<a href="${href}" class="nav-item ${active ? 'active' : ''}" ${active ? 'aria-current="page"' : ''}>${icon(ic)}<span>${label}</span></a>`;
}

let closeMenus = () => {}, menusReady = false;
function shell(app, path) {
  const u = state.user;
  if (!$('#main')) {
    app.innerHTML = `
    <div class="layout">
      <header class="topbar">
        <div class="bar-in">
          <button class="icon-btn menu-btn" id="menu-btn" aria-label="Menu" aria-controls="sidebar" aria-expanded="false">${icon('menu')}</button>
          <a class="brand" href="/" aria-label="Report-dresser, accueil">
            <img class="brand-logo" src="/img/dresser-logo.png" alt="Dresser Utility Solutions" width="114" height="44"><span class="brand-app">Report</span>
          </a>
          <div class="search" role="search">
            ${icon('search')}
            <input id="gsearch" type="search" placeholder="Rechercher : n° de série, client, n° de rapport…" autocomplete="off" aria-label="Recherche globale">
            <div class="search-results" id="gresults" hidden></div>
          </div>
          <a class="btn primary new-btn" href="/rapports/nouveau" title="Nouveau rapport">${icon('plus')}<span>Nouveau rapport</span></a>
          <button class="me-btn" id="me-btn" aria-label="Mon compte" aria-controls="sidebar-foot" aria-expanded="false"><b id="me-ini"></b>${icon('down')}</button>
        </div>
      </header>
      <div class="nav-shade" id="nav-shade"></div>
      <aside class="sidebar" id="sidebar">
        <div class="bar-in">
          <nav id="nav" aria-label="Navigation principale"></nav>
          <div class="sidebar-foot" id="sidebar-foot"></div>
        </div>
      </aside>
      <div class="content">
        <div id="net-status" class="net-status" role="status" hidden></div>
        <main id="main" tabindex="-1"></main>
      </div>
    </div>`;
    // tiroir sur téléphone ; sur ordinateur, les mêmes liens forment le bandeau et ses deux menus
    const open = (what, on) => {
      if (!$('.layout')) return; // déconnecté
      $('.layout').classList.toggle(`${what}-open`, on);
      $({ nav: '#menu-btn', adm: '#adm-btn', me: '#me-btn' }[what])?.setAttribute('aria-expanded', String(on));
    };
    const isOpen = (what) => !!$('.layout')?.classList.contains(`${what}-open`);
    closeMenus = () => { for (const w of ['nav', 'adm', 'me']) open(w, false); };
    $('#menu-btn').addEventListener('click', () => open('nav', !isOpen('nav')));
    $('#nav-shade').addEventListener('click', closeMenus);
    $('#me-btn').addEventListener('click', () => { const on = !isOpen('me'); closeMenus(); open('me', on); });
    $('#nav').addEventListener('click', (e) => { if (e.target.closest('#adm-btn')) { const on = !isOpen('adm'); closeMenus(); open('adm', on); } });
    if (!menusReady) {
      menusReady = true;
      document.addEventListener('click', (e) => { if (!e.target.closest(isOpen('nav') ? '#menu-btn, #sidebar' : '#adm-btn, #adm-panel, #me-btn, #sidebar-foot')) closeMenus(); });
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenus(); });
    }
    setupSearch();
  }
  $('#nav').innerHTML = `
    <div class="nav-group">
      ${navItem('/', 'dashboard', 'Tableau de bord', path, true)}
      ${navItem('/rapports', 'file', 'Rapports', path)}
      ${navItem('/tournees', 'route', 'Tournées', path)}
      ${can('responsable') ? navItem('/planification', 'calendar', 'Planification', path) : ''}
      ${navItem('/appareils', 'cpu', 'Appareils', path)}
      ${navItem('/clients', 'building', 'Clients & sites', path)}
    </div>
    ${can('admin') ? `<div class="nav-label">Administration</div>
    <button class="nav-item nav-more ${path.startsWith('/admin') ? 'active' : ''}" id="adm-btn" aria-controls="adm-panel" aria-expanded="false"><span>Administration</span>${icon('down')}</button>
    <div class="nav-group nav-panel" id="adm-panel">
      ${navItem('/admin/utilisateurs', 'users', 'Utilisateurs', path)}
      ${navItem('/admin/parametres', 'settings', 'Paramètres', path)}
      ${navItem('/admin/etalons', 'award', 'Étalons & certificats', path)}
      ${navItem('/admin/listes', 'list', 'Listes déroulantes', path)}
      ${navItem('/admin/modele', 'sheet', 'Modèle Excel', path)}
      ${navItem('/admin/securite', 'shield', 'Sécurité', path)}
      ${navItem('/admin/messagerie', 'bell', 'Mails & rappels', path)}
      ${STATIC ? '' : navItem('/admin/sauvegardes', 'hdd', 'Sauvegardes', path)}
      ${navItem('/admin/journal', 'history', "Journal d'activité", path)}
    </div>` : ''}`;
  $('#sidebar-foot').innerHTML = `
    <a href="/profil" class="me ${path === '/profil' ? 'active' : ''}">
      <span class="avatar">${esc(initials(u.fullName))}</span>
      <span class="me-text"><b>${esc(u.fullName)}</b><small>${esc(ROLE_LABELS[u.role])}</small></span>
    </a>
    <button class="icon-btn" id="install-app" data-install-app title="Installer l'application" aria-label="Installer l'application" ${isInstalled() ? 'hidden' : ''}>${icon('download')}<span>Installer l'application</span></button>
    <button class="icon-btn" id="logout" title="Se déconnecter" aria-label="Se déconnecter">${icon('logout')}<span>Se déconnecter</span></button>`;
  $('#me-ini').textContent = initials(u.fullName);
  $('#install-app').onclick = installApp;
  $('#logout').onclick = async () => {
    const n = outbox().length;
    if (n && !window.confirm(`${n} brouillon(s) enregistré(s) hors ligne ne sont pas encore synchronisés et seront perdus si vous vous déconnectez. Se déconnecter quand même ?`)) return;
    try { await post('/logout'); } catch { /* hors ligne */ }
    clearCache({ outbox: true });
    state.user = null; navigate('/login');
  };
  updateBadges();
  closeMenus();
  if (!state.config?.refs && can('admin') && !path.startsWith('/admin')) {
    if (!$('#setup-banner')) {
      const b = document.createElement('div');
      b.id = 'setup-banner';
      b.className = 'banner warn';
      b.innerHTML = `${icon('alert')}<span>Application non paramétrée : importez le classeur Excel modèle pour charger les listes, les étalons et activer l'export Excel.</span><a class="btn small" href="/admin/modele">Importer le modèle</a>`;
      $('.content').insertBefore(b, $('#main'));
    }
  } else $('#setup-banner')?.remove();
}
const initials = (n) => String(n || '?').split(/\s+/).map((x) => x[0]).join('').slice(0, 2).toUpperCase();

function setupSearch() {
  const input = $('#gsearch');
  const box = $('#gresults');
  const run = debounce(async () => {
    const q = input.value.trim();
    if (q.length < 2) { box.hidden = true; return; }
    try {
      const r = await get('/search?q=' + encodeURIComponent(q));
      const items = [
        ...r.equipment.map((e) => `<a href="/appareils/${e.kind}/${encodeURIComponent(e.serial)}" class="sr-item">
          <span class="sr-ico">${icon(e.kind === 'compteur' ? 'meter' : 'cpu')}</span>
          <span><b>${esc(e.serial)}</b> <small>${esc(e.kind === 'compteur' ? 'Compteur' : 'DCVG')} ${esc(e.ident || '')}</small><br><small>${esc(e.client || '')} — ${esc(e.site || '')}</small></span></a>`),
        ...r.reports.map((x) => `<a href="/rapports/${x.id}" class="sr-item">
          <span class="sr-ico">${icon('file')}</span>
          <span><b>${esc(x.doc_number || 'Brouillon #' + x.id)}</b> ${sanctionBadge(x.sanction, x.status)}<br><small>${esc(fmtDate(x.verif_date))} · ${esc(x.demandeur || '')} · ${esc(x.site || '')}</small></span></a>`),
      ];
      box.innerHTML = items.length ? `<div class="sr-head">Résultats</div>${items.join('')}<a class="sr-all" href="/rapports?q=${encodeURIComponent(q)}">Tous les rapports contenant « ${esc(q)} »</a>`
        : `<div class="sr-empty">Aucun résultat pour « ${esc(q)} »</div>`;
      box.hidden = false;
    } catch { box.hidden = true; }
  }, 250);
  input.addEventListener('input', run);
  input.addEventListener('focus', run);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { box.hidden = true; navigate('/rapports?q=' + encodeURIComponent(input.value.trim())); }
    if (e.key === 'Escape') { box.hidden = true; input.blur(); }
  });
  document.addEventListener('click', (e) => { if (!e.target.closest('.search')) box.hidden = true; else if (e.target.closest('.sr-item, .sr-all')) { box.hidden = true; input.value = ''; } });
}

export async function afterLogin(user, csrf) {
  state.user = user;
  setCsrf(csrf);
  setOffline(false);
  await loadConfig();
  trySync();
  const next = pageQuery().get('next');
  if (user.mustChangePassword || user.needs2fa) return navigate('/profil', { replace: true });
  navigate(next && /^\/(?![\/\\])[^\\\s]*$/.test(next) ? next : '/', { replace: true });
}

// =================== version test statique ===================
// Bandeau permanent, liens « #/… » ouvrables dans un nouvel onglet, fichiers
// (photos, logos, certificats) lus dans le navigateur.
function setupStatic() {
  const bar = document.createElement('div');
  bar.className = 'test-banner';
  bar.setAttribute('role', 'note');
  bar.innerHTML = DEMO
    ? `${icon('alert')}<span class="tb-text"><b>Démo</b><span class="tb-long"> — données fictives, gardées dans ce navigateur. Les résultats ne sont pas de vraies vérifications.</span><span class="tb-short"> — données fictives</span></span>
    <button class="btn small" id="test-tools">Données de démo</button>`
    : `${icon('alert')}<span class="tb-text"><b>Version de test</b><span class="tb-long"> — les données restent uniquement dans ce navigateur, rien n'est envoyé sur internet.</span><span class="tb-short"> — données gardées dans ce navigateur</span></span>
    <button class="btn small" id="test-tools">Données de test</button>`;
  document.body.prepend(bar);
  document.body.classList.add('has-test-banner');
  bar.querySelector('#test-tools').onclick = testTools;
  const fixLink = (a) => {
    const h = a.getAttribute('href');
    if (h.startsWith('/') && !/^\/(api|assets)(\/|$)/.test(h)) a.setAttribute('href', '#' + h);
  };
  const fix = (el) => {
    if (el.matches('a[href^="/"]')) fixLink(el);
    else if (el.matches('img[data-rd-src]')) loadLocalImage(el);
    el.querySelectorAll('a[href^="/"]').forEach(fixLink);
    el.querySelectorAll('img[data-rd-src]').forEach(loadLocalImage);
  };
  new MutationObserver((list) => { for (const m of list) for (const n of m.addedNodes) if (n.nodeType === 1) fix(n); })
    .observe(document.body, { childList: true, subtree: true });
  // adresse modifiée à la main (ou lien #/… ouvert) : on affiche la page demandée
  window.addEventListener('hashchange', () => { if (location.hash !== renderedHash) render(); });
}
// ---- rappel de sauvegarde : sans serveur, les données ne sont que dans ce navigateur ----
const BK_LAST = 'rd-last-backup', BK_SNOOZE = 'rd-backup-snooze', BK_DAYS = 7;
let bkChecked = 0;
async function checkBackup({ force = false } = {}) {
  const now = Date.now();
  if (!state.user || (!force && now - bkChecked < 60000)) return; // au plus une vérification par minute
  bkChecked = now;
  const last = +localStorage.getItem(BK_LAST) || 0, snooze = +localStorage.getItem(BK_SNOOZE) || 0;
  let nag = document.querySelector('.backup-nag');
  if (now - last < BK_DAYS * 864e5 || now < snooze) { nag?.remove(); return; }
  let n = 0;
  try { const [r, t] = await Promise.all([get('/reports?limit=1'), get('/tours')]); n = (r.total || 0) + (t.rows?.length || 0); } catch { return; }
  if (!n) { nag?.remove(); return; }
  if (!nag) {
    nag = document.createElement('div');
    nag.className = 'backup-nag';
    nag.setAttribute('role', 'status');
    (document.querySelector('.test-banner') || document.body.firstChild)?.after(nag);
    nag.addEventListener('click', async (e) => {
      if (e.target.closest('[data-bk-later]')) { localStorage.setItem(BK_SNOOZE, String(Date.now() + 864e5)); nag.remove(); toast('Rappel dans 24 h. La sauvegarde reste possible avec « Données de test » › Exporter.', 'info', 6000); }
      if (e.target.closest('[data-bk-go]')) exportBackup();
    });
  }
  const days = last ? Math.floor((now - last) / 864e5) : 0;
  nag.innerHTML = `${icon('hdd')}<span class="grow"><b>${last ? `Dernière sauvegarde il y a ${days} jour${days > 1 ? 's' : ''}` : 'Aucune sauvegarde faite sur cet appareil'}</b> — vos rapports et tournées ne sont que dans ce navigateur : exportez-en une copie (fichier .zip) et rangez-la en lieu sûr.</span>
    <button class="btn small primary" data-bk-go>${icon('download')}Sauvegarder maintenant</button><button class="btn small ghost" data-bk-later>Plus tard</button>`;
}
async function exportBackup() {
  try {
    const server = await localServer();
    download(await server.exportAll(), `report-dresser-${DEMO ? 'demo' : 'sauvegarde'}-${new Date().toISOString().slice(0, 10)}.zip`);
    localStorage.setItem(BK_LAST, String(Date.now()));
    localStorage.removeItem(BK_SNOOZE);
    document.querySelector('.backup-nag')?.remove();
    toast('Sauvegarde téléchargée : gardez le fichier .zip (Téléchargements, OneDrive…). « Données de test » › Importer la remet en place.', 'success', 8000);
  } catch (err) { toast(err.message, 'error', 7000); }
}
async function testTools() {
  const server = await localServer();
  const choice = await modal({
    title: 'Données de la version test',
    body: `<p>Tout ce que vous saisissez (comptes, rapports, photos, classeur importé) est enregistré <b>uniquement dans ce navigateur</b>, sur cet appareil.</p>
      <ul class="small"><li><b>Exporter</b> : télécharge une copie (fichier .zip) à transmettre ou à réimporter plus tard.</li>
      <li><b>Importer</b> : remplace les données de ce navigateur par celles d'un export.</li>
      <li><b>Tout effacer</b> : repart de zéro (création d'un nouveau compte administrateur).</li></ul>`,
    actions: [
      { label: 'Fermer', value: null },
      { label: 'Tout effacer', kind: 'danger', value: 'reset' },
      { label: 'Importer…', value: 'import' },
      { label: 'Exporter', kind: 'primary', value: 'export' },
    ],
  });
  try {
    if (choice === 'export') await exportBackup();
    if (choice === 'reset') {
      if (!(await confirmBox('Tout effacer', 'Comptes, rapports, photos et classeur importé seront supprimés de ce navigateur. Cette action est définitive.', 'Tout effacer', 'danger'))) return;
      await server.resetAll();
      location.replace(location.pathname);
    }
    if (choice === 'import') {
      const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.zip,application/zip' });
      input.onchange = async () => {
        const f = input.files[0];
        if (!f) return;
        let data;
        try { data = await readFile(f); } catch (err) { toast(err.message, 'error', 8000); return; }
        if (!(await confirmBox('Importer des données de test', `Les données actuelles de ce navigateur seront remplacées par celles de « ${f.name} ».`, 'Importer', 'danger'))) return;
        try { await server.importAll(data); location.replace(location.pathname); } catch (err) { toast(err.message, 'error', 7000); }
      };
      input.click();
    }
  } catch (err) { toast(err.message, 'error', 7000); }
}
const blobUrls = new Map();
async function localBlobUrl(url) {
  if (!blobUrls.has(url)) blobUrls.set(url, localFile(url).then(async (r) => URL.createObjectURL(await r.blob())).catch((e) => { blobUrls.delete(url); throw e; }));
  return blobUrls.get(url);
}
async function loadLocalImage(img) {
  const url = img.dataset.rdSrc;
  img.removeAttribute('data-rd-src');
  try { img.src = await localBlobUrl(url); } catch { img.alt = img.alt || 'Image indisponible'; }
}
async function openLocalFile(url) {
  try {
    const res = await localFile(url);
    const blob = await res.blob();
    const m = /filename\*=UTF-8''([^;]+)/.exec(res.headers.get('Content-Disposition') || '');
    const name = m ? decodeURIComponent(m[1]) : (/filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') || '')?.[1] || 'fichier');
    if (/download=1/.test(url) || !/^(image\/|application\/pdf)/.test(blob.type)) return download(blob, name);
    window.open(URL.createObjectURL(blob), '_blank', 'noopener');
  } catch (err) { toast(err.message, 'error'); }
}
function staticFailure(err) {
  console.error(err);
  $('#app').innerHTML = `<div class="auth single"><div class="auth-card wide">
    <img class="auth-logo sm" src="/img/dresser-logo.png" alt="Dresser Utility Solutions">
    <h2>La version test n'a pas pu démarrer</h2>
    <p>${esc(err.message || String(err))}</p>
    <p class="muted">Utilisez un navigateur récent (Chrome, Edge, Firefox ou Safari) et autorisez le stockage des données du site.</p>
  </div></div>`;
}

export { api };
boot();
