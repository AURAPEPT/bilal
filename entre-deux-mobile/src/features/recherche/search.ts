/**
 * Recherche du Fil : posts (texte), membres (pseudo, nom) et groupes publics (nom).
 *
 * - Requêtes Supabase directes avec la session (RLS) : on ne trouve que ce que la personne peut
 *   voir (posts visibles, profils non bloqués et inscrits, groupes publics).
 * - Nombre de résultats limité, saisie nettoyée (`normalizeSearchQuery`) et jokers échappés
 *   (`escapeLike`), comme src/lib/profiles/queries.ts et src/lib/communities/queries.ts du site.
 * - Aucune migration : recherche par `ilike` (sous-chaîne, casse ignorée). Pas d'index plein
 *   texte : suffisant au volume actuel, à revoir si les posts se comptent en centaines de milliers.
 * Propriétaire : MOBILE-FIL.
 */
import { avatarUrl } from '@/lib/avatar'
import { queryKeys } from '@/lib/query'
import { supabase } from '@/lib/supabase'
import type { PostAuthor, PostCategory } from '@/shared/posts/types'
import { toAuthor, type ProfileRow } from '../posts/api'

/** Longueur minimale d'une recherche (comme « Trouver des gens » du site). */
export const MIN_SEARCH_LENGTH = 2

export const SEARCH_LIMITS = { members: 10, communities: 8, posts: 15 } as const

export const searchKeys = {
  members: (query: string) => [...queryKeys.profiles.all, 'search', query] as const,
  communities: (query: string) => [...queryKeys.communities.all, 'search', query] as const,
  posts: (query: string) => [...queryKeys.posts.all, 'search', query] as const,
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

/** Échappe les jokers de LIKE (`\`, `%`, `_`) pour une recherche littérale. */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`)
}

export type MemberResult = {
  id: string
  username: string
  display_name: string
  avatar_url: string | null
  job_search: string | null
  city: string | null
}

type MemberRow = {
  id: string
  username: string
  display_name: string
  avatar_path: string | null
  job_search: string | null
  city: string | null
}

/**
 * Fusionne et classe les membres trouvés : pseudo exact, pseudo qui commence par, nom qui commence
 * par, le reste (puis ordre alphabétique), comme `searchMembers` du site.
 */
export function rankMembers(rows: readonly MemberRow[], query: string, limit: number = SEARCH_LIMITS.members): MemberResult[] {
  const bare = query.replace(/^@+/, '')
  const handle = bare.toLowerCase()
  const lower = bare.toLocaleLowerCase('fr')
  const unique = new Map<string, MemberRow>()
  for (const row of rows) unique.set(row.id, row)
  const rank = (row: MemberRow) =>
    row.username === handle ? 0 : row.username.startsWith(handle) ? 1 : row.display_name.toLocaleLowerCase('fr').startsWith(lower) ? 2 : 3
  return [...unique.values()]
    .sort((a, b) => rank(a) - rank(b) || a.display_name.localeCompare(b.display_name, 'fr', { sensitivity: 'base' }))
    .slice(0, limit)
    .map((row) => ({
      id: row.id,
      username: row.username,
      display_name: row.display_name,
      avatar_url: avatarUrl(row.avatar_path),
      job_search: row.job_search,
      city: row.city,
    }))
}

const MEMBER_COLUMNS = 'id, username, display_name, avatar_path, job_search, city'

export async function searchMembers(rawQuery: string, viewerId: string): Promise<MemberResult[]> {
  const query = normalizeSearchQuery(rawQuery)
  if (query.length < MIN_SEARCH_LENGTH) return []
  const handle = query.replace(/^@+/, '').toLowerCase()
  const base = () => supabase.from('profiles').select(MEMBER_COLUMNS).not('onboarded_at', 'is', null).neq('id', viewerId)
  // Deux requêtes simples plutôt qu'un filtre `or` : aucune saisie n'est interprétée par PostgREST.
  const [byUsername, byName] = await Promise.all([
    handle.length >= MIN_SEARCH_LENGTH
      ? base().ilike('username', `%${escapeLike(handle)}%`).order('username').limit(SEARCH_LIMITS.members)
      : Promise.resolve({ data: [] as MemberRow[], error: null }),
    base().ilike('display_name', `%${escapeLike(query)}%`).order('display_name').limit(SEARCH_LIMITS.members),
  ])
  if (byUsername.error) throw byUsername.error
  if (byName.error) throw byName.error
  return rankMembers([...(byUsername.data ?? []), ...(byName.data ?? [])], query)
}

export type CommunityResult = {
  id: string
  slug: string
  name: string
  description: string
  member_count: number
  avatar_url: string | null
}

export async function searchCommunities(rawQuery: string): Promise<CommunityResult[]> {
  const query = normalizeSearchQuery(rawQuery)
  if (query.length < MIN_SEARCH_LENGTH) return []
  const { data, error } = await supabase
    .from('communities')
    .select('id, slug, name, description, member_count, avatar_path')
    .eq('visibility', 'public')
    .ilike('name', `%${escapeLike(query)}%`)
    .order('member_count', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(SEARCH_LIMITS.communities)
  if (error) throw error
  return (data ?? []).map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    member_count: row.member_count,
    avatar_url: avatarUrl(row.avatar_path),
  }))
}

export type PostResult = {
  id: string
  body: string
  category: PostCategory
  created_at: string
  author: PostAuthor
  community: { id: string; slug: string; name: string } | null
}

type PostResultRow = {
  id: string
  body: string
  category: PostCategory
  created_at: string
  author: ProfileRow | ProfileRow[] | null
  community: { id: string; slug: string; name: string } | { id: string; slug: string; name: string }[] | null
}

export async function searchPosts(rawQuery: string): Promise<PostResult[]> {
  const query = normalizeSearchQuery(rawQuery)
  if (query.length < MIN_SEARCH_LENGTH) return []
  const { data, error } = await supabase
    .from('posts')
    .select(
      `id, body, category, created_at,
       author:profiles!posts_author_id_fkey ( id, username, display_name, avatar_path ),
       community:communities!posts_community_id_fkey ( id, slug, name )`,
    )
    .ilike('body', `%${escapeLike(query)}%`)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(SEARCH_LIMITS.posts)
  if (error) throw error
  return ((data ?? []) as unknown as PostResultRow[]).map((row) => {
    const community = Array.isArray(row.community) ? (row.community[0] ?? null) : row.community
    return { id: row.id, body: row.body, category: row.category, created_at: row.created_at, author: toAuthor(row.author), community }
  })
}

/**
 * Extrait d'un post centré sur le terme cherché (texte brut, une ligne) : « …début du passage
 * qui contient le mot… ».
 */
export function excerptAround(body: string, rawQuery: string, radius = 60): string {
  const text = body.replace(/\s+/g, ' ').trim()
  const query = normalizeSearchQuery(rawQuery).toLocaleLowerCase('fr')
  const at = query ? text.toLocaleLowerCase('fr').indexOf(query) : -1
  if (at < 0 || text.length <= radius * 2) return text.length > radius * 2 ? `${text.slice(0, radius * 2)}…` : text
  const start = Math.max(0, at - radius)
  const end = Math.min(text.length, at + query.length + radius)
  return `${start > 0 ? '…' : ''}${text.slice(start, end)}${end < text.length ? '…' : ''}`
}
