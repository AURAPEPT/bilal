/**
 * Script inline à placer dans le <head> du layout racine : applique le thème
 * forcé (cookie `ed-theme`) AVANT le premier rendu, pour éviter tout flash.
 * Sans cookie, le CSS suit prefers-color-scheme (sombre par défaut).
 *
 * Composant serveur volontairement séparé de theme.tsx ('use client') :
 * un <script> rendu côté client ne s'exécute jamais.
 * Si une CSP stricte (sans nonce) bloque ce script, <ThemeSync /> rattrape
 * le thème juste après l'hydratation.
 */
export const THEME_COOKIE = 'ed-theme'

const script = `(function(){try{var m=document.cookie.match(/(?:^|; )${THEME_COOKIE}=(light|dark)(?:;|$)/);if(m){document.documentElement.setAttribute("data-theme",m[1])}}catch(e){}})()`

export function ThemeScript() {
  // Contenu 100 % statique (aucune donnée utilisateur) : usage sûr.
  return <script id="ed-theme-script" dangerouslySetInnerHTML={{ __html: script }} />
}
