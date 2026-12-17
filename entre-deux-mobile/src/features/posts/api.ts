/**
 * Lectures et écritures des posts, « j'aime » et commentaires, directement dans Supabase avec la
 * session de la personne (RLS), comme src/lib/posts/queries.ts et src/lib/actions/{posts,comments}.ts
 * du site (docs/API_V1.md §6 du site : tout ce que la RLS couvre passe en direct).
 *
 * - Fil principal : RPC `feed_page` (curseur (created_at, id), posts de groupes exclus, catégorie
 *   filtrée en base), comme le site. Groupe et profil : requête directe sur `posts`.
 * - Pas de N+1 : auteur, médias et groupe embarqués ; « j'aime » et participations aux sorties
 *   (« Je viens », migration 9) de la personne lus en une requête chacun ; médias privés signés
 *   par lot (1 h), comme le site.
 * - Les erreurs Supabase sont relancées telles quelles : `humanizeError()` les traduit à l'écran.
 * Propriétaire : MOBILE-FIL.
 */
import { avatarUrl } from '@/lib/avatar'
import { supabase } from '@/lib/supabase'
import type { Enums } from '@/shared/database.types'
import {
  COMMENTS_PAGE_SIZE,
  PARTICIPANTS_LIST_MAX,
  POSTS_PAGE_MAX,
  POSTS_PAGE_SIZE,
  type CommentCursor,
  type CommentPage,
  type CommentView,
  type PostAuthor,
  type PostCursor,
  type PostMediaView,
  type PostPage,
  type PostParticipant,
  type PostView,
} from '@/shared/posts/types'
import { UserFacingError } from './errors'
import type { PostScope } from './keys'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value)
}

/** Durée de validité des URL signées des médias (comme le site : 1 h). */
export const SIGNED_URL_TTL_SECONDS = 60 * 60

/** Colonnes lues pour un post (mêmes que POST_SELECT du site). */
export const POST_SELECT = `
  id, body, category, visibility, community_id, created_at, edited_at, like_count, comment_count, participant_count, author_id,
  author:profiles!posts_author_id_fkey ( id, username, display_name, avatar_path ),
  post_media ( id, path, kind, width, height, position ),
  community:communities!posts_community_id_fkey ( id, slug, name )
`

const AUTHOR_SELECT = 'id, username, display_name, avatar_path'

export type ProfileRow = { id: string; username: string; display_name: string; avatar_path: string | null }

type CommunityRow = { id: string; slug: string; name: string }

export type PostRow = {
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
  post_media: {
    id: string
    path: string
    kind: Enums<'media_kind'>
    width: number | null
    height: number | null
    position: number
  }[] | null
  community: CommunityRow | CommunityRow[] | null
}

export type CommentRow = {
  id: string
  post_id: string
  body: string
  created_at: string
  author_id: string
  author: ProfileRow | ProfileRow[] | null
}

function one<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null
  return value ?? null
}

/* ---------- Transformations pures (testées) ---------- */

export function toAuthor(row: ProfileRow | ProfileRow[] | null | undefined): PostAuthor {
  const profile = one(row)
  if (!profile) return null
  return { id: profile.id, username: profile.username, display_name: profile.display_name, avatar_url: avatarUrl(profile.avatar_path) }
}

