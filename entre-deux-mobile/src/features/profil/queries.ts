/**
 * Profil public d'un membre et relation avec la personne connectée, comme
 * src/lib/profiles/queries.ts du site (`getProfileByUsername`, `getFriendshipDetails`) ;
 * actions d'amitié comme src/lib/actions/friends.ts du site.
 *
 * Lecture des profils : colonnes explicites (jamais `select('*')` : colonnes réservées refusées).
 * Un profil bloqué (dans un sens ou dans l'autre) ou non inscrit est invisible (RLS) : on ne
 * distingue pas les cas, pour ne rien révéler.
 * Propriétaire : MOBILE-FIL.
 */
import { avatarUrl } from '@/lib/avatar'
import { queryKeys } from '@/lib/query'
import { supabase } from '@/lib/supabase'
import type { FriendshipDetails, ProfileView } from '@/shared/profiles/types'
import { USERNAME_PATTERN, sortHelpTopics } from '@/shared/profiles/types'
import { UserFacingError } from '../posts/errors'

export const profileKeys = {
  byUsername: (username: string) => queryKeys.profiles.byUsername(username),
  relation: (otherId: string) => [...queryKeys.profiles.all, 'relation', otherId] as const,
}

/** « @Lina », « %40lina » → « lina » (le pseudo est vérifié ensuite). */
export function handleFrom(raw: string): string {
  let value = raw
  try {
    value = decodeURIComponent(raw)
  } catch {
    // Encodage invalide : la vérification du pseudo échouera.
  }
  return value.trim().replace(/^@/, '').toLowerCase()
}

const PROFILE_COLUMNS = 'id, username, display_name, avatar_path, bio, job_search, city, status, help_topics, created_at, onboarded_at'

/** Profil visible d'un membre, ou null (inexistant, inscription non finie, blocage). */
export async function fetchProfileByUsername(rawUsername: string, viewerId: string): Promise<ProfileView | null> {
  const username = handleFrom(rawUsername)
  if (!USERNAME_PATTERN.test(username)) return null
  const { data, error } = await supabase.from('profiles').select(PROFILE_COLUMNS).eq('username', username).maybeSingle()
  if (error) throw error
  if (!data || data.onboarded_at === null) return null
  return {
    id: data.id,
    username: data.username,
    display_name: data.display_name,
    avatar_url: avatarUrl(data.avatar_path),
    job_search: data.job_search,
    city: data.city,
    bio: data.bio,
    status: data.status,
    help_topics: sortHelpTopics(data.help_topics),
    joined_at: data.onboarded_at ?? data.created_at,
    is_me: data.id === viewerId,
  }
}

type FriendshipRow = { id: string; requester_id: string; addressee_id: string; status: 'pending' | 'accepted' }

/** État de la relation à partir de la ligne `friendships` (fonction pure, testée). */
export function relationFrom(row: FriendshipRow | null, viewerId: string, blocked: boolean): FriendshipDetails {
  if (blocked) return { state: 'blocked', friendshipId: null }
  if (!row) return { state: 'none', friendshipId: null }
  if (row.status === 'accepted') return { state: 'friends', friendshipId: row.id }
  return { state: row.requester_id === viewerId ? 'pending_sent' : 'pending_received', friendshipId: row.id }
}

/** Filtre PostgREST « la paire {a, b} dans un sens ou dans l'autre » (uuid vérifiés). */
function pairFilter(a: string, b: string): string {
  return `and(requester_id.eq.${a},addressee_id.eq.${b}),and(requester_id.eq.${b},addressee_id.eq.${a})`
}

export async function fetchRelation(otherId: string, viewerId: string): Promise<FriendshipDetails> {
  if (otherId === viewerId) return { state: 'self', friendshipId: null }
  const [blocked, friendship] = await Promise.all([
    supabase.rpc('is_blocked_between', { a: viewerId, b: otherId }),
    supabase.from('friendships').select('id, requester_id, addressee_id, status').or(pairFilter(viewerId, otherId)).maybeSingle(),
  ])
  if (friendship.error) throw friendship.error
  return relationFrom(friendship.data as FriendshipRow | null, viewerId, blocked.data === true)
}

/* ---------- Actions d'amitié (RLS et triggers de la base) ---------- */

export async function sendFriendRequest(viewerId: string, otherId: string): Promise<void> {
  const { error } = await supabase.from('friendships').insert({ requester_id: viewerId, addressee_id: otherId })
  // Refus de la RLS (blocage, compte non accessible) : message neutre, qui ne dit pas qui a bloqué qui.
  if (error?.code === '42501') throw new UserFacingError('Impossible d’envoyer une demande d’ami à ce compte.')
  if (error) throw error
}

export async function cancelFriendRequest(viewerId: string, otherId: string): Promise<void> {
  const { error } = await supabase
    .from('friendships')
    .delete()
    .eq('requester_id', viewerId)
    .eq('addressee_id', otherId)
    .eq('status', 'pending')
  if (error) throw error
}

export async function respondFriendRequest(friendshipId: string, accept: boolean): Promise<void> {
  const { error } = await supabase.rpc('respond_friend_request', { request: friendshipId, accept })
  if (error) throw error
}

export async function removeFriend(viewerId: string, otherId: string): Promise<void> {
  const { error } = await supabase.from('friendships').delete().eq('status', 'accepted').or(pairFilter(viewerId, otherId))
  if (error) throw error
}
