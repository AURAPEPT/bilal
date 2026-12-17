/**
 * Garde de session : décide quel espace afficher, à partir de l'état d'authentification et du
 * profil. Fonction pure (testée dans src/lib/auth/__tests__/gate.test.ts), utilisée par
 * app/_layout.tsx (`Stack.Protected`) et app/index.tsx (redirection).
 *
 * - pas de session → `auth` (connexion) ;
 * - session, profil en cours de lecture → `loading` (l'écran de lancement reste affiché) ;
 * - session, profil illisible → `error` (écran « Réessayer / Me déconnecter ») ;
 * - session, inscription pas terminée (`onboarded_at` vide) → `onboarding` (/bienvenue) ;
 * - sinon → `app` (onglets).
 */
import type { Href } from 'expo-router'
import type { MyProfile } from './profile'

export type AuthStatus = 'loading' | 'signed-out' | 'signed-in'
export type ProfileState = { status: 'loading' } | { status: 'error' } | { status: 'ready'; profile: MyProfile | null }

export type Gate = 'loading' | 'auth' | 'onboarding' | 'app' | 'error'

export function resolveGate(auth: AuthStatus, profile: ProfileState): Gate {
  if (auth === 'loading') return 'loading'
  if (auth === 'signed-out') return 'auth'
  if (profile.status === 'loading') return 'loading'
  if (profile.status === 'error') return 'error'
  // Session valide mais aucun profil (compte supprimé ailleurs, par exemple) : écran d'erreur.
  if (!profile.profile) return 'error'
  return profile.profile.onboarded_at ? 'app' : 'onboarding'
}

/** Écran d'arrivée de chaque espace. `loading` et `error` restent sur l'ancre (app/index.tsx). */
export function gateHref(gate: Gate): Href {
  switch (gate) {
    case 'auth':
      return '/connexion'
    case 'onboarding':
      return '/bienvenue'
    case 'app':
      return '/fil'
    case 'loading':
    case 'error':
      return '/'
  }
}
