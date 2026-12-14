import 'server-only'

import type { Enums } from '@/lib/database.types'
import { getSessionUser } from '@/lib/auth'
import { avatarUrl } from '@/lib/media/avatar'
import { signPaths } from '@/lib/media/signed'
import { createClient, type SupabaseServerClient } from '@/lib/supabase/server'
import {
  COMMENTS_PAGE_MAX,
  COMMENTS_PAGE_SIZE,
  PARTICIPANTS_LIST_MAX,
  POSTS_PAGE_MAX,
  POSTS_PAGE_SIZE,
  type CommentPage,
  type CommentView,
  type PostAuthor,
  type PostCursor,
  type PostMediaView,
  type PostParticipant,
  type PostView,
} from './types'

/*
 * Lectures des posts et commentaires (propriétaire : agent FIL).
 *
 * - Toujours avec le client serveur de l'utilisateur : la RLS décide de ce qui est visible
 *   (can_view_post : public, amis, communauté, blocages). Jamais le client admin.
 * - Lisent les cookies : à appeler sous <Suspense> (cacheComponents) ou dans une Server
 *   Action, jamais dans un scope 'use cache' (données propres à l'utilisateur).
 * - Pas de N+1 : auteurs, médias et communautés sont embarqués dans la requête ; les likes
 *   et les participations (« Je viens ») de l'utilisateur sont lus en une requête groupée
 *   chacun ; les médias sont signés par lot.
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value)
}

function isIsoDate(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 40 && !Number.isNaN(Date.parse(value))
}

/** Colonnes lues pour un post (auteur, médias et communauté embarqués). */
const POST_SELECT = `
  id, body, category, visibility, community_id, created_at, edited_at, like_count, comment_count, participant_count, author_id,
  author:profiles!posts_author_id_fkey ( id, username, display_name, avatar_path ),
  post_media ( id, path, kind, width, height, position ),
  community:communities!posts_community_id_fkey ( id, slug, name )
`

type ProfileRow = { id: string; username: string; display_name: string; avatar_path: string | null }

type PostRow = {
  id: string
  body: string
  category: Enums<'post_category'>
  visibility: Enums<'post_visibility'>
  community_id: string | null
  created_at: string
  edited_at: string | null
  like_count: number
  comment_count: number
  participant_count: number
  author_id: string
  author: ProfileRow | ProfileRow[] | null
  post_media: Array<{
    id: string
    path: string
    kind: Enums<'media_kind'>
    width: number | null
    height: number | null
    position: number
  }> | null
  community: { id: string; slug: string; name: string } | { id: string; slug: string; name: string }[] | null
}

function one<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null
  return value ?? null
}

export function toAuthor(row: ProfileRow | ProfileRow[] | null | undefined): PostAuthor {
  const profile = one(row)
  if (!profile) return null
  return {
    id: profile.id,
    username: profile.username,
    display_name: profile.display_name,
    avatar_url: avatarUrl(profile.avatar_path),
  }
}

/** Transforme des lignes en PostView : likes de l'utilisateur (1 requête) + signature par lot (1 requête). */
async function hydratePosts(
  supabase: SupabaseServerClient,
  rows: PostRow[],
  viewerId: string,
): Promise<PostView[]> {
  if (rows.length === 0) return []

  const ids = rows.map((r) => r.id)
  const outingIds = rows.filter((r) => r.category === 'sortie').map((r) => r.id)
  const paths = rows.flatMap((r) => (r.post_media ?? []).map((m) => m.path))

  const [likesResult, participationsResult, urls] = await Promise.all([
    supabase.from('post_likes').select('post_id').eq('user_id', viewerId).in('post_id', ids),
    outingIds.length > 0
      ? supabase.from('post_participants').select('post_id').eq('user_id', viewerId).in('post_id', outingIds)
      : Promise.resolve({ data: [] as { post_id: string }[], error: null }),
    signPaths('post-media', paths),
  ])
  if (likesResult.error) {
    console.error('[entre-deux] Lecture des likes impossible :', likesResult.error.message)
  }
  if (participationsResult.error) {
    console.error('[entre-deux] Lecture des participations impossible :', participationsResult.error.message)
  }
  const liked = new Set((likesResult.data ?? []).map((l) => l.post_id))
  const participating = new Set((participationsResult.data ?? []).map((p) => p.post_id))

  return rows.map((row) => {
    const media: PostMediaView[] = [...(row.post_media ?? [])]
      .sort((a, b) => a.position - b.position)
      .flatMap((m) => {
        const url = urls[m.path]
        return url ? [{ id: m.id, kind: m.kind, url, width: m.width, height: m.height }] : []
      })
    const community = one(row.community)
    return {
      id: row.id,
      body: row.body,
      category: row.category,
      visibility: row.visibility,
      community_id: row.community_id,
      created_at: row.created_at,
      edited_at: row.edited_at,
      author: toAuthor(row.author),
      media,
      like_count: row.like_count,
      comment_count: row.comment_count,
      liked_by_me: liked.has(row.id),
      participant_count: row.participant_count,
      is_participating: participating.has(row.id),
      is_mine: row.author_id === viewerId,
      community: community ? { id: community.id, slug: community.slug, name: community.name } : null,
    }
  })
}

