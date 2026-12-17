// Propriétaire : MOBILE-SOCIAL
/**
 * Amis et demandes d'ami, comme le site (src/lib/profiles/queries.ts et
 * src/lib/actions/friends.ts). Colonnes de profil limitées au résumé public : jamais de
 * `select('*')` sur `profiles`.
 */
import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/lib/auth'
import { avatarUrl } from '@/lib/avatar'
import { queryKeys } from '@/lib/query'
import { supabase } from '@/lib/supabase'
import { humanizeError } from '@/shared/errors'
import type { FriendRequestView, ProfileSummary } from '@/shared/profiles/types'
import { isUuid } from '@/features/messages/realtime'
import type { ActionResult } from '@/features/messages/api'

export const PROFILE_SUMMARY_COLUMNS = 'id, username, display_name, avatar_path, job_search, city'

type SummaryRow = {
  id: string
  username: string
  display_name: string
  avatar_path: string | null
  job_search: string | null
  city: string | null
}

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

function compareText(a: string, b: string): number {
  const left = a.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('fr-FR')
  const right = b.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('fr-FR')
  return left < right ? -1 : left > right ? 1 : 0
}

/** Tri alphabétique français (accents et casse ignorés), puis par pseudo. */
export function sortByName<T extends { display_name: string; username: string }>(list: T[]): T[] {
  return [...list].sort((a, b) => compareText(a.display_name, b.display_name) || a.username.localeCompare(b.username))
}

type FriendshipRow = {
  id: string
  created_at: string
  requester_id: string
  addressee_id: string
  requester: SummaryRow | null
  addressee: SummaryRow | null
}

const FRIENDSHIP_SELECT = `id, created_at, requester_id, addressee_id,
  requester:profiles!friendships_requester_id_fkey(${PROFILE_SUMMARY_COLUMNS}),
  addressee:profiles!friendships_addressee_id_fkey(${PROFILE_SUMMARY_COLUMNS})`

/** Mes ami·es, par ordre alphabétique (profils masqués exclus : blocage, compte supprimé). */
export async function fetchFriends(userId: string): Promise<ProfileSummary[]> {
  const { data, error } = await supabase
    .from('friendships')
    .select(FRIENDSHIP_SELECT)
    .eq('status', 'accepted')
    .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`)
    .order('responded_at', { ascending: false })
    .limit(1000)
  if (error) throw error
  const friends: ProfileSummary[] = []
  for (const row of (data ?? []) as unknown as FriendshipRow[]) {
    const other = row.requester_id === userId ? row.addressee : row.requester
    if (other) friends.push(toProfileSummary(other))
  }
  return sortByName(friends)
}

export type FriendRequests = { received: FriendRequestView[]; sent: FriendRequestView[] }

/** Demandes en attente : reçues (à accepter) et envoyées (à annuler), plus récentes d'abord. */
export async function fetchFriendRequests(userId: string): Promise<FriendRequests> {
  const { data, error } = await supabase
    .from('friendships')
    .select(FRIENDSHIP_SELECT)
    .eq('status', 'pending')
    .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`)
    .order('created_at', { ascending: false })
    .limit(500)
  if (error) throw error
  const received: FriendRequestView[] = []
  const sent: FriendRequestView[] = []
  for (const row of (data ?? []) as unknown as FriendshipRow[]) {
    const incoming = row.addressee_id === userId
    const other = incoming ? row.requester : row.addressee
    if (!other) continue
    const view = { id: row.id, created_at: row.created_at, profile: toProfileSummary(other) }
    if (incoming) received.push(view)
    else sent.push(view)
  }
  return { received, sent }
}

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error })
const done: ActionResult = { ok: true, data: undefined }

/** Accepte ou refuse une demande reçue (refuser la supprime, sans prévenir). */
export async function respondFriendRequest(requestId: string, accept: boolean): Promise<ActionResult> {
  if (!isUuid(requestId)) return fail('Cette demande n’existe plus.')
  const { error } = await supabase.rpc('respond_friend_request', { request: requestId, accept })
  return error ? fail(humanizeError(error)) : done
}

/** Annule une demande envoyée (encore en attente). */
export async function cancelFriendRequest(userId: string, targetId: string): Promise<ActionResult> {
  if (!isUuid(targetId)) return fail(humanizeError('invalid_target'))
  const { error } = await supabase
    .from('friendships')
    .delete()
    .eq('requester_id', userId)
    .eq('addressee_id', targetId)
    .eq('status', 'pending')
  return error ? fail(humanizeError(error)) : done
}

/** Retire un·e ami·e (l'autre personne n'est pas prévenue). */
export async function removeFriend(userId: string, targetId: string): Promise<ActionResult> {
  if (!isUuid(targetId) || targetId === userId) return fail(humanizeError('invalid_target'))
  const { error } = await supabase
    .from('friendships')
    .delete()
    .eq('status', 'accepted')
    .or(`and(requester_id.eq.${userId},addressee_id.eq.${targetId}),and(requester_id.eq.${targetId},addressee_id.eq.${userId})`)
  return error ? fail(humanizeError(error)) : done
}

/** Mes ami·es (liste partagée : écran Amis, nouveau message, ajout à un groupe). */
export function useFriends() {
  const { user } = useAuth()
  const userId = user?.id ?? ''
  return useQuery({ queryKey: queryKeys.friends.list(), queryFn: () => fetchFriends(userId), enabled: Boolean(userId) })
}

/** Demandes d'ami en attente (écran Amis, pastille de Mon espace). */
export function useFriendRequests() {
  const { user } = useAuth()
  const userId = user?.id ?? ''
  return useQuery({ queryKey: queryKeys.friends.requests(), queryFn: () => fetchFriendRequests(userId), enabled: Boolean(userId) })
}
