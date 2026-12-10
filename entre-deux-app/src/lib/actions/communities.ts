'use server'

import { refresh } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { LIMITS } from '@/config/policy'
import { fail, ok, type ActionResult } from '@/lib/actions/result'
import { getSessionUser } from '@/lib/auth'
import { listCommunityMembers } from '@/lib/communities/queries'
import {
  COMMUNITY_SLUG_PATTERN,
  MEMBERS_PAGE_SIZE,
  type CommunityMembersPage,
  type MembershipStatus,
} from '@/lib/communities/types'
import { APP_ERROR_MESSAGES, errorCode, humanizeError, SESSION_EXPIRED_MESSAGE } from '@/lib/errors'
import { createClient } from '@/lib/supabase/server'

/*
 * Server Actions des groupes (propriétaire : agent MESSAGES).
 * - Chaque action revérifie l'utilisateur et valide ses entrées (zod).
 * - Client serveur de l'utilisateur uniquement : RLS + triggers (transitions de rôle,
 *   transfert de propriété, suppression du groupe vide) font foi.
 * - Les écritures sans effet (RLS) sont détectées via `.select()` et refusées.
 */

const uuid = z.string().uuid()
const NOT_ALLOWED = 'Tu n’as pas les droits pour faire ça dans ce groupe.'

/** Texte d'une ligne sans caractères de contrôle. */
function singleLine(value: string): string {
  return value.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim()
}

/** Texte multiligne sans caractères de contrôle (sauf retours à la ligne). */
function multiLine(value: string): string {
  return value
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

const nameSchema = z
  .string()
  .transform(singleLine)
  .refine((v) => v.length >= 1, 'Donne un nom à ton groupe.')
  .refine((v) => v.length <= LIMITS.communityName, `${LIMITS.communityName} caractères maximum.`)

const descriptionSchema = z
  .string()
  .transform(multiLine)
  .refine((v) => v.length <= LIMITS.communityDescription, `${LIMITS.communityDescription} caractères maximum.`)

const visibilitySchema = z.enum(['public', 'private'])

/** Adresses prises par des pages de l'app (/groupes/nouveau…). */
const RESERVED_SLUGS = new Set(['nouveau', 'new', 'creer', 'admin', 'membres', 'a-propos'])

const createSchema = z.object({
  name: nameSchema,
  slug: z
    .string()
    .transform((v) => v.trim().toLowerCase())
    .refine((v) => COMMUNITY_SLUG_PATTERN.test(v), '3 à 40 caractères : lettres minuscules sans accent, chiffres ou tirets.')
    .refine((v) => !RESERVED_SLUGS.has(v), 'Cette adresse est réservée. Essaies-en une autre.'),
  description: descriptionSchema,
  visibility: visibilitySchema,
})

export type CreateCommunityInput = z.input<typeof createSchema>

/**
 * Crée un groupe (RPC create_community : la personne en devient propriétaire), puis
 * redirige vers sa page. Erreurs par champ (adresse prise…) dans `fieldErrors`.
 */
export async function createCommunity(input: CreateCommunityInput): Promise<ActionResult<never>> {
  const parsed = createSchema.safeParse(input)
  if (!parsed.success) {
    const fieldErrors: Record<string, string[]> = {}
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? 'form')
      fieldErrors[key] = [...(fieldErrors[key] ?? []), issue.message]
    }
    return fail('Vérifie les champs en rouge.', fieldErrors)
  }
  const user = await getSessionUser()
  if (!user) return fail(SESSION_EXPIRED_MESSAGE)

  const { name, slug, description, visibility } = parsed.data
  const supabase = await createClient()
  const { error } = await supabase.rpc('create_community', { slug, name, description, visibility })
  if (error) {
    const message = humanizeError(error)
    if (errorCode(error) === 'slug_taken' || message === APP_ERROR_MESSAGES.slug_taken) {
      return fail(message, { slug: [message] })
    }
    return fail(message)
  }
  redirect(`/groupes/${slug}`)
}

/** Rejoint un groupe : public → membre ; privé → demande envoyée aux admins. */
export async function joinCommunity(communityId: string): Promise<ActionResult<{ status: MembershipStatus }>> {
  const id = uuid.safeParse(communityId)
  if (!id.success) return fail(APP_ERROR_MESSAGES.not_found)
  const user = await getSessionUser()
  if (!user) return fail(SESSION_EXPIRED_MESSAGE)

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('join_community', { cid: id.data })
  if (error || !data) return fail(humanizeError(error))
  refresh()
  return ok({ status: data })
}

/**
 * Quitte un groupe ou annule sa demande. Dernier·e propriétaire : la base transfère la
 * propriété (admin le plus ancien, sinon membre le plus ancien) ; plus aucun membre
 * actif : le groupe est supprimé (`deleted`).
 */
export async function leaveCommunity(communityId: string): Promise<ActionResult<{ deleted: boolean }>> {
  const id = uuid.safeParse(communityId)
  if (!id.success) return fail(APP_ERROR_MESSAGES.not_found)
  const user = await getSessionUser()
  if (!user) return fail(SESSION_EXPIRED_MESSAGE)

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('community_members')
    .delete()
    .eq('community_id', id.data)
    .eq('user_id', user.id)
    .select('user_id')
  if (error) return fail(humanizeError(error))
  if (!data || data.length === 0) return fail('Tu ne fais déjà plus partie de ce groupe.')

  const { data: still } = await supabase.from('communities').select('id').eq('id', id.data).maybeSingle()
  refresh()
  return ok({ deleted: !still })
}

