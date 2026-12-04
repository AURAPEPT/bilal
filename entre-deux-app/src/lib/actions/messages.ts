'use server'

import { z } from 'zod'
import { fail, ok, type ActionResult } from '@/lib/actions/result'
import { getSessionUser } from '@/lib/auth'
import { humanizeError } from '@/lib/errors'
import { createClient } from '@/lib/supabase/server'

/*
 * Server Actions de la messagerie (propriétaire : agent MESSAGES).
 * Chaque action revérifie l'utilisateur (le proxy ne protège pas les POST) et passe par
 * le client serveur de l'utilisateur : la RLS et les RPC security definer s'appliquent.
 */

const uuid = z.string().uuid()

/**
 * Ouvre (ou crée) la conversation 1:1 avec un·e ami·e (RPC get_or_create_dm).
 * Utilisée par la page profil (agent COMPTES) puis `router.push('/messages/' + id)`.
 */
export async function startDirectMessage(otherUserId: string): Promise<ActionResult<{ conversationId: string }>> {
  const parsed = uuid.safeParse(otherUserId)
  if (!parsed.success) return fail('Cette personne est introuvable.')

  const user = await getSessionUser()
  if (!user) return fail(humanizeError('not_authenticated'))
  if (parsed.data === user.id) return fail(humanizeError('invalid_target'))

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('get_or_create_dm', { other_user: parsed.data })
  if (error || !data) return fail(humanizeError(error))
  return ok({ conversationId: data })
}
