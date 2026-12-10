/**
 * Profil de la personne connectée, lu par `rpc('my_profile')`.
 *
 * Les colonnes réservées de `profiles` (dates d'attestation d'âge et d'acceptation des CGU,
 * suspension) ne sont pas lisibles directement par les membres (droits par colonne) : la RPC
 * `my_profile` est le seul chemin. Ne jamais faire `from('profiles').select('*')` sur soi.
 */
import type { Database } from '@/shared/database.types'
import { supabase } from '../supabase'

export type MyProfile = Database['public']['Functions']['my_profile']['Returns'][number]

/** Pseudo et nom provisoires posés à la création du compte (repris du site, /bienvenue). */
export const PROVISIONAL_USERNAME = /^u_[0-9a-f]{12}$/
export const PROVISIONAL_DISPLAY_NAME = 'Nouveau membre'

/** Profil de la personne connectée, ou null si aucune ligne. Lève l'erreur Supabase sinon. */
export async function fetchMyProfile(): Promise<MyProfile | null> {
  const { data, error } = await supabase.rpc('my_profile').maybeSingle()
  if (error) throw error
  return data ?? null
}

/** Vrai si la personne a terminé l'inscription (pseudo, âge, CGU). */
export function isOnboarded(profile: Pick<MyProfile, 'onboarded_at'> | null): boolean {
  return Boolean(profile?.onboarded_at)
}

/** Vrai si le compte est suspendu en ce moment. */
export function isSuspended(profile: Pick<MyProfile, 'suspended_until'> | null, now: Date = new Date()): boolean {
  if (!profile?.suspended_until) return false
  return new Date(profile.suspended_until).getTime() > now.getTime()
}
