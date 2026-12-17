'use server'

import { z } from 'zod'
import { LIMITS } from '@/config/policy'
import { getSessionUser } from '@/lib/auth'
import { fail, ok, type ActionResult } from '@/lib/actions/result'
import { humanizeError, SESSION_EXPIRED_MESSAGE } from '@/lib/errors'
import { getComments, toAuthor } from '@/lib/posts/queries'
import type { CommentPage, CommentView } from '@/lib/posts/types'
import { createClient } from '@/lib/supabase/server'

/*
 * Server Actions des commentaires (propriétaire : agent FIL).
 * Entrée validée par zod, utilisateur revérifié, auteur = session (jamais le client),
 * client serveur de l'utilisateur (RLS : post visible, pas de blocage).
 */

const uuid = z.guid({ message: 'Ce contenu n’existe pas (ou plus).' })

const addSchema = z.object({
  postId: uuid,
  body: z
    .string()
    .transform((value) => value.replace(/\r\n?/g, '\n').trim())
    .pipe(
      z
        .string()
        .min(1, 'Écris ton commentaire avant de l’envoyer.')
        .max(LIMITS.commentBody, `${LIMITS.commentBody} caractères maximum.`),
    ),
})

/** Ajoute un commentaire et le renvoie (pour l'afficher tout de suite). */
export async function addComment(postId: string, body: string): Promise<ActionResult<CommentView>> {
  const parsed = addSchema.safeParse({ postId, body })
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Vérifie ton commentaire.')
  const user = await getSessionUser()
  if (!user) return fail(SESSION_EXPIRED_MESSAGE)

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('comments')
    .insert({ post_id: parsed.data.postId, author_id: user.id, body: parsed.data.body })
    .select('id, post_id, body, created_at, author:profiles!comments_author_id_fkey ( id, username, display_name, avatar_path )')
    .single()
  if (error || !data) {
    if (error?.code === '42501' || error?.message.includes('row-level security')) {
      return fail('Tu ne peux pas commenter ce post (il a peut-être été supprimé).')
    }
    return fail(humanizeError(error))
  }
  return ok({
    id: data.id,
    post_id: data.post_id,
    body: data.body,
    created_at: data.created_at,
    author: toAuthor(data.author),
    is_mine: true,
    can_delete: true,
  })
}

/** Supprime un commentaire (le sien, ou n'importe lequel sous son propre post). */
export async function deleteComment(commentId: string): Promise<ActionResult> {
  const parsed = uuid.safeParse(commentId)
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Commentaire introuvable.')
  const user = await getSessionUser()
  if (!user) return fail(SESSION_EXPIRED_MESSAGE)

  const supabase = await createClient()
  const { data, error } = await supabase.from('comments').delete().eq('id', parsed.data).select('id')
  if (error) return fail(humanizeError(error))
  if (!data || data.length === 0) return fail('Ce commentaire n’existe plus, ou tu ne peux pas le supprimer.')
  return ok()
}

/** Commentaires suivants (ordre chronologique). */
export async function loadMoreComments(
  postId: string,
  cursor: { after: string; afterId: string },
): Promise<ActionResult<CommentPage>> {
  const parsed = z
    .object({
      postId: uuid,
      after: z.string().max(40).refine((v) => !Number.isNaN(Date.parse(v))),
      afterId: uuid,
    })
    .safeParse({ postId, after: cursor?.after, afterId: cursor?.afterId })
  if (!parsed.success) return fail('Impossible de charger la suite. Recharge la page.')
  const user = await getSessionUser()
  if (!user) return fail(SESSION_EXPIRED_MESSAGE)
  try {
    return ok(await getComments(parsed.data.postId, { after: parsed.data.after, afterId: parsed.data.afterId }))
  } catch (error) {
    console.error('[entre-deux] loadMoreComments :', error)
    return fail(humanizeError(error))
  }
}
