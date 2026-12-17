'use server'

import { refresh } from 'next/cache'
import { z } from 'zod'
import { fail, ok, type ActionResult } from '@/lib/actions/result'
import { getSessionUser } from '@/lib/auth'
import { humanizeError } from '@/lib/errors'
import { createClient } from '@/lib/supabase/server'

/*
 * Server Actions des amis et des blocages (propriétaire : agent COMPTES).
 * - L'identifiant reçu est toujours celui de l'AUTRE membre (ou d'une demande) : l'auteur
 *   de l'action est l'utilisateur de la session, jamais un identifiant venu du client.
 * - Client serveur de l'utilisateur : la RLS et les triggers (déjà amis, demande en
 *   attente, blocage, limites de débit) s'appliquent.
 * - Bloquer : utiliser `blockAuthor` (src/lib/actions/posts.ts, agent FIL), seule
 *   implémentation du blocage ; le déblocage est ici.
 */

const uuid = z.uuid()

type Context =
  | { ok: false; error: string }
  | { ok: true; userId: string; targetId: string; supabase: Awaited<ReturnType<typeof createClient>> }

/** Valide l'identifiant de l'autre membre et revérifie la session. */
async function withTarget(targetId: unknown): Promise<Context> {
  const parsed = uuid.safeParse(targetId)
  if (!parsed.success) return { ok: false, error: 'Ce compte n’existe pas (ou plus).' }
  const user = await getSessionUser()
  if (!user) return { ok: false, error: humanizeError('not_authenticated') }
  if (parsed.data === user.id) return { ok: false, error: humanizeError('invalid_target') }
  return { ok: true, userId: user.id, targetId: parsed.data, supabase: await createClient() }
}

/** Filtre PostgREST « la paire {a, b} dans un sens ou dans l'autre » (uuid validés). */
function pairFilter(a: string, b: string): string {
  return `and(requester_id.eq.${a},addressee_id.eq.${b}),and(requester_id.eq.${b},addressee_id.eq.${a})`
}

/** « Ajouter » : envoie une demande d'ami. */
export async function sendFriendRequest(userId: string): Promise<ActionResult> {
  const ctx = await withTarget(userId)
  if (!ctx.ok) return fail(ctx.error)
  try {
    const { error } = await ctx.supabase.from('friendships').insert({ requester_id: ctx.userId, addressee_id: ctx.targetId })
    // Refus de la RLS (blocage dans un sens ou dans l'autre, compte non accessible) : message
    // neutre, qui ne dit pas qui a bloqué qui.
    if (error?.code === '42501') return fail('Impossible d’envoyer une demande d’ami à ce compte.')
    if (error) return fail(humanizeError(error))
  } catch (error) {
    return fail(humanizeError(error))
  }
  refresh()
  return ok()
}

/** Annule une demande envoyée (encore en attente). */
export async function cancelFriendRequest(userId: string): Promise<ActionResult> {
  const ctx = await withTarget(userId)
  if (!ctx.ok) return fail(ctx.error)
  try {
    const { error } = await ctx.supabase
      .from('friendships')
      .delete()
      .eq('requester_id', ctx.userId)
      .eq('addressee_id', ctx.targetId)
      .eq('status', 'pending')
    if (error) return fail(humanizeError(error))
  } catch (error) {
    return fail(humanizeError(error))
  }
  refresh()
  return ok()
}

/** Retire un·e ami·e (l'autre personne n'est pas prévenue). */
export async function removeFriend(userId: string): Promise<ActionResult> {
  const ctx = await withTarget(userId)
  if (!ctx.ok) return fail(ctx.error)
  try {
    const { error } = await ctx.supabase
      .from('friendships')
      .delete()
      .eq('status', 'accepted')
      .or(pairFilter(ctx.userId, ctx.targetId))
    if (error) return fail(humanizeError(error))
  } catch (error) {
    return fail(humanizeError(error))
  }
  refresh()
  return ok()
}

/** Accepte ou refuse une demande reçue (refuser la supprime, sans prévenir). */
export async function respondToFriendRequest(requestId: string, accept: boolean): Promise<ActionResult> {
  const parsed = z.object({ requestId: uuid, accept: z.boolean() }).safeParse({ requestId, accept })
  if (!parsed.success) return fail('Cette demande n’existe plus.')
  const user = await getSessionUser()
  if (!user) return fail(humanizeError('not_authenticated'))
  try {
    const supabase = await createClient()
    const { error } = await supabase.rpc('respond_friend_request', {
      request: parsed.data.requestId,
      accept: parsed.data.accept,
    })
    if (error) return fail(humanizeError(error))
  } catch (error) {
    return fail(humanizeError(error))
  }
  refresh()
  return ok()
}

/** Débloque un membre (depuis Paramètres → Membres bloqués). */
export async function unblockUser(userId: string): Promise<ActionResult> {
  const ctx = await withTarget(userId)
  if (!ctx.ok) return fail(ctx.error)
  try {
    const { error } = await ctx.supabase.rpc('unblock_user', { target: ctx.targetId })
    if (error) return fail(humanizeError(error))
  } catch (error) {
    return fail(humanizeError(error))
  }
  refresh()
  return ok()
}