function clampLimit(limit: number | undefined, fallback: number, max: number): number {
  if (typeof limit !== 'number' || !Number.isFinite(limit)) return fallback
  return Math.min(Math.max(Math.trunc(limit), 1), max)
}

/** Filtre PostgREST « strictement avant le curseur (created_at, id) ». */
function cursorFilter(before: string, beforeId: string | undefined): string {
  const at = JSON.stringify(before) // guillemets : la date contient « : » et « + »
  return beforeId
    ? `created_at.lt.${at},and(created_at.eq.${at},id.lt.${beforeId})`
    : `created_at.lt.${at}`
}

function nextCursorOf(rows: { created_at: string; id: string }[], hasMore: boolean): PostCursor | null {
  const last = rows[rows.length - 1]
  return hasMore && last ? { before: last.created_at, beforeId: last.id } : null
}

export type GetPostsOptions = {
  authorId?: string
  communityId?: string
  onlyFriends?: boolean
  category?: Enums<'post_category'>
  before?: string
  beforeId?: string
  /** Défaut 20, max 50. */
  limit?: number
}

/**
 * Posts visibles par l'utilisateur courant, du plus récent au plus ancien, paginés par
 * curseur (created_at, id).
 * - `communityId` : fil d'un groupe ; `authorId` : posts d'un membre (hors groupes, sauf si
 *   `communityId` est aussi donné) ; sinon fil principal (public + amis, hors groupes),
 *   `onlyFriends` pour les seuls amis (et soi), `category` pour filtrer.
 */
export async function getPosts(opts: GetPostsOptions = {}): Promise<{
  posts: PostView[]
  nextCursor: { before: string; beforeId: string } | null
}> {
  const empty = { posts: [], nextCursor: null }
  const user = await getSessionUser()
  if (!user) return empty

  const limit = clampLimit(opts.limit, POSTS_PAGE_SIZE, POSTS_PAGE_MAX)
  const before = isIsoDate(opts.before) ? opts.before : undefined
  const beforeId = before && isUuid(opts.beforeId) ? opts.beforeId : undefined
  if ((opts.authorId !== undefined && !isUuid(opts.authorId)) || (opts.communityId !== undefined && !isUuid(opts.communityId))) {
    return empty
  }

  const supabase = await createClient()

  // Fil principal (tous ou amis seulement, avec ou sans catégorie) : RPC feed_page,
  // qui filtre la catégorie en base (curseur (created_at, id), posts de groupes exclus).
  if (!opts.authorId && !opts.communityId) {
    const pageSize = Math.min(limit + 1, POSTS_PAGE_MAX)
    const { data, error } = await supabase
      .rpc('feed_page', {
        before,
        before_id: beforeId,
        max: pageSize,
        only_friends: opts.onlyFriends ?? false,
        category: opts.category,
      })
      .select(POST_SELECT)
    if (error) throw new Error(`Lecture du fil impossible : ${error.message}`)
    const rows = (data ?? []) as unknown as PostRow[]
    const hasMore = rows.length > limit || (rows.length === pageSize && pageSize === limit)
    const collected = rows.slice(0, limit)
    const posts = await hydratePosts(supabase, collected, user.id)
    return { posts, nextCursor: nextCursorOf(collected, hasMore) }
  }

  // Requête directe sur posts (RLS can_view_post) : groupe ou membre.
  let query = supabase.from('posts').select(POST_SELECT)
  if (opts.communityId) query = query.eq('community_id', opts.communityId)
  else query = query.is('community_id', null)
  if (opts.authorId) query = query.eq('author_id', opts.authorId)
  if (opts.category) query = query.eq('category', opts.category)
  if (before) query = query.or(cursorFilter(before, beforeId))

  const { data, error } = await query
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(limit + 1)
  if (error) throw new Error(`Lecture des posts impossible : ${error.message}`)

  const rows = (data ?? []) as unknown as PostRow[]
  const hasMore = rows.length > limit
  const page = rows.slice(0, limit)
  return { posts: await hydratePosts(supabase, page, user.id), nextCursor: nextCursorOf(page, hasMore) }
}