const memberTarget = z.object({ communityId: uuid, userId: uuid })

/** Accepte une demande (owner/admin). */
export async function approveMember(communityId: string, userId: string): Promise<ActionResult> {
  const parsed = memberTarget.safeParse({ communityId, userId })
  if (!parsed.success) return fail(APP_ERROR_MESSAGES.not_found)
  const user = await getSessionUser()
  if (!user) return fail(SESSION_EXPIRED_MESSAGE)

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('community_members')
    .update({ status: 'active' })
    .eq('community_id', parsed.data.communityId)
    .eq('user_id', parsed.data.userId)
    .eq('status', 'pending')
    .select('user_id')
  if (error) return fail(humanizeError(error))
  if (!data || data.length === 0) return fail('Cette demande n’existe plus (annulée ou déjà traitée).')
  refresh()
  return ok()
}

/**
 * Refuse une demande ou exclut un membre. La base autorise : le propriétaire pour tout
 * le monde, un·e admin pour les membres simples (et les demandes).
 */
export async function removeMember(communityId: string, userId: string): Promise<ActionResult> {
  const parsed = memberTarget.safeParse({ communityId, userId })
  if (!parsed.success) return fail(APP_ERROR_MESSAGES.not_found)
  const user = await getSessionUser()
  if (!user) return fail(SESSION_EXPIRED_MESSAGE)
  if (parsed.data.userId === user.id) return fail('Pour partir, utilise « Quitter le groupe ».')

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('community_members')
    .delete()
    .eq('community_id', parsed.data.communityId)
    .eq('user_id', parsed.data.userId)
    .select('user_id')
  if (error) return fail(humanizeError(error))
  if (!data || data.length === 0) return fail(NOT_ALLOWED)
  refresh()
  return ok()
}

/** Nomme un·e admin ou retire ce rôle (propriétaire uniquement, vérifié par la base). */
export async function setMemberRole(communityId: string, userId: string, role: 'admin' | 'member'): Promise<ActionResult> {
  const parsed = memberTarget.extend({ role: z.enum(['admin', 'member']) }).safeParse({ communityId, userId, role })
  if (!parsed.success) return fail(APP_ERROR_MESSAGES.not_found)
  const user = await getSessionUser()
  if (!user) return fail(SESSION_EXPIRED_MESSAGE)
  if (parsed.data.userId === user.id) return fail(NOT_ALLOWED)

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('community_members')
    .update({ role: parsed.data.role })
    .eq('community_id', parsed.data.communityId)
    .eq('user_id', parsed.data.userId)
    .eq('status', 'active')
    .select('user_id')
  if (error) return fail(errorCode(error) === 'forbidden' ? NOT_ALLOWED : humanizeError(error))
  if (!data || data.length === 0) return fail(NOT_ALLOWED)
  refresh()
  return ok()
}

const updateSchema = z.object({
  communityId: uuid,
  name: nameSchema,
  description: descriptionSchema,
  visibility: visibilitySchema,
})

export type UpdateCommunityInput = z.input<typeof updateSchema>

/**
 * Modifie le nom, la description ou la visibilité (owner/admin). Passer en public
 * accepte automatiquement les demandes en attente (base).
 */
export async function updateCommunity(input: UpdateCommunityInput): Promise<ActionResult> {
  const parsed = updateSchema.safeParse(input)
  if (!parsed.success) {
    const fieldErrors: Record<string, string[]> = {}
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? 'form')
      fieldErrors[key] = [...(fieldErrors[key] ?? []), issue.message]
    }
    return fail('Vérifie les champs en rouge.', fieldErrors)
  }
  const user = await getSessionUser()
  if (!user) return fail(SESSION_EXPIRED_MESSAGE)

  const { communityId, name, description, visibility } = parsed.data
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('communities')
    .update({ name, description, visibility })
    .eq('id', communityId)
    .select('id')
  if (error) return fail(humanizeError(error))
  if (!data || data.length === 0) return fail(NOT_ALLOWED)
  refresh()
  return ok()
}

/** Supprime le groupe et ses posts (propriétaire uniquement), puis retour à /groupes. */
export async function deleteCommunity(communityId: string): Promise<ActionResult<never>> {
  const id = uuid.safeParse(communityId)
  if (!id.success) return fail(APP_ERROR_MESSAGES.not_found)
  const user = await getSessionUser()
  if (!user) return fail(SESSION_EXPIRED_MESSAGE)

  const supabase = await createClient()
  const { data, error } = await supabase.from('communities').delete().eq('id', id.data).select('id')
  if (error) return fail(humanizeError(error))
  if (!data || data.length === 0) return fail('Seul·e la ou le propriétaire peut supprimer le groupe.')
  redirect('/groupes')
}

/** Page suivante des membres (ou des demandes) d'un groupe. */
export async function loadCommunityMembers(
  communityId: string,
  status: MembershipStatus,
  offset: number,
): Promise<ActionResult<CommunityMembersPage>> {
  const parsed = z
    .object({ communityId: uuid, status: z.enum(['active', 'pending']), offset: z.number().int().min(0).max(10_000) })
    .safeParse({ communityId, status, offset })
  if (!parsed.success) return fail('Impossible de charger ces membres.')
  const user = await getSessionUser()
  if (!user) return fail(SESSION_EXPIRED_MESSAGE)
  try {
    return ok(
      await listCommunityMembers(parsed.data.communityId, {
        status: parsed.data.status,
        offset: parsed.data.offset,
        limit: MEMBERS_PAGE_SIZE,
      }),
    )
  } catch (error) {
    return fail(humanizeError(error))
  }
}
