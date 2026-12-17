import 'server-only'

import { notFound } from 'next/navigation'
import type { User } from '@supabase/supabase-js'
import { getSessionUser } from '@/lib/auth'
import { createClient, type SupabaseServerClient } from '@/lib/supabase/server'

/*
 * Garde des pages /admin et des Server Actions de src/lib/actions/admin.ts.
 *
 * - Revérifie À CHAQUE APPEL l'utilisateur (jeton validé par Supabase Auth) puis
 *   rpc('is_moderator') avec sa session : jamais de cache entre requêtes, jamais de confiance
 *   dans un indicateur venu du client (le lien « Modération » de la coquille n'est qu'un raccourci).
 * - Le contexte renvoyé porte une marque privée : les fonctions qui utilisent le client admin
 *   (src/lib/moderation/storage.ts, queries.ts) l'exigent en paramètre, ce qui garantit à la
 *   compilation qu'elles ne sont appelées qu'APRÈS cette vérification.
 */

declare const moderatorBrand: unique symbol

export type ModeratorContext = {
  user: User
  /** Client de la session du modérateur (RLS appliquée : is_moderator()). */
  supabase: SupabaseServerClient
  readonly [moderatorBrand]: true
}

/** Contexte modérateur, ou null (non connecté, non modérateur, modérateur suspendu, erreur). */
export async function getModeratorContext(): Promise<ModeratorContext | null> {
  const user = await getSessionUser()
  if (!user) return null
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('is_moderator')
  if (error || data !== true) return null
  return { user, supabase } as ModeratorContext
}

/** Pour les pages /admin : 404 si l'appelant n'est pas modérateur (n'en révèle pas l'existence). */
export async function requireModerator(): Promise<ModeratorContext> {
  const context = await getModeratorContext()
  if (!context) notFound()
  return context
}
