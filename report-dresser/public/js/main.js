// Report-dresser — routeur et mise en page
import { api, get, post, setCsrf, setUnauthorizedHandler } from './api.js';
import { $, esc, icon, toast, debounce, sanctionBadge, fmtDate, ROLE_LABELS } from './util.js';
import { outbox, syncOutbox, cacheSession, cachedSession, clearCache } from './offline.js';

export const state = { user: null, config: null, offline: false };
const RANK = { technicien: 1, responsable: 2, admin: 3 };
export const can = (role) => state.user && RANK[state.user.role] >= RANK[role];

const routes = [
  [/^\/$/, () => import('./views/dashboard.js')],
  [/^\/rapports$/, () => import('./views/reports.js')],
  [/^\/rapports\/nouveau$/, () => import('./views/editor.js')],
  [/^\/rapports\/(\d+)\/modifier$/, () => import('./views/editor.js')],
  [/^\/rapports\/(\d+)$/, () => import('./views/report.js')],
  [/^\/appareils$/, () => import('./views/equipment.js')],
  [/^\/appareils\/(dcvg|compteur)\/(.+)$/, () => import('./views/equipment-detail.js')],
  [/^\/clients$/, () => import('./views/clients.js')],
  [/^\/profil$/, () => import('./views/profile.js')],
  [/^\/admin(?:\/(\w+))?$/, () => import('./views/admin.js'), 'admin'],
];

