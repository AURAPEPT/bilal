import 'server-only'

import { cache } from 'react'
import { getSessionUser } from '@/lib/auth'
import { avatarUrl } from '@/lib/media/avatar'
import { createClient } from '@/lib/supabase/server'
import {
  USERNAME_PATTERN,
  type FriendshipDetails,
  type FriendshipState,
  type ProfileSummary,
  type ProfileView,
} from './types'

/*
 * Lectures des profils et des relations (propriétaire : agent COMPTES).
 * Contrat : docs/handoff/CONTRATS.md. Tout passe par la session de l'utilisateur (RLS) :
 * - un profil bloqué (dans un sens ou dans l'autre) ou non onboardé est invisible ;
 * - les amitiés ne sont lisibles que par les deux personnes concernées.
 * Ces fonctions lisent les cookies : à appeler sous <Suspense> ou dans une Server Action,
 * jamais dans un scope 'use cache'. Mémoïsées par requête (React cache), jamais entre requêtes.
 */

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Colonnes d'un ProfileSummary (à utiliser dans les select et les jointures). */
export const PROFILE_SUMMARY_COLUMNS = 'id, username, display_name, avatar_path, job_search, city' as const

type SummaryRow = {
  id: string
  username: string
  display_name: string
  avatar_path: string | null
  job_search: string | null
  city: string | null
}

/** Ligne `profiles` (colonnes PROFILE_SUMMARY_COLUMNS) → ProfileSummary. */
export function toProfileSummary(row: SummaryRow): ProfileSummary {
  return {
    id: row.id,
    username: row.username,
    display_name: row.display_name,
    avatar_url: avatarUrl(row.avatar_path),
    job_search: row.job_search,
    city: row.city,
  }
}

/** Tri alphabétique français (accents et casse ignorés). */
export function sortByName<T extends { display_name: string; username: string }>(list: T[]): T[] {
  const collator = new Intl.Collator('fr', { sensitivity: 'base' })
  return [...list].sort((a, b) => collator.compare(a.display_name, b.display_name) || a.username.localeCompare(b.username))
}

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value)
}

/**
 * Profil visible d'un membre à partir de son pseudo, ou null s'il n'existe pas, n'a pas fini
 * son inscription, ou s'il y a un blocage entre vous (la RLS le masque : on ne distingue pas
 * les cas, pour ne rien révéler).
 */
export const getProfileByUsername = cache(async (username: string): Promise<ProfileView | null> => {
  const normalized = typeof username === 'string' ? username.trim().toLowerCase() : ''
  if (!USERNAME_PATTERN.test(normalized)) return null

  const user = await getSessionUser()
  if (!user) return null

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('profiles')
    .select('id, username, display_name, avatar_path, bio, job_search, city, status, created_at, onboarded_at')
    .eq('username', normalized)
    .maybeSingle()
  if (error) throw new Error(`Lecture du profil impossible : ${error.message}`)
  if (!data || data.onboarded_at === null) return null

  return {
    ...toProfileSummary(data),
    bio: data.bio,
    status: data.status,
    joined_at: data.onboarded_at ?? data.created_at,
    is_me: data.id === user.id,
  }
})

/**
 * Relation avec un autre membre et identifiant de la ligne `friendships` concernée
 * (pour accepter / refuser / annuler / retirer). `blocked` si l'un a bloqué l'autre.
 */
export const getFriendshipDetails = cache(async (otherId: string): Promise<FriendshipDetails> => {
  const user = await getSessionUser()
  if (!user || !isUuid(otherId)) return { state: 'none', friendshipId: null }
  if (otherId === user.id) return { state: 'self', friendshipId: null }

  const supabase = await createClient()
  const [blocked, friendship] = await Promise.all([
    supabase.rpc('is_blocked_between', { a: user.id, b: otherId }),
    supabase
      .from('friendships')
      .select('id, requester_id, addressee_id, status')
      // Les deux identifiants sont des uuid vérifiés : pas d'injection possible dans le filtre.
      .or(`and(requester_id.eq.${user.id},addressee_id.eq.${otherId}),and(requester_id.eq.${otherId},addressee_id.eq.${user.id})`)
      .maybeSingle(),
  ])

  if (blocked.data === true) return { state: 'blocked', friendshipId: null }
  const row = friendship.data
  if (friendship.error || !row) return { state: 'none', friendshipId: null }
  if (row.status === 'accepted') return { state: 'friends', friendshipId: row.id }
  return { state: row.requester_id === user.id ? 'pending_sent' : 'pending_received', friendshipId: row.id }
})

/** Relation entre la personne connectée et `otherId` (contrat CONTRATS.md). */
export async function getFriendshipState(otherId: string): Promise<FriendshipState> {
  return (await getFriendshipDetails(otherId)).state
}

export type ListFriendsOptions = {
  /** Nombre maximal d'amis renvoyés (défaut 1000). */
  limit?: number
  /** Identifiants à ignorer (ex. membres déjà dans un groupe). */
  excludeIds?: string[]
}

/**
 * Amis (demandes acceptées) de la personne connectée, triés par nom.
 * `userId` : la RLS ne permet de lire que ses propres amitiés ; pour un autre identifiant
 * que celui de la personne connectée, la liste est vide.
 */
export async function listFriends(userId?: string, opts: ListFriendsOptions = {}): Promise<ProfileSummary[]> {
  const user = await getSessionUser()
  if (!user) return []
  if (userId !== undefined && userId !== user.id) return []

  const limit = Math.min(Math.max(Math.trunc(opts.limit ?? 1000), 1), 1000)
  const exclude = new Set(opts.excludeIds ?? [])

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('friendships')
    .select(
      `requester_id, addressee_id,
       requester:profiles!friendships_requester_id_fkey(${PROFILE_SUMMARY_COLUMNS}),
       addressee:profiles!friendships_addressee_id_fkey(${PROFILE_SUMMARY_COLUMNS})`,
    )
    .eq('status', 'accepted')
    .or(`requester_id.eq.${user.id},addressee_id.eq.${user.id}`)
    .order('responded_at', { ascending: false })
    .limit(limit)
  if (error) throw new Error(`Lecture des amis impossible : ${error.message}`)

  const friends: ProfileSummary[] = []
  for (const row of data ?? []) {
    // Profil masqué (blocage, compte supprimé) : la jointure renvoie null.
    const other = row.requester_id === user.id ? row.addressee : row.requester
    if (!other || exclude.has(other.id)) continue
    friends.push(toProfileSummary(other))
  }
  return sortByName(friends)
}
