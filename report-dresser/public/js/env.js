// Adresse des pages et des fichiers, selon le mode :
// - serveur : adresses classiques (/rapports/12?doc=constat) ;
// - version test statique (data-static sur <html>, ex. GitHub Pages) : le site
//   est dans un sous-dossier sans serveur, les pages sont donc dans l'ancre
//   (#/rapports/12?doc=constat) et les fichiers de l'API sont lus dans le navigateur.
export const STATIC = document.documentElement.dataset.static === '1';
// démo (npm run build:demo) : données fictives, stockage séparé de la version test
export const DEMO = document.documentElement.dataset.demo === '1';
export const KEY_PREFIX = DEMO ? 'rdd.' : 'rd.';

function current() {
  if (!STATIC) return { path: location.pathname, search: location.search };
  const h = location.hash.replace(/^#/, '') || '/';
  const i = h.indexOf('?');
  return i < 0 ? { path: h, search: '' } : { path: h.slice(0, i), search: h.slice(i) };
}
export const pagePath = () => current().path;
export const pageSearch = () => current().search;
export const pageQuery = () => new URLSearchParams(current().search);
// lien vers une page de l'application
export const pageHref = (url) => (STATIC ? '#' + url : url);
// change l'adresse affichée sans recharger
export function setPageUrl(url, { replace = false } = {}) {
  if (replace) history.replaceState({}, '', pageHref(url)); else history.pushState({}, '', pageHref(url));
}

// fichiers servis par l'API (photos, logos, certificats)
const isApiFile = (url) => /^\/(api|assets)\//.test(url);
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
export const fileSrc = (url) => (STATIC && isApiFile(url) ? `src="${BLANK}" data-rd-src="${url}"` : `src="${url}"`);
export const fileHref = (url) => (STATIC && isApiFile(url) ? `href="#" data-rd-href="${url}"` : `href="${url}"`);
