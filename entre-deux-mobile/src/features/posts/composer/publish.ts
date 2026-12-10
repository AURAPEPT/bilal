/**
 * Publication d'un post depuis l'appli, mêmes règles que `createPost` du site
 * (src/lib/actions/posts.ts) :
 * 1. texte normalisé, 1 000 caractères au plus, texte OU média obligatoire ;
 * 2. médias : `uploadMedia('post-media', …)` (préparation, envoi, vérification par /api/v1) ;
 * 3. insertion dans `posts` (RLS : auteur = la personne, membre actif du groupe), puis
 *    `post_media` avec les MÊMES chemins (la base refuse un fichier non vérifié : `invalid_media`) ;
 * 4. en cas d'échec : post retiré et fichiers supprimés.
 * Le filtre de contenu de la base refuse un texte interdit : `content_filtered` (hint `posts.body`).
 * Propriétaire : MOBILE-FIL.
 */
import { randomUUID } from 'expo-crypto'
import { removeUploadedMedia, uploadMedia, validateSelection, type PickedMedia, type UploadedMedia } from '@/lib/media'
import { supabase } from '@/lib/supabase'
import { LIMITS } from '@/shared/config/policy'
import { errorCode } from '@/shared/errors'
import type { PostCategory, PostVisibility } from '@/shared/posts/types'
import { normalizeBody } from '../api'
import { UserFacingError } from '../errors'

export type DraftCheck = { ok: true } | { ok: false; field: 'body' | 'media'; message: string }

export const EMPTY_POST_MESSAGE = 'Écris quelque chose ou ajoute une photo avant de poster.'
export const NOT_MEMBER_MESSAGE = 'Rejoins ce groupe (ou attends que ta demande soit acceptée) pour y publier.'

/** Vérifie un brouillon avant tout envoi (fonction pure, testée). */
export function checkDraft(body: string, media: readonly Pick<PickedMedia, 'kind' | 'fileSize' | 'mimeType'>[]): DraftCheck {
  const text = normalizeBody(body)
  if (text.length > LIMITS.postBody) return { ok: false, field: 'body', message: `Ton post dépasse ${LIMITS.postBody} caractères.` }
  if (text.length === 0 && media.length === 0) return { ok: false, field: 'body', message: EMPTY_POST_MESSAGE }
  if (media.length > 0) {
    const problem = validateSelection([...media], 'post-media')
    if (problem) return { ok: false, field: 'media', message: problem }
  }
  return { ok: true }
}

/** Champ à mettre en évidence pour une erreur de publication. */
export function errorField(error: unknown): 'body' | 'media' | null {
  const code = errorCode(error)
  if (code === 'content_filtered') return 'body'
  if (code === 'invalid_media') return 'media'
  return null
}

function isRlsRefusal(error: { code?: string; message?: string }): boolean {
  return error.code === '42501' || (error.message ?? '').includes('row-level security')
}

export type PublishInput = {
  userId: string
  body: string
  category: PostCategory
  visibility: PostVisibility
  communityId: string | null
  media: PickedMedia[]
  onPhase?: (phase: 'uploading' | 'posting') => void
}

export async function publishPost(input: PublishInput): Promise<{ id: string }> {
  const check = checkDraft(input.body, input.media)
  if (!check.ok) throw new UserFacingError(check.message)
  const body = normalizeBody(input.body)

  let uploaded: UploadedMedia[] = []
  if (input.media.length > 0) {
    input.onPhase?.('uploading')
    uploaded = await uploadMedia('post-media', input.media)
  }
  const paths = uploaded.map((media) => media.path)

  input.onPhase?.('posting')
  const id = randomUUID()
  const { error: postError } = await supabase.from('posts').insert({
    id,
    author_id: input.userId,
    body,
    category: input.category,
    // Dans un groupe, la visibilité est celle du groupe (contrainte en base).
    visibility: input.communityId ? 'public' : input.visibility,
    community_id: input.communityId,
  })
  if (postError) {
    await removeUploadedMedia('post-media', paths)
    if (input.communityId && isRlsRefusal(postError)) throw new UserFacingError(NOT_MEMBER_MESSAGE)
    throw postError
  }

  if (uploaded.length > 0) {
    const { error: mediaError } = await supabase.from('post_media').insert(
      uploaded.map((media, position) => ({
        post_id: id,
        owner_id: input.userId,
        path: media.path,
        kind: media.kind,
        width: media.width ?? null,
        height: media.height ?? null,
        position,
      })),
    )
    if (mediaError) {
      await supabase.from('posts').delete().eq('id', id).eq('author_id', input.userId)
      await removeUploadedMedia('post-media', paths)
      throw mediaError
    }
  }
  return { id }
}
