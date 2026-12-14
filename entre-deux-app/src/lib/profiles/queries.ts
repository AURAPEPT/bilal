import 'server-only'

import { cache } from 'react'
import { getSessionUser } from '@/lib/auth'
import { avatarUrl } from '@/lib/media/avatar'
import { createClient } from '@/lib/supabase/server'
import {
  HELPER_SEARCH_LIMIT,
  MEMBER_SEARCH_LIMIT,
  USERNAME_PATTERN,
  sortHelpTopics,
  type BlockedMember,
  type HelpTopic,
  type HelperResult,
  type FriendRequestView,
  type FriendshipDetails,
  type FriendshipState,
  type MemberSearchResult,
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
    .select('id, username, display_name, avatar_path, bio, job_search, city, status, help_topics, created_at, onboarded_at')
    .eq('username', normalized)
    .maybeSingle()
  if (error) throw new Error(`Lecture du profil impossible : ${error.message}`)
  if (!data || data.onboarded_at === null) return null

  return {
    ...toProfileSummary(data),
    bio: data.bio,
    status: data.status,
    help_topics: sortHelpTopics(data.help_topics),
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

/** Demandes d'ami en attente : reçues (à accepter) et envoyées (à annuler), plus récentes d'abord. */
export async function listFriendRequests(): Promise<{ received: FriendRequestView[]; sent: FriendRequestView[] }> {
  const empty = { received: [], sent: [] }
  const user = await getSessionUser()
  if (!user) return empty

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('friendships')
    .select(
      `id, created_at, requester_id, addressee_id,
       requester:profiles!friendships_requester_id_fkey(${PROFILE_SUMMARY_COLUMNS}),
       addressee:profiles!friendships_addressee_id_fkey(${PROFILE_SUMMARY_COLUMNS})`,
    )
    .eq('status', 'pending')
    .or(`requester_id.eq.${user.id},addressee_id.eq.${user.id}`)
    .order('created_at', { ascending: false })
    .limit(500)
  if (error) throw new Error(`Lecture des demandes impossible : ${error.message}`)

  const received: FriendRequestView[] = []
  const sent: FriendRequestView[] = []
  for (const row of data ?? []) {
    const incoming = row.addressee_id === user.id
    const other = incoming ? row.requester : row.addressee
    if (!other) continue
    const view = { id: row.id, created_at: row.created_at, profile: toProfileSummary(other) }
    if (incoming) received.push(view)
    else sent.push(view)
  }
  return { received, sent }
}

/** Échappe les jokers de LIKE (`\`, `%`, `_`) pour une recherche littérale. */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`)
}

/** Nettoie une recherche saisie : sans caractères de contrôle ni joker PostgREST (`*`), 50 caractères max. */
export function normalizeSearchQuery(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  return raw
    .normalize('NFC')
    .replace(/[\u0000-\u001f\u007f*]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 50)
}

/**
 * « Trouver des gens » : membres dont le pseudo ou le nom contient la recherche (2 caractères
 * min., insensible à la casse), hors soi-même, 20 résultats max., avec la relation actuelle.
 * Les membres bloqués (dans un sens ou dans l'autre) sont masqués par la RLS.
 */
export async function searchMembers(rawQuery: unknown): Promise<MemberSearchResult[]> {
  const query = normalizeSearchQuery(rawQuery)
  if (query.length < 2) return []
  const user = await getSessionUser()
  if (!user) return []

  const handle = query.replace(/^@+/, '').toLowerCase()
  const supabase = await createClient()
  const base = () =>
    supabase.from('profiles').select(PROFILE_SUMMARY_COLUMNS).not('onboarded_at', 'is', null).neq('id', user.id)

  // Deux requêtes simples plutôt qu'un filtre `or` : aucune saisie n'est interprétée par PostgREST.
  const [byUsername, byName] = await Promise.all([
    handle.length >= 2
      ? base().ilike('username', `%${escapeLike(handle)}%`).order('username').limit(MEMBER_SEARCH_LIMIT)
      : Promise.resolve({ data: [], error: null }),
    base().ilike('display_name', `%${escapeLike(query)}%`).order('display_name').limit(MEMBER_SEARCH_LIMIT),
  ])
  if (byUsername.error) throw new Error(`Recherche impossible : ${byUsername.error.message}`)
  if (byName.error) throw new Error(`Recherche impossible : ${byName.error.message}`)

  const rows = new Map<string, SummaryRow>()
  for (const row of [...(byUsername.data ?? []), ...(byName.data ?? [])]) rows.set(row.id, row)

  // Classement : pseudo exact, pseudo qui commence par, nom qui commence par, le reste.
  const lowerQuery = query.toLocaleLowerCase('fr')
  const rank = (row: SummaryRow) =>
    row.username === handle
      ? 0
      : row.username.startsWith(handle)
        ? 1
        : row.display_name.toLocaleLowerCase('fr').startsWith(lowerQuery)
          ? 2
          : 3
  const collator = new Intl.Collator('fr', { sensitivity: 'base' })
  const found = [...rows.values()]
    .sort((a, b) => rank(a) - rank(b) || collator.compare(a.display_name, b.display_name))
    .slice(0, MEMBER_SEARCH_LIMIT)
  if (found.length === 0) return []

  // Relations avec ces membres (identifiants venant de la base : uuid sûrs).
  const ids = found.map((row) => row.id).join(',')
  const { data: links, error } = await supabase
    .from('friendships')
    .select('id, requester_id, addressee_id, status')
    .or(`and(requester_id.eq.${user.id},addressee_id.in.(${ids})),and(addressee_id.eq.${user.id},requester_id.in.(${ids}))`)
  if (error) throw new Error(`Recherche impossible : ${error.message}`)

  const relations = new Map<string, { state: MemberSearchResult['state']; friendshipId: string }>()
  for (const link of links ?? []) {
    const otherId = link.requester_id === user.id ? link.addressee_id : link.requester_id
    const state = link.status === 'accepted' ? 'friends' : link.requester_id === user.id ? 'pending_sent' : 'pending_received'
    relations.set(otherId, { state, friendshipId: link.id })
  }

  return found.map((row) => {
    const relation = relations.get(row.id)
    return { ...toProfileSummary(row), state: relation?.state ?? 'none', friendshipId: relation?.friendshipId ?? null }
  })
}

/**
 * « Qui peut m'aider ? » : membres qui proposent un coup de pouce sur `topic` (index GIN sur
 * profiles.help_topics), éventuellement dans une ville (début du nom, casse ignorée), hors
 * soi-même, les profils mis à jour récemment d'abord. Les membres bloqués (dans un sens ou
 * dans l'autre) et les comptes non inscrits sont masqués par la RLS.
 */
export async function searchHelpers(topic: HelpTopic, rawCity?: unknown): Promise<HelperResult[]> {
  const user = await getSessionUser()
  if (!user) return []
  const city = normalizeSearchQuery(rawCity)

  const supabase = await createClient()
  let query = supabase
    .from('profiles')
    .select(`${PROFILE_SUMMARY_COLUMNS}, help_topics`)
    .contains('help_topics', [topic])
    .not('onboarded_at', 'is', null)
    .neq('id', user.id)
  if (city) query = query.ilike('city', `${escapeLike(city)}%`)
  const { data, error } = await query
    .order('updated_at', { ascending: false })
    .order('id', { ascending: true })
    .limit(HELPER_SEARCH_LIMIT)
  if (error) throw new Error(`Recherche impossible : ${error.message}`)

  return (data ?? []).map((row) => ({ ...toProfileSummary(row), help_topics: sortHelpTopics(row.help_topics) }))
}

/** Membres bloqués par la personne connectée (identifiant et date seulement, cf. BlockedMember). */
export async function listBlockedMembers(): Promise<BlockedMember[]> {
  const user = await getSessionUser()
  if (!user) return []
  const supabase = await createClient()
  // RPC security definer : seulement les blocages faits par moi (la RLS masque le profil bloqué).
  const { data, error } = await supabase.rpc('my_blocked_members').limit(500)
  if (error) throw new Error(`Lecture des blocages impossible : ${error.message}`)
  return (data ?? []).map((row) => ({
    id: row.blocked_id,
    blocked_at: row.created_at,
    username: row.username,
    display_name: row.display_name,
    avatar_url: avatarUrl(row.avatar_path),
  }))
}
