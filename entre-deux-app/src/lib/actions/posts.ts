'use server'

import { refresh, revalidatePath } from 'next/cache'
import { z } from 'zod'
import { LIMITS } from '@/config/policy'
import { Constants } from '@/lib/database.types'
import { getSessionUser } from '@/lib/auth'
import { fail, ok, type ActionResult } from '@/lib/actions/result'
import { humanizeError, SESSION_EXPIRED_MESSAGE } from '@/lib/errors'
import { removeIfOrphaned } from '@/lib/media/cleanup'
import { verifyUploadedMediaList } from '@/lib/media/verify'
import { getPosts } from '@/lib/posts/queries'
import type { PostPage } from '@/lib/posts/types'
import { createClient } from '@/lib/supabase/server'

/*
 * Server Actions des posts (propriétaire : agent FIL).
 * Règles : entrée validée par zod, utilisateur revérifié à chaque appel, identifiant
 * d'auteur jamais pris du client, client serveur de l'utilisateur (RLS) uniquement.
 */

const IMAGE_EXTENSIONS = ['jpg', 'png', 'webp', 'gif'] as const
const VIDEO_EXTENSIONS = ['mp4', 'webm', 'mov'] as const
const MEDIA_PATH_RE = /^([0-9a-f-]{36})\/[0-9a-f-]{36}\.(jpg|png|webp|gif|mp4|webm|mov)$/

const uuid = z.guid({ message: 'Identifiant invalide.' })
const category = z.enum(Constants.public.Enums.post_category, { message: 'Choisis une catégorie.' })
const visibility = z.enum(Constants.public.Enums.post_visibility, { message: 'Choisis qui peut voir ton post.' })
const dimension = z.number().int().min(1).max(20000).nullish()

const mediaInput = z.object({
  path: z.string().max(200).regex(MEDIA_PATH_RE, 'Fichier invalide.'),
  kind: z.enum(['image', 'video']),
  width: dimension,
  height: dimension,
})

const createPostSchema = z.object({
  body: z
    .string()
    .max(LIMITS.postBody * 2) // marge avant normalisation ; la vraie limite est vérifiée après
    .transform((value) => value.replace(/\r\n?/g, '\n').trim()),
  category,
  visibility: visibility.default('public'),
  communityId: uuid.nullish(),
  media: z.array(mediaInput).max(LIMITS.postMedia, `${LIMITS.postMedia} médias maximum.`).default([]),
})

export type CreatePostInput = z.input<typeof createPostSchema>

function extensionOf(path: string): string {
  return path.slice(path.lastIndexOf('.') + 1)
}

/** Supprime des fichiers envoyés (uniquement dans le dossier de l'utilisateur). */
async function removeOwnFiles(userId: string, paths: string[]): Promise<void> {
  const own = paths.filter((p) => p.startsWith(`${userId}/`) && MEDIA_PATH_RE.test(p))
  if (own.length === 0) return
  const supabase = await createClient()
  const { error } = await supabase.storage.from('post-media').remove(own)
  if (error) console.error('[entre-deux] Nettoyage des médias impossible :', error.message)
}

/**
 * Publie un post (texte + jusqu'à 4 photos OU 1 vidéo déjà envoyées dans post-media).
 * En cas d'échec, les fichiers déjà envoyés sont supprimés.
 */
