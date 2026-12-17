'use server'

import { z } from 'zod'
import { getSessionUser } from '@/lib/auth'
import { fail, ok, type ActionResult } from '@/lib/actions/result'
import { humanizeError, SESSION_EXPIRED_MESSAGE } from '@/lib/errors'
import { createClient } from '@/lib/supabase/server'

/*
 * Sorties : « Je viens » (migration 9, table post_participants).
 * Mêmes règles que les likes (src/lib/actions/posts.ts) : entrée validée par zod, utilisateur
 * revérifié, client serveur de l'utilisateur (RLS : sortie visible, pas la sienne, membre
 * actif, pas de blocage ; limite anti-spam en base → `rate_limited`).
 */

const inputSchema = z.object({ postId: z.guid(), participating: z.boolean() })

/**
 * Dit « Je viens » (`participating: true`) ou « Je ne viens plus » à une sortie. Idempotent :
 * on envoie l'état voulu. Renvoie le nombre exact de participants après coup (null s'il n'a
 * pas pu être relu).
 */
export async function setParticipation(
  postId: string,
  participating: boolean,
): Promise<ActionResult<{ participating: boolean; participantCount: number | null }>> {
  const parsed = inputSchema.safeParse({ postId, participating })
  if (!parsed.success) return fail('Cette sortie n’existe pas (ou plus).')
  const user = await getSessionUser()
  if (!user) return fail(SESSION_EXPIRED_MESSAGE)

  const supabase = await createClient()
  if (parsed.data.participating) {
    const { error } = await supabase
      .from('post_participants')
      .upsert({ post_id: parsed.data.postId, user_id: user.id }, { onConflict: 'post_id,user_id', ignoreDuplicates: true })
    if (error && error.code !== '23505') return fail(humanizeError(error))
  } else {
    const { error } = await supabase
      .from('post_participants')
      .delete()
      .eq('post_id', parsed.data.postId)
      .eq('user_id', user.id)
    if (error) return fail(humanizeError(error))
  }

  const { data } = await supabase.from('posts').select('participant_count').eq('id', parsed.data.postId).maybeSingle()
  return ok({ participating: parsed.data.participating, participantCount: data?.participant_count ?? null })
}
