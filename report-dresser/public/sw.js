// Service worker Report-dresser : l'application s'installe sur l'appareil et l'interface reste
// disponible sans réseau. Les données (/api) ne sont JAMAIS mises en cache par le service worker.
// Les adresses sont relatives au dossier du service worker : le même fichier sert à la racine du
// serveur et dans le sous-dossier de la version test.
const CACHE = 'rd-shell-v44';
const BASE = new URL('./', self.location).pathname;
const FILES = [
  '', 'index.html', 'manifest.webmanifest', 'css/app.css', 'favicon.svg',
  'fonts/barlow-400.woff2', 'fonts/barlow-500.woff2', 'fonts/barlow-600.woff2', 'fonts/barlow-700.woff2', 'fonts/barlow-sc-500.woff2',
  'fonts/barlow-sc-600.woff2', 'fonts/barlow-sc-700.woff2', 'fonts/plex-mono-500.woff2', 'fonts/plex-mono-600.woff2',
  'img/dresser-logo.png',
  'img/icon-192.png', 'img/icon-512.png', 'img/icon-maskable-512.png', 'img/apple-touch-icon.png',
  'js/main.js', 'js/api.js', 'js/env.js', 'js/util.js', 'js/docs.js', 'js/offline.js', 'js/attachments.js', 'js/picker.js', 'js/install.js', 'js/logo.js',
  'js/views/admin.js', 'js/views/clients.js', 'js/views/dashboard.js', 'js/views/editor.js', 'js/views/equipment-detail.js',
  'js/views/equipment.js', 'js/views/login.js', 'js/views/profile.js', 'js/views/report.js', 'js/views/reports.js', 'js/views/setup.js',
  'js/views/tours.js', 'js/views/tour.js', 'js/tourmap.js', 'js/sigpad.js', 'js/views/planning.js', 'js/views/progress.js',
  'js/scan.js', 'shared/schema.js', 'shared/calc.js', 'shared/plate.js', 'shared/tour.js', 'shared/planning.js', 'shared/departements.js', 'shared/progress.js',
  /* fichiers propres à la version test */
];
const SHELL = FILES.map((f) => BASE + f);
// outil de lecture des plaques (vendor/ocr, ~7 Mo) : téléchargé au premier scan puis gardé sur
// l'appareil ; changer ce nom quand la version de Tesseract.js change
const OCR_CACHE = 'rd-ocr-v1';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => (k.startsWith('rd-shell-') && k !== CACHE) || (k.startsWith('rd-ocr-') && k !== OCR_CACHE)).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || !url.pathname.startsWith(BASE)) return;
  if (url.pathname.startsWith(BASE + 'api/') || url.pathname.startsWith(BASE + 'assets/')) return;
  if (url.pathname.startsWith(BASE + 'vendor/')) {
    e.respondWith(caches.open(OCR_CACHE).then((c) => c.match(url.pathname).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) c.put(url.pathname, res.clone());
      return res;
    }))));
    return;
  }
  // réseau d'abord (toujours la dernière version en ligne), cache en secours
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).catch(() => caches.match(BASE + 'index.html')));
    return;
  }
  e.respondWith(
    fetch(req).then((res) => {
      if (res.ok && SHELL.includes(url.pathname)) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(url.pathname, copy)); }
      return res;
    }).catch(() => caches.match(url.pathname)),
  );
});