export async function createPost(input: CreatePostInput): Promise<ActionResult<{ id: string }>> {
  const user = await getSessionUser()
  const rawPaths = Array.isArray((input as { media?: unknown })?.media)
    ? ((input as { media: Array<{ path?: unknown }> }).media
        .map((m) => (typeof m?.path === 'string' ? m.path : null))
        .filter((p): p is string => p !== null))
    : []
  if (!user) return fail(SESSION_EXPIRED_MESSAGE)

  const parsed = createPostSchema.safeParse(input)
  if (!parsed.success) {
    await removeOwnFiles(user.id, rawPaths)
    const fieldErrors = z.flattenError(parsed.error).fieldErrors
    return fail(parsed.error.issues[0]?.message ?? 'Vérifie ton post.', fieldErrors)
  }
  const { body, media, communityId } = parsed.data
  const paths = media.map((m) => m.path)

  // Garde-fous serveur (indépendants du navigateur).
  const problem = (() => {
    if (body.length > LIMITS.postBody) return `Ton post dépasse ${LIMITS.postBody} caractères.`
    if (body.length === 0 && media.length === 0) return 'Écris quelque chose ou ajoute une photo avant de poster.'
    if (new Set(paths).size !== paths.length) return 'Un même fichier a été ajouté deux fois.'
    for (const m of media) {
      if (!m.path.startsWith(`${user.id}/`)) return 'Un des fichiers ne t’appartient pas.'
      const ext = extensionOf(m.path)
      const expected = (VIDEO_EXTENSIONS as readonly string[]).includes(ext) ? 'video' : 'image'
      if (m.kind !== expected || !([...IMAGE_EXTENSIONS, ...VIDEO_EXTENSIONS] as readonly string[]).includes(ext)) {
        return 'Un des fichiers n’a pas le bon format.'
      }
    }
    const videos = media.filter((m) => m.kind === 'video').length
    if (videos > 0 && media.length > 1) return 'Une vidéo se publie seule, sans photo.'
    return null
  })()
  if (problem) {
    await removeOwnFiles(user.id, paths)
    return fail(problem)
  }

  // Contenu réel des fichiers (Storage se fie au type déclaré par le navigateur) : on lit
  // leurs premiers octets côté serveur ; les fichiers invalides sont supprimés par verify.
  let kinds: Array<'image' | 'video'> = []
  if (paths.length > 0) {
    const check = await verifyUploadedMediaList('post-media', paths, user.id, ['image', 'video'])
    if (!check.ok) return fail(check.error)
    kinds = check.media.map((m) => m.kind)
    const mismatch = kinds.some((kind, i) => kind !== media[i]?.kind)
    const realVideos = kinds.filter((kind) => kind === 'video').length
    if (mismatch || (realVideos > 0 && kinds.length > 1)) {
      await removeOwnFiles(user.id, paths)
      return fail(mismatch ? 'Un des fichiers n’a pas le bon format.' : 'Une vidéo se publie seule, sans photo.')
    }
  }

  const supabase = await createClient()
  const id = crypto.randomUUID()
  const { error: postError } = await supabase.from('posts').insert({
    id,
    author_id: user.id,
    body,
    category: parsed.data.category,
    // Dans un groupe, la visibilité est celle du groupe (contrainte en base).
    visibility: communityId ? 'public' : parsed.data.visibility,
    community_id: communityId ?? null,
  })
  if (postError) {
    await removeOwnFiles(user.id, paths)
    if (communityId && (postError.code === '42501' || postError.message.includes('row-level security'))) {
      return fail('Rejoins ce groupe (ou attends que ta demande soit acceptée) pour y publier.')
    }
    return fail(humanizeError(postError))
  }

  if (media.length > 0) {
    const { error: mediaError } = await supabase.from('post_media').insert(
      media.map((m, position) => ({
        post_id: id,
        owner_id: user.id,
        path: m.path,
        // Type réel détecté côté serveur (jamais celui annoncé par le client).
        kind: kinds[position] ?? m.kind,
        width: m.width ?? null,
        height: m.height ?? null,
        position,
      })),
    )
    if (mediaError) {
      await supabase.from('posts').delete().eq('id', id).eq('author_id', user.id)
      await removeOwnFiles(user.id, paths)
      return fail(humanizeError(mediaError))
    }
  }

  revalidatePath('/fil')
  refresh()
  return ok({ id })
}