export function navigate(path, { replace = false } = {}) {
  if (leaveGuard && leaveGuard() && !window.confirm('Des modifications ne sont pas enregistrées. Quitter quand même ?')) return;
  if (replace) history.replaceState({}, '', path); else history.pushState({}, '', path);
  render();
}
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href]');
  if (!a || a.target || a.hasAttribute('download') || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const href = a.getAttribute('href');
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
const PRINT = new URLSearchParams(location.search).get('print');

async function boot() {
  setUnauthorizedHandler(() => { if (state.user) { state.user = null; toast('Session expirée, reconnectez-vous.', 'error'); navigate('/login', { replace: true }); } });
  try {
    const me = await get('/me');
    if (me.user) { state.user = me.user; setCsrf(me.csrf); await loadConfig(); }
    else { clearCache(); if (me.needsSetup && location.pathname !== '/installation') history.replaceState({}, '', '/installation'); }
  } catch {
    // pas de réseau : on reprend la dernière session connue (consultation et brouillons hors ligne)
    const c = cachedSession();
    if (c) { state.user = c.user; state.config = c.config; setOffline(true); }
  }
  if (!PRINT && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  render();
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
  if (state.offline) {
    try { const me = await get('/me'); if (me.user) { state.user = me.user; setCsrf(me.csrf); setOffline(false); await loadConfig(); toast('Connexion rétablie', 'success'); } } catch { return; }
  }
  trySync();
});
window.addEventListener('offline', () => { if (state.user) setOffline(true); });

let renderId = 0;
export async function render() {
  const id = ++renderId;
  const path = location.pathname.replace(/\/+$/, '') || '/';
  const app = $('#app');
  if (leaveGuard) leaveGuard = null;
  if (path === '/installation') { const m = await import('./views/setup.js'); return m.default(app); }
  if (PRINT && state.user && /^\/rapports\/\d+$/.test(path)) {
    app.innerHTML = '<main id="main" class="print-mode"></main>';
    const m = await import('./views/report.js');
    return m.default($('#main'), path.match(/(\d+)$/).slice(1), new URLSearchParams(location.search));
  }
  if (!state.user) {
    if (path !== '/login') history.replaceState({}, '', '/login?next=' + encodeURIComponent(path + location.search));
    const m = await import('./views/login.js');
    return m.default(app);
  }
  if (path === '/login') { history.replaceState({}, '', '/'); return render(); }
  if ((state.user.mustChangePassword || state.user.needs2fa) && path !== '/profil') {
    history.replaceState({}, '', '/profil');
    toast(state.user.mustChangePassword ? 'Choisissez votre mot de passe personnel pour accéder à Report-dresser.'
      : 'La double authentification est obligatoire pour votre compte : activez-la pour continuer.', 'info', 6000);
    return render();
  }
  const route = routes.find(([re]) => re.test(path));
  shell(app, path);
  const main = $('#main');
  if (!route) { main.innerHTML = `<div class="empty">${icon('alert')}<h2>Page introuvable</h2><a class="btn" href="/">Retour à l'accueil</a></div>`; return; }
  if (route[2] && !can(route[2])) { main.innerHTML = `<div class="empty">${icon('shield')}<h2>Accès réservé</h2><p>Cette page est réservée aux administrateurs.</p></div>`; return; }
  main.innerHTML = '<div class="loader"><span></span></div>';
  try {
    const m = await route[1]();
    if (id !== renderId) return;
    const params = path.match(route[0]).slice(1);
    await m.default(main, params, new URLSearchParams(location.search));
    if (id === renderId) main.focus({ preventScroll: true });
  } catch (err) {
    console.error(err);
    if (id === renderId) main.innerHTML = `<div class="empty">${icon('alert')}<h2>Impossible d'afficher la page</h2><p>${esc(err.message)}</p></div>`;
  }
}

function navItem(href, ic, label, path, exact = false) {
  const active = exact ? path === href : path === href || path.startsWith(href + '/');
  return `<a href="${href}" class="nav-item ${active ? 'active' : ''}" ${active ? 'aria-current="page"' : ''}>${icon(ic)}<span>${label}</span></a>`;
}

function shell(app, path) {
  const u = state.user;
  if (!$('#main')) {
    app.innerHTML = `
    <div class="layout">
      <aside class="sidebar" id="sidebar">
        <a class="brand" href="/" aria-label="Report-dresser, accueil">
          <span class="logo-plate"><img class="brand-logo" src="/img/dresser-logo.png" alt="Dresser Utility Solutions" width="176" height="68"></span><span class="brand-app">Report</span>
        </a>
        <nav id="nav" aria-label="Navigation principale"></nav>
        <div class="sidebar-foot" id="sidebar-foot"></div>
      </aside>
      <div class="content">
        <header class="topbar">
          <button class="icon-btn menu-btn" id="menu-btn" aria-label="Menu">${icon('menu')}</button>
          <div class="search" role="search">
            ${icon('search')}
            <input id="gsearch" type="search" placeholder="Rechercher : n° de série, client, n° de rapport…" autocomplete="off" aria-label="Recherche globale">
            <div class="search-results" id="gresults" hidden></div>
          </div>
          <a class="btn primary new-btn" href="/rapports/nouveau">${icon('plus')}<span>Nouveau rapport</span></a>
        </header>
        <div id="net-status" class="net-status" role="status" hidden></div>
        <main id="main" tabindex="-1"></main>
      </div>
    </div>`;
    $('#menu-btn').addEventListener('click', () => $('#sidebar').classList.toggle('open'));
    setupSearch();
  }
  $('#nav').innerHTML = `
    <div class="nav-group">
      ${navItem('/', 'dashboard', 'Tableau de bord', path, true)}
      ${navItem('/rapports', 'file', 'Rapports', path)}
      ${navItem('/appareils', 'cpu', 'Appareils', path)}
      ${navItem('/clients', 'building', 'Clients & sites', path)}
    </div>
    ${can('admin') ? `<div class="nav-label">Administration</div><div class="nav-group">
      ${navItem('/admin/utilisateurs', 'users', 'Utilisateurs', path)}
      ${navItem('/admin/parametres', 'settings', 'Paramètres', path)}
      ${navItem('/admin/etalons', 'award', 'Étalons & certificats', path)}
      ${navItem('/admin/listes', 'list', 'Listes déroulantes', path)}
      ${navItem('/admin/modele', 'sheet', 'Modèle Excel', path)}
      ${navItem('/admin/securite', 'shield', 'Sécurité', path)}
      ${navItem('/admin/messagerie', 'bell', 'Mails & rappels', path)}
      ${navItem('/admin/sauvegardes', 'hdd', 'Sauvegardes', path)}
      ${navItem('/admin/journal', 'history', "Journal d'activité", path)}
    </div>` : ''}`;
  $('#sidebar-foot').innerHTML = `
    <a href="/profil" class="me ${path === '/profil' ? 'active' : ''}">
      <span class="avatar">${esc(initials(u.fullName))}</span>
      <span class="me-text"><b>${esc(u.fullName)}</b><small>${esc(ROLE_LABELS[u.role])}</small></span>
    </a>
    <button class="icon-btn" id="logout" title="Se déconnecter" aria-label="Se déconnecter">${icon('logout')}</button>`;
  $('#logout').onclick = async () => {
    const n = outbox().length;
    if (n && !window.confirm(`${n} brouillon(s) enregistré(s) hors ligne ne sont pas encore synchronisés et seront perdus si vous vous déconnectez. Se déconnecter quand même ?`)) return;
    try { await post('/logout'); } catch { /* hors ligne */ }
    clearCache({ outbox: true });
    state.user = null; navigate('/login');
  };
  updateBadges();
  $('#sidebar').classList.remove('open');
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
  const next = new URLSearchParams(location.search).get('next');
  if (user.mustChangePassword || user.needs2fa) return navigate('/profil', { replace: true });
  navigate(next && /^\/(?![\/\\])[^\\\s]*$/.test(next) ? next : '/', { replace: true });
}

export { api };
boot();
