// Propriétaire : CROISSANCE
/**
 * Liens entrants (liens universels https du site, schéma `entredeux://`) : réécrits vers une
 * route de l'appli AVANT la navigation, avec une liste blanche stricte
 * (src/features/croissance/links.ts). Pas un écran : fichier spécial d'Expo Router, absent du
 * registre des routes.
 *
 * API vérifiée le 11/12/2026 :
 * - Doc d'Expo Router, « Customizing links » : https://docs.expo.dev/router/advanced/native-intent/
 *   (`+native-intent.tsx` à la racine du dossier des routes, export `redirectSystemPath({ path,
 *   initial })`, « there is no guarantee that this is a path or a valid URL », « Do not crash
 *   inside this function! », natif seulement).
 * - Types d'expo-router ~58.0.35 (node_modules/expo-router/build/types.d.ts, `NativeIntent`) :
 *   renvoie `string | null` (ou une promesse) ; « When a falsy value is returned (for example,
 *   null), no redirection occurs and the app stays on the current path ». Appelée au démarrage
 *   (`initial: true`, y compris pour l'adresse racine d'un lancement normal) et pour chaque lien
 *   reçu ensuite (`initial: false`), d'après node_modules/expo-router/build/getLinkingConfig.js
 *   et link/linking.js.
 *
 * Garde de session : la route renvoyée passe par `Stack.Protected` (app/_layout.tsx) ; sans
 * session, l'appli ouvre la connexion (le lien n'est pas gardé pour après).
 */
import { isForeignSchemeLink, resolveIncomingLink } from '@/features/croissance/links'
import { envResult } from '@/lib/env'

export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }): string | null {
  try {
    // Appli déjà ouverte et lien d'un autre schéma (retour de connexion Google, client de
    // développement) : on reste où on est.
    if (!initial && isForeignSchemeLink(path)) return null
    return resolveIncomingLink(path, envResult.ok ? envResult.env.siteUrl : null)
  } catch {
    return '/'
  }
}