/** Un post visible par l'utilisateur courant, ou null (inexistant, supprimé ou invisible). */
export async function getPost(id: string): Promise<PostView | null> {
  if (!isUuid(id)) return null
  const user = await getSessionUser()
  if (!user) return null

  const supabase = await createClient()
  const { data, error } = await supabase.from('posts').select(POST_SELECT).eq('id', id).maybeSingle()
  if (error) throw new Error(`Lecture du post impossible : ${error.message}`)
  if (!data) return null
  const [post] = await hydratePosts(supabase, [data as unknown as PostRow], user.id)
  return post ?? null
}

type ParticipantRow = { created_at: string; user: ProfileRow | ProfileRow[] | null }

/**
 * Personnes qui viennent à une sortie, dans l'ordre d'arrivée (PARTICIPANTS_LIST_MAX au plus).
 * La RLS ne renvoie rien si le post est invisible, et masque les membres bloqués (dans un
 * sens ou dans l'autre) : leur profil n'est pas lisible non plus.
 */
export async function getParticipants(postId: string): Promise<PostParticipant[]> {
  if (!isUuid(postId)) return []
  const user = await getSessionUser()
  if (!user) return []

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('post_participants')
    .select('created_at, user:profiles!post_participants_user_id_fkey ( id, username, display_name, avatar_path )')
    .eq('post_id', postId)
    .order('created_at', { ascending: true })
    .order('user_id', { ascending: true })
    .limit(PARTICIPANTS_LIST_MAX)
  if (error) throw new Error(`Lecture des participants impossible : ${error.message}`)

  return ((data ?? []) as unknown as ParticipantRow[]).flatMap((row) => {
    const person = toAuthor(row.user)
    return person ? [{ ...person, joined_at: row.created_at }] : []
  })
}

type CommentRow = {
  id: string
  post_id: string
  body: string
  created_at: string
  author_id: string
  author: ProfileRow | ProfileRow[] | null
}

/**
 * Commentaires d'un post, du plus ancien au plus récent, paginés par curseur (created_at, id).
 * `postIsMine` : l'utilisateur courant est l'auteur du post (il peut supprimer tous les
 * commentaires) ; s'il n'est pas fourni, il est lu en base.
 */
export async function getComments(
  postId: string,
  opts: { after?: string; afterId?: string; limit?: number; postIsMine?: boolean } = {},
): Promise<CommentPage> {
  const empty: CommentPage = { comments: [], nextCursor: null }
  if (!isUuid(postId)) return empty
  const user = await getSessionUser()
  if (!user) return empty

  const limit = clampLimit(opts.limit, COMMENTS_PAGE_SIZE, COMMENTS_PAGE_MAX)
  const after = isIsoDate(opts.after) ? opts.after : undefined
  const afterId = after && isUuid(opts.afterId) ? opts.afterId : undefined
  const supabase = await createClient()

  let postIsMine = opts.postIsMine
  if (postIsMine === undefined) {
    const { data } = await supabase.from('posts').select('author_id').eq('id', postId).maybeSingle()
    postIsMine = data?.author_id === user.id
  }

  let query = supabase
    .from('comments')
    .select('id, post_id, body, created_at, author_id, author:profiles!comments_author_id_fkey ( id, username, display_name, avatar_path )')
    .eq('post_id', postId)
  if (after) {
    const at = JSON.stringify(after)
    query = query.or(afterId ? `created_at.gt.${at},and(created_at.eq.${at},id.gt.${afterId})` : `created_at.gt.${at}`)
  }
  const { data, error } = await query
    .order('created_at', { ascending: true })
    .order('id', { ascending: true })
    .limit(limit + 1)
  if (error) throw new Error(`Lecture des commentaires impossible : ${error.message}`)

  const rows = (data ?? []) as unknown as CommentRow[]
  const hasMore = rows.length > limit
  const page = rows.slice(0, limit)
  const comments: CommentView[] = page.map((row) => ({
    id: row.id,
    post_id: row.post_id,
    body: row.body,
    created_at: row.created_at,
    author: toAuthor(row.author),
    is_mine: row.author_id === user.id,
    can_delete: row.author_id === user.id || postIsMine === true,
  }))
  const last = page[page.length - 1]
  return { comments, nextCursor: hasMore && last ? { after: last.created_at, afterId: last.id } : null }
}
