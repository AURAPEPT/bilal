// Installer Report-dresser comme une application : icône sur l'écran d'accueil du téléphone ou sur le
// bureau du PC, ouverture en plein écran sans barre d'adresse. Rien à télécharger d'un magasin d'applications.
// Chrome et Edge (Android, Windows, Mac) proposent l'installation par l'événement « beforeinstallprompt » ;
// Safari (iPhone, iPad) ne le propose pas : on explique alors la manipulation.
import { modal, toast } from './util.js';

let deferred = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; });
window.addEventListener('appinstalled', () => {
  deferred = null;
  document.querySelectorAll('[data-install-app]').forEach((b) => { b.hidden = true; });
  toast("Application installée : Report-dresser est sur l'écran d'accueil ou le bureau.", 'success', 6000);
});

/** Ouvert depuis l'application installée (et non dans un onglet du navigateur). */
export const isInstalled = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isAndroid = () => /android/i.test(navigator.userAgent);

export async function installApp() {
  if (deferred) {
    const e = deferred;
    deferred = null;
    await e.prompt();
    return;
  }
  const steps = isIOS()
    ? `<ol><li>Ouvrez ce site dans <b>Safari</b>.</li>
        <li>Touchez <b>Partager</b> (le carré avec une flèche vers le haut ; selon la version d'iOS, il se trouve dans le menu <b>⋯</b>).</li>
        <li>Choisissez <b>Sur l'écran d'accueil</b>, puis <b>Ajouter</b>.</li></ol>`
    : isAndroid()
      ? `<ol><li>Ouvrez ce site dans <b>Chrome</b>.</li>
          <li>Touchez le menu <b>⋮</b> en haut à droite.</li>
          <li>Choisissez <b>Installer l'application</b> ou <b>Ajouter à l'écran d'accueil</b>.</li></ol>`
      : `<ol><li>Ouvrez ce site dans <b>Chrome</b> ou <b>Edge</b>.</li>
          <li>Cliquez sur l'icône d'installation à droite de la barre d'adresse, ou ouvrez le menu et choisissez
          <b>Installer</b> (Edge : <b>Applications › Installer ce site en tant qu'application</b>).</li></ol>`;
  await modal({
    title: "Installer l'application",
    body: `<p>Report-dresser s'installe comme une application : une icône sur l'écran d'accueil ou le bureau,
      ouverture en plein écran, sans barre d'adresse. Rien à télécharger depuis un magasin d'applications.</p>
      ${steps}
      <p class="small muted">Si l'option n'apparaît pas, l'application est peut-être déjà installée sur cet appareil.</p>`,
    actions: [{ label: 'Compris', kind: 'primary' }],
  });
}