/** Supprime un de ses posts (et ses fichiers, sauf s'ils servent de preuve à la modération). */
export async function deletePost(postId: string): Promise<ActionResult> {
  const parsed = uuid.safeParse(postId)
  if (!parsed.success) return fail('Ce post n’existe pas (ou plus).')
  const user = await getSessionUser()
  if (!user) return fail(SESSION_EXPIRED_MESSAGE)

  const supabase = await createClient()
  const { data: media } = await supabase
    .from('post_media')
    .select('path')
    .eq('post_id', parsed.data)
    .eq('owner_id', user.id)

  const { data: deleted, error } = await supabase
    .from('posts')
    .delete()
    .eq('id', parsed.data)
    .select('id')
  if (error) return fail(humanizeError(error))
  if (!deleted || deleted.length === 0) return fail('Ce post n’existe plus, ou tu ne peux pas le supprimer.')

  // Fichiers supprimés seulement s'ils ne servent pas de preuve à un signalement (cf. cleanup.ts).
  await removeIfOrphaned('post-media', user.id, (media ?? []).map((m) => m.path))
  // Pas de revalidation : la liste retire la carte elle-même (pas de retour en haut du fil).
  return ok()
}

/** Ajoute (liked = true) ou retire son like. Idempotent. */
export async function setPostLike(postId: string, liked: boolean): Promise<ActionResult<{ liked: boolean }>> {
  const parsed = z.object({ postId: uuid, liked: z.boolean() }).safeParse({ postId, liked })
  if (!parsed.success) return fail('Ce post n’existe pas (ou plus).')
  const user = await getSessionUser()
  if (!user) return fail(SESSION_EXPIRED_MESSAGE)

  const supabase = await createClient()
  if (parsed.data.liked) {
    const { error } = await supabase
      .from('post_likes')
      .upsert({ post_id: parsed.data.postId, user_id: user.id }, { onConflict: 'post_id,user_id', ignoreDuplicates: true })
    if (error && error.code !== '23505') return fail(humanizeError(error))
  } else {
    const { error } = await supabase
      .from('post_likes')
      .delete()
      .eq('post_id', parsed.data.postId)
      .eq('user_id', user.id)
    if (error) return fail(humanizeError(error))
  }
  return ok({ liked: parsed.data.liked })
}

const sourceSchema = z.object({
  authorId: uuid.optional(),
  communityId: uuid.optional(),
  onlyFriends: z.boolean().optional(),
  category: category.optional(),
})

const cursorSchema = z.object({
  before: z.string().max(40).refine((v) => !Number.isNaN(Date.parse(v)), 'Curseur invalide.'),
  beforeId: uuid,
})

/** Page suivante d'une liste de posts (PostList). */
export async function loadMorePosts(
  source: { authorId?: string; communityId?: string; onlyFriends?: boolean; category?: (typeof Constants.public.Enums.post_category)[number] },
  cursor: { before: string; beforeId: string },
): Promise<ActionResult<PostPage>> {
  const s = sourceSchema.safeParse(source ?? {})
  const c = cursorSchema.safeParse(cursor)
  if (!s.success || !c.success) return fail('Impossible de charger la suite. Recharge la page.')
  const user = await getSessionUser()
  if (!user) return fail(SESSION_EXPIRED_MESSAGE)
  try {
    const page = await getPosts({ ...s.data, before: c.data.before, beforeId: c.data.beforeId })
    return ok(page)
  } catch (error) {
    console.error('[entre-deux] loadMorePosts :', error)
    return fail(humanizeError(error))
  }
}

/** Bloque un membre (depuis le menu d'un post ou d'un commentaire). */
export async function blockAuthor(userId: string): Promise<ActionResult> {
  const parsed = uuid.safeParse(userId)
  if (!parsed.success) return fail('Ce compte n’existe pas (ou plus).')
  const user = await getSessionUser()
  if (!user) return fail(SESSION_EXPIRED_MESSAGE)
  if (parsed.data === user.id) return fail('Tu ne peux pas te bloquer toi-même.')

  const supabase = await createClient()
  const { error } = await supabase.rpc('block_user', { target: parsed.data })
  if (error) return fail(humanizeError(error))
  revalidatePath('/fil')
  refresh()
  return ok()
}
