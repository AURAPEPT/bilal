// Service worker Report-dresser : l'interface reste disponible sans réseau.
// Les données (/api) ne sont JAMAIS mises en cache par le service worker.
const CACHE = 'rd-shell-v3';
const SHELL = [
  '/', '/index.html', '/css/app.css', '/favicon.svg', '/img/dresser-logo.png',
  '/js/main.js', '/js/api.js', '/js/env.js', '/js/util.js', '/js/docs.js', '/js/offline.js', '/js/attachments.js', '/js/picker.js',
  '/js/views/admin.js', '/js/views/clients.js', '/js/views/dashboard.js', '/js/views/editor.js', '/js/views/equipment-detail.js',
  '/js/views/equipment.js', '/js/views/login.js', '/js/views/profile.js', '/js/views/report.js', '/js/views/reports.js', '/js/views/setup.js',
  '/shared/schema.js', '/shared/calc.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/assets/')) return;
  // réseau d'abord (toujours la dernière version en ligne), cache en secours
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).catch(() => caches.match('/index.html')));
    return;
  }
  e.respondWith(
    fetch(req).then((res) => {
      if (res.ok && SHELL.includes(url.pathname)) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(url.pathname, copy)); }
      return res;
    }).catch(() => caches.match(url.pathname)),
  );
});