/** Ligne `posts` → PostView. Un média sans URL signée (refusé, supprimé) est ignoré. */
export function toPostView(
  row: PostRow,
  context: {
    liked: ReadonlySet<string>
    urls: Readonly<Record<string, string>>
    viewerId: string
    /** Sorties auxquelles la personne a dit « Je viens » (vide par défaut). */
    participating?: ReadonlySet<string>
  },
): PostView {
  const media: PostMediaView[] = [...(row.post_media ?? [])]
    .sort((a, b) => a.position - b.position)
    .flatMap((m) => {
      const url = context.urls[m.path]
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
    liked_by_me: context.liked.has(row.id),
    participant_count: row.participant_count,
    is_participating: context.participating?.has(row.id) ?? false,
    is_mine: row.author_id === context.viewerId,
    community: community ? { id: community.id, slug: community.slug, name: community.name } : null,
  }
}

export function toCommentView(row: CommentRow, viewerId: string, postIsMine: boolean): CommentView {
  return {
    id: row.id,
    post_id: row.post_id,
    body: row.body,
    created_at: row.created_at,
    author: toAuthor(row.author),
    is_mine: row.author_id === viewerId,
    can_delete: row.author_id === viewerId || postIsMine,
  }
}

/** Filtre PostgREST « strictement avant le curseur (created_at, id) » (comme le site). */
export function beforeCursorFilter(cursor: PostCursor): string {
  const at = JSON.stringify(cursor.before) // guillemets : la date contient « : » et « + »
  return `created_at.lt.${at},and(created_at.eq.${at},id.lt.${cursor.beforeId})`
}

/** Filtre PostgREST « strictement après le curseur (created_at, id) » (commentaires). */
export function afterCursorFilter(cursor: CommentCursor): string {
  const at = JSON.stringify(cursor.after)
  return `created_at.gt.${at},and(created_at.eq.${at},id.gt.${cursor.afterId})`
}

export function nextPostCursor(rows: readonly { created_at: string; id: string }[], hasMore: boolean): PostCursor | null {
  const last = rows[rows.length - 1]
  return hasMore && last ? { before: last.created_at, beforeId: last.id } : null
}

/** Normalise un texte saisi comme le site (retours à la ligne, espaces autour). */
export function normalizeBody(value: string): string {
  return value.replace(/\r\n?/g, '\n').trim()
}

/* ---------- Lectures ---------- */

/** URL signées (1 h) d'un lot de chemins `post-media` : { chemin: url }. Un chemin refusé est absent. */
export async function signPostMedia(paths: readonly string[]): Promise<Record<string, string>> {
  const unique = [...new Set(paths.filter((path) => path.length > 0))]
  if (unique.length === 0) return {}
  const { data, error } = await supabase.storage.from('post-media').createSignedUrls(unique, SIGNED_URL_TTL_SECONDS)
  if (error || !data) return {}
  const urls: Record<string, string> = {}
  for (const item of data) {
    if (item.path && item.signedUrl && !item.error) urls[item.path] = item.signedUrl
  }
  return urls
}

async function hydratePosts(rows: PostRow[], viewerId: string): Promise<PostView[]> {
  if (rows.length === 0) return []
  const ids = rows.map((row) => row.id)
  const outingIds = rows.filter((row) => row.category === 'sortie').map((row) => row.id)
  const paths = rows.flatMap((row) => (row.post_media ?? []).map((media) => media.path))
  const [likes, participations, urls] = await Promise.all([
    supabase.from('post_likes').select('post_id').eq('user_id', viewerId).in('post_id', ids),
    outingIds.length > 0
      ? supabase.from('post_participants').select('post_id').eq('user_id', viewerId).in('post_id', outingIds)
      : Promise.resolve({ data: [] as { post_id: string }[], error: null }),
    signPostMedia(paths),
  ])
  // Lecture impossible : on affiche quand même les posts (cœurs vides, « Je viens » non coché), comme le site.
  const liked = new Set((likes.data ?? []).map((like) => like.post_id))
  const participating = new Set((participations.data ?? []).map((row) => row.post_id))
  return rows.map((row) => toPostView(row, { liked, urls, viewerId, participating }))
}

/** Une page de posts visibles, du plus récent au plus ancien. */
export async function fetchPostPage(scope: PostScope, cursor: PostCursor | null, viewerId: string, limit = POSTS_PAGE_SIZE): Promise<PostPage> {
  if (scope.kind === 'feed') {
    const pageSize = Math.min(limit + 1, POSTS_PAGE_MAX)
    const { data, error } = await supabase
      .rpc('feed_page', {
        before: cursor?.before,
        before_id: cursor?.beforeId,
        max: pageSize,
        only_friends: false,
        category: scope.category,
      })
      .select(POST_SELECT)
    if (error) throw error
    const rows = (data ?? []) as unknown as PostRow[]
    const hasMore = rows.length > limit || (rows.length === pageSize && pageSize === limit)
    const page = rows.slice(0, limit)
    return { posts: await hydratePosts(page, viewerId), nextCursor: nextPostCursor(page, hasMore) }
  }

  let query = supabase.from('posts').select(POST_SELECT)
  if (scope.kind === 'community') query = query.eq('community_id', scope.communityId)
  else query = query.is('community_id', null).eq('author_id', scope.authorId)
  if (cursor) query = query.or(beforeCursorFilter(cursor))
  const { data, error } = await query
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(limit + 1)
  if (error) throw error
  const rows = (data ?? []) as unknown as PostRow[]
  const hasMore = rows.length > limit
  const page = rows.slice(0, limit)
  return { posts: await hydratePosts(page, viewerId), nextCursor: nextPostCursor(page, hasMore) }
}

/** Un post visible, ou null (inexistant, supprimé ou invisible). */
export async function fetchPost(postId: string, viewerId: string): Promise<PostView | null> {
  if (!isUuid(postId)) return null
  const { data, error } = await supabase.from('posts').select(POST_SELECT).eq('id', postId).maybeSingle()
  if (error) throw error
  if (!data) return null
  const [post] = await hydratePosts([data as unknown as PostRow], viewerId)
  return post ?? null
}

/** Commentaires d'un post, du plus ancien au plus récent. */
export async function fetchCommentPage(
  postId: string,
  cursor: CommentCursor | null,
  viewerId: string,
  postIsMine: boolean,
  limit = COMMENTS_PAGE_SIZE,
): Promise<CommentPage> {
  let query = supabase
    .from('comments')
    .select(`id, post_id, body, created_at, author_id, author:profiles!comments_author_id_fkey ( ${AUTHOR_SELECT} )`)
    .eq('post_id', postId)
  if (cursor) query = query.or(afterCursorFilter(cursor))
  const { data, error } = await query
    .order('created_at', { ascending: true })
    .order('id', { ascending: true })
    .limit(limit + 1)
  if (error) throw error
  const rows = (data ?? []) as unknown as CommentRow[]
  const hasMore = rows.length > limit
  const page = rows.slice(0, limit)
  const last = page[page.length - 1]
  return {
    comments: page.map((row) => toCommentView(row, viewerId, postIsMine)),
    nextCursor: hasMore && last ? { after: last.created_at, afterId: last.id } : null,
  }
}

/* ---------- Écritures ---------- */

/** Ajoute (true) ou retire (false) son « j'aime ». Idempotent, comme `setPostLike` du site. */
export async function setPostLike(postId: string, userId: string, liked: boolean): Promise<void> {
  if (liked) {
    const { error } = await supabase
      .from('post_likes')
      .upsert({ post_id: postId, user_id: userId }, { onConflict: 'post_id,user_id', ignoreDuplicates: true })
    if (error && error.code !== '23505') throw error
    return
  }
  const { error } = await supabase.from('post_likes').delete().eq('post_id', postId).eq('user_id', userId)
  if (error) throw error
}

/**
 * Dit « Je viens » (true) ou « Je ne viens plus » (false) à une sortie. Idempotent, comme
 * `setParticipation` du site (src/lib/actions/participants.ts). La RLS refuse sa propre sortie,
 * une sortie invisible et un compte suspendu ; la base limite le rythme (`rate_limited`).
 */
export async function setParticipation(postId: string, userId: string, participating: boolean): Promise<void> {
  if (participating) {
    const { error } = await supabase
      .from('post_participants')
      .upsert({ post_id: postId, user_id: userId }, { onConflict: 'post_id,user_id', ignoreDuplicates: true })
    if (error && error.code !== '23505') throw error
    return
  }
  const { error } = await supabase.from('post_participants').delete().eq('post_id', postId).eq('user_id', userId)
  if (error) throw error
}

export type ParticipantRow = { created_at: string; user: ProfileRow | ProfileRow[] | null }

/** Lignes `post_participants` → PostParticipant (profils masqués par la RLS ignorés). */
export function toParticipants(rows: readonly ParticipantRow[]): PostParticipant[] {
  return rows.flatMap((row) => {
    const person = toAuthor(row.user)
    return person ? [{ ...person, joined_at: row.created_at }] : []
  })
}

/**
 * Personnes qui viennent à une sortie, dans l'ordre d'arrivée (PARTICIPANTS_LIST_MAX au plus),
 * comme `getParticipants` du site. La RLS masque les membres bloqués dans un sens ou l'autre.
 */
export async function fetchParticipants(postId: string): Promise<PostParticipant[]> {
  if (!isUuid(postId)) return []
  const { data, error } = await supabase
    .from('post_participants')
    .select(`created_at, user:profiles!post_participants_user_id_fkey ( ${AUTHOR_SELECT} )`)
    .eq('post_id', postId)
    .order('created_at', { ascending: true })
    .order('user_id', { ascending: true })
    .limit(PARTICIPANTS_LIST_MAX)
  if (error) throw error
  return toParticipants((data ?? []) as unknown as ParticipantRow[])
}

/** Message quand la suppression ne touche aucune ligne (déjà supprimé, ou pas le sien). */
export const DELETE_POST_NOTHING = 'Ce post n’existe plus, ou tu ne peux pas le supprimer.'
export const DELETE_COMMENT_NOTHING = 'Ce commentaire n’existe plus, ou tu ne peux pas le supprimer.'

/**
 * Supprime un de ses posts (RLS). Les fichiers devenus orphelins sont purgés par la tâche
 * quotidienne du site (docs/API_V1.md §6 du site).
 */
export async function deletePost(postId: string): Promise<void> {
  const { data, error } = await supabase.from('posts').delete().eq('id', postId).select('id')
  if (error) throw error
  if (!data || data.length === 0) throw new UserFacingError(DELETE_POST_NOTHING)
}

/** Ajoute un commentaire et le renvoie (pour l'afficher tout de suite). */
export async function addComment(postId: string, userId: string, body: string): Promise<CommentView> {
  const { data, error } = await supabase
    .from('comments')
    .insert({ post_id: postId, author_id: userId, body: normalizeBody(body) })
    .select(`id, post_id, body, created_at, author_id, author:profiles!comments_author_id_fkey ( ${AUTHOR_SELECT} )`)
    .single()
  if (error) throw error
  return toCommentView(data as unknown as CommentRow, userId, true)
}

/** Supprime un commentaire (le sien, ou n'importe lequel sous son propre post). */
export async function deleteComment(commentId: string): Promise<void> {
  const { data, error } = await supabase.from('comments').delete().eq('id', commentId).select('id')
  if (error) throw error
  if (!data || data.length === 0) throw new UserFacingError(DELETE_COMMENT_NOTHING)
}
