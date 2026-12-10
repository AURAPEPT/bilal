import 'server-only'

import { cache } from 'react'
import { redirect } from 'next/navigation'
import type { User } from '@supabase/supabase-js'
import type { Tables } from '@/lib/database.types'
import { getSupabaseEnv, MISSING_SUPABASE_ENV_MESSAGE, warnMissingSupabaseEnv } from '@/lib/supabase/env'
import { recordMemberActivity } from '@/lib/supabase/activity'
import { createClient } from '@/lib/supabase/server'

/*
 * Couche d'accès « session » côté serveur (Server Components, Server Actions, Route Handlers).
 *
 * - Vérification sûre : auth.getUser() fait valider le jeton par Supabase Auth (jamais
 *   getSession() côté serveur, dont le contenu vient du cookie sans vérification).
 * - Mémoïsé par requête avec React `cache` : plusieurs appels dans le même rendu = un seul
 *   aller-retour. Rien n'est mis en cache entre requêtes ni entre utilisateurs.
 * - cacheComponents : ces fonctions lisent les cookies, donc à appeler dans un composant
 *   placé sous un <Suspense> (ou dans une Server Action), jamais dans un scope 'use cache'.
 * - Le proxy (src/proxy.ts) ne remplace pas ces vérifications : chaque page et chaque
 *   Server Action doit appeler requireUser() / requireProfile() elle-même.
 */

const loadSessionUser = cache(async (): Promise<User | null> => {
  if (!getSupabaseEnv()) {
    // En production, une configuration manquante doit se voir immédiatement.
    if (process.env.NODE_ENV === 'production') throw new Error(MISSING_SUPABASE_ENV_MESSAGE)
    warnMissingSupabaseEnv()
    return null
  }
  const supabase = await createClient()
  const { data, error } = await supabase.auth.getUser()
  if (error || !data.user) return null
  return data.user
})

const loadProfile = cache(async (userId: string): Promise<Tables<'profiles'> | null> => {
  const supabase = await createClient()
  // Profil complet (dont suspended_until) : réservé au membre lui-même par my_profile() ;
  // les autres membres ne lisent que les colonnes publiques de profiles.
  const { data, error } = await supabase.rpc('my_profile').maybeSingle()
  if (error) throw new Error(`Lecture du profil impossible : ${error.message}`)
  return data && data.id === userId ? data : null
})

/** Chemin interne sûr pour `?next=` (commence par « / », pas « // » ni « /\ »), sinon null. */
function safeNextPath(value: string | undefined): string | null {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return null
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i)
    if (code < 0x20 || code === 0x7f) return null
  }
  return value
}

/** Utilisateur connecté (jeton vérifié par Supabase Auth), ou null. */
export async function getSessionUser(): Promise<User | null> {
  return loadSessionUser()
}

/**
 * Utilisateur connecté, sinon redirection vers /connexion (avec `?next=<nextPath>` si fourni
 * et sûr). Ne vérifie pas l'onboarding : utiliser requireProfile() pour les pages membres.
 */
export async function requireUser(nextPath?: string): Promise<User> {
  const user = await loadSessionUser()
  if (!user) {
    const next = safeNextPath(nextPath)
    redirect(next ? `/connexion?next=${encodeURIComponent(next)}` : '/connexion')
  }
  return user
}

/**
 * Utilisateur connecté ET onboardé, avec son profil complet (y compris suspended_until :
 * un compte suspendu peut naviguer et lire, mais plus publier).
 * - non connecté → /connexion ;
 * - onboarding non terminé (onboarded_at null) → /bienvenue.
 * Ne pas l'appeler sur /bienvenue elle-même (utiliser requireUser()).
 * Enregistre aussi, après la réponse et au plus une fois par jour, l'activité du membre
 * (comptes inactifs, destinataires actifs : src/lib/supabase/activity.ts).
 */
export async function requireProfile(): Promise<{ user: User; profile: Tables<'profiles'> }> {
  const user = await requireUser()
  const profile = await loadProfile(user.id)
  if (!profile || profile.onboarded_at === null) redirect('/bienvenue')
  recordMemberActivity(user.id)
  return { user, profile }
}
