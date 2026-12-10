// Propriétaire : MOBILE-SOCIAL
/**
 * Groupes, comme src/lib/communities/queries.ts et src/lib/actions/communities.ts du site.
 * RLS : les groupes sont lisibles par tout membre connecté ; la liste des membres seulement par
 * les membres actifs. Les écritures sans effet (RLS) sont détectées via `.select()`.
 */
import { avatarUrl } from '@/lib/avatar'
import { queryKeys } from '@/lib/query'
import { supabase } from '@/lib/supabase'
import { LIMITS } from '@/shared/config/policy'
import { APP_ERROR_MESSAGES, errorCode, humanizeError } from '@/shared/errors'
import {
  COMMUNITY_SLUG_PATTERN,
  DISCOVER_PAGE_SIZE,
  MEMBERS_PAGE_SIZE,
  MY_COMMUNITIES_MAX,
  type CommunityMemberView,
  type CommunityMembersPage,
  type CommunityRole,
  type CommunitySummary,
  type CommunityVisibility,
  type MembershipStatus,
} from '@/shared/communities/types'
import type { ActionResult } from '@/features/messages/api'
import { isUuid } from '@/features/messages/realtime'

/** Groupe affiché sur l'appli : résumé du site + avatar du groupe. */
export type Community = CommunitySummary & { avatar_path: string | null }

export const groupKeys = {
  all: queryKeys.communities.all,
  mine: () => queryKeys.communities.list({ scope: 'mine' }),
  discover: (query: string) => queryKeys.communities.list({ scope: 'discover', query }),
  detail: (slug: string) => queryKeys.communities.detail(slug),
  members: (slug: string, status: MembershipStatus) => [...queryKeys.communities.members(slug), status] as const,
} as const

const COMMUNITY_COLUMNS = 'id, slug, name, description, visibility, member_count, created_at, avatar_path'
/** Adresses prises par des écrans de l'appli et du site (/groupes/nouveau…). */
export const RESERVED_SLUGS = new Set(['nouveau', 'new', 'creer', 'admin', 'membres', 'a-propos'])
export const NOT_ALLOWED = 'Tu n’as pas les droits pour faire ça dans ce groupe.'

type CommunityRow = Omit<Community, 'my_status' | 'my_role'>
type MembershipRow = { community_id: string; status: MembershipStatus; role: CommunityRole }

const fail = (error: string, fieldErrors?: Record<string, string>): { ok: false; error: string; fieldErrors?: Record<string, string> } => ({
  ok: false,
  error,
  fieldErrors,
})

export function withMembership(row: CommunityRow, membership: MembershipRow | undefined): Community {
  return { ...row, my_status: membership?.status ?? null, my_role: membership?.status === 'active' ? membership.role : null }
}

export function isCommunitySlug(value: unknown): value is string {
  return typeof value === 'string' && COMMUNITY_SLUG_PATTERN.test(value)
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`)
}

/** Texte d'une ligne sans caractères de contrôle. */
export function singleLine(value: string): string {
  // eslint-disable-next-line no-control-regex
  return value.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim()
}

/** Texte multiligne sans caractères de contrôle (sauf retours à la ligne). */
export function multiLine(value: string): string {
  return (
    value
      .replace(/\r\n?/g, '\n')
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
  )
}

/** Mes groupes (actifs et demandes en attente), du plus récent au plus ancien. */
export async function fetchMyCommunities(userId: string): Promise<Community[]> {
  const { data, error } = await supabase
    .from('community_members')
    .select(`community_id, status, role, community:communities!inner(${COMMUNITY_COLUMNS})`)
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(MY_COMMUNITIES_MAX)
  if (error) throw error
  const rows = (data ?? []) as unknown as (MembershipRow & { community: CommunityRow | null })[]
  return rows.flatMap((row) => (row.community ? [withMembership(row.community, row)] : []))
}

/** Groupes publics à découvrir (recherche par nom), les plus suivis d'abord. */
export async function fetchDiscoverCommunities(userId: string, rawQuery = ''): Promise<Community[]> {
  // eslint-disable-next-line no-control-regex
  const query = rawQuery.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 60)
  let request = supabase.from('communities').select(COMMUNITY_COLUMNS).eq('visibility', 'public')
  if (query) request = request.ilike('name', `%${escapeLike(query)}%`)
  const [{ data, error }, memberships] = await Promise.all([
    request.order('member_count', { ascending: false }).order('created_at', { ascending: false }).limit(DISCOVER_PAGE_SIZE),
    supabase.from('community_members').select('community_id, status, role').eq('user_id', userId).limit(MY_COMMUNITIES_MAX),
  ])
  if (error) throw error
  const mine = new Map(((memberships.data ?? []) as MembershipRow[]).map((m) => [m.community_id, m]))
  return ((data ?? []) as unknown as CommunityRow[]).map((row) => withMembership(row, mine.get(row.id)))
}

/** Un groupe par son adresse, avec ma situation (null s'il n'existe pas). */
export async function fetchCommunity(slug: string, userId: string): Promise<Community | null> {
  if (!isCommunitySlug(slug)) return null
  const { data, error } = await supabase.from('communities').select(COMMUNITY_COLUMNS).eq('slug', slug).maybeSingle()
  if (error) throw error
  if (!data) return null
  const row = data as unknown as CommunityRow
  const { data: membership } = await supabase
    .from('community_members')
    .select('community_id, status, role')
    .eq('community_id', row.id)
    .eq('user_id', userId)
    .maybeSingle()
  return withMembership(row, (membership as MembershipRow | null) ?? undefined)
}

/** Membres actifs (ou demandes) : propriétaire, admins puis membres, par ancienneté. */
export async function fetchCommunityMembers(communityId: string, status: MembershipStatus, offset = 0): Promise<CommunityMembersPage & { nextOffset: number }> {
  if (!isUuid(communityId)) return { members: [], hasMore: false, nextOffset: 0 }
  const { data, error } = await supabase
    .from('community_members')
    .select('user_id, role, status, created_at, profile:profiles(id, username, display_name, avatar_path)')
    .eq('community_id', communityId)
    .eq('status', status)
    .order('role', { ascending: true })
    .order('created_at', { ascending: true })
    .order('user_id', { ascending: true })
    .range(offset, offset + MEMBERS_PAGE_SIZE)
  if (error) throw error
  type Row = Omit<CommunityMemberView, 'profile'> & { profile: { id: string; username: string; display_name: string; avatar_path: string | null } | null }
  const rows = (data ?? []) as unknown as Row[]
  const members = rows.slice(0, MEMBERS_PAGE_SIZE).map((row) => ({
    user_id: row.user_id,
    role: row.role,
    status: row.status,
    created_at: row.created_at,
    profile: row.profile
      ? { id: row.profile.id, username: row.profile.username, display_name: row.profile.display_name, avatar_url: avatarUrl(row.profile.avatar_path) }
      : null,
  }))
  return { members, hasMore: rows.length > MEMBERS_PAGE_SIZE, nextOffset: offset + members.length }
}

/* ---------- Actions ---------- */

export type CreateCommunityInput = { name: string; slug: string; description: string; visibility: CommunityVisibility }
export type FieldErrors = Partial<Record<'name' | 'slug' | 'description', string>>

/** Contrôles locaux du formulaire de création (mêmes règles que le site). */
export function validateCommunityInput(input: CreateCommunityInput): FieldErrors {
  const errors: FieldErrors = {}
  const name = singleLine(input.name)
  if (!name) errors.name = 'Donne un nom à ton groupe.'
  else if (name.length > LIMITS.communityName) errors.name = `${LIMITS.communityName} caractères maximum.`
  const slug = input.slug.trim().toLowerCase()
  if (!COMMUNITY_SLUG_PATTERN.test(slug)) errors.slug = '3 à 40 caractères : lettres minuscules sans accent, chiffres ou tirets.'
  else if (RESERVED_SLUGS.has(slug)) errors.slug = 'Cette adresse est réservée. Essaies-en une autre.'
  if (multiLine(input.description).length > LIMITS.communityDescription) errors.description = `${LIMITS.communityDescription} caractères maximum.`
  return errors
}

/** Crée un groupe (la personne en devient propriétaire). Renvoie son id. */
export async function createCommunity(input: CreateCommunityInput): Promise<ActionResult<string> & { fieldErrors?: FieldErrors }> {
  const errors = validateCommunityInput(input)
  if (Object.keys(errors).length > 0) return fail('Vérifie les champs en rouge.', errors)
  const slug = input.slug.trim().toLowerCase()
  const { data, error } = await supabase.rpc('create_community', {
    slug,
    name: singleLine(input.name),
    description: multiLine(input.description),
    visibility: input.visibility,
  })
  if (error || !data) {
    const message = humanizeError(error)
    if (errorCode(error) === 'slug_taken' || message === APP_ERROR_MESSAGES.slug_taken) return fail(message, { slug: message })
    return fail(message)
  }
  return { ok: true, data }
}

/** Pose (ou retire) l'avatar du groupe (owner/admin ; fichier vérifié de son dossier). */
export async function setCommunityAvatar(communityId: string, avatarPath: string | null): Promise<ActionResult> {
  const { data, error } = await supabase.from('communities').update({ avatar_path: avatarPath }).eq('id', communityId).select('id')
  if (error) return fail(humanizeError(error))
  if (!data || data.length === 0) return fail(NOT_ALLOWED)
  return { ok: true, data: undefined }
}

export async function updateCommunity(input: { communityId: string; name: string; description: string; visibility: CommunityVisibility }): Promise<ActionResult> {
  const name = singleLine(input.name)
  const description = multiLine(input.description)
  if (!name) return fail('Donne un nom à ton groupe.')
  if (name.length > LIMITS.communityName) return fail(`${LIMITS.communityName} caractères maximum.`)
  if (description.length > LIMITS.communityDescription) return fail(`${LIMITS.communityDescription} caractères maximum.`)
  const { data, error } = await supabase
    .from('communities')
    .update({ name, description, visibility: input.visibility })
    .eq('id', input.communityId)
    .select('id')
  if (error) return fail(humanizeError(error))
  if (!data || data.length === 0) return fail(NOT_ALLOWED)
  return { ok: true, data: undefined }
}

export async function deleteCommunity(communityId: string): Promise<ActionResult> {
  const { data, error } = await supabase.from('communities').delete().eq('id', communityId).select('id')
  if (error) return fail(humanizeError(error))
  if (!data || data.length === 0) return fail('Seul·e la ou le propriétaire peut supprimer le groupe.')
  return { ok: true, data: undefined }
}

/** Rejoint un groupe : public → membre ; privé → demande envoyée aux admins. */
export async function joinCommunity(communityId: string): Promise<ActionResult<MembershipStatus>> {
  if (!isUuid(communityId)) return fail(APP_ERROR_MESSAGES.not_found)
  const { data, error } = await supabase.rpc('join_community', { cid: communityId })
  if (error || !data) return fail(humanizeError(error))
  return { ok: true, data }
}

/** Quitte un groupe ou annule sa demande. `deleted` : plus aucun membre, groupe supprimé. */
export async function leaveCommunity(communityId: string, userId: string): Promise<ActionResult<{ deleted: boolean }>> {
  const { data, error } = await supabase.from('community_members').delete().eq('community_id', communityId).eq('user_id', userId).select('user_id')
  if (error) return fail(humanizeError(error))
  if (!data || data.length === 0) return fail('Tu ne fais déjà plus partie de ce groupe.')
  const { data: still } = await supabase.from('communities').select('id').eq('id', communityId).maybeSingle()
  return { ok: true, data: { deleted: !still } }
}

export async function approveMember(communityId: string, userId: string): Promise<ActionResult> {
  const { data, error } = await supabase
    .from('community_members')
    .update({ status: 'active' })
    .eq('community_id', communityId)
    .eq('user_id', userId)
    .eq('status', 'pending')
    .select('user_id')
  if (error) return fail(humanizeError(error))
  if (!data || data.length === 0) return fail('Cette demande n’existe plus (annulée ou déjà traitée).')
  return { ok: true, data: undefined }
}

/** Refuse une demande ou exclut un membre (la base vérifie les droits). */
export async function removeMember(communityId: string, userId: string, viewerId: string): Promise<ActionResult> {
  if (userId === viewerId) return fail('Pour partir, utilise « Quitter le groupe ».')
  const { data, error } = await supabase.from('community_members').delete().eq('community_id', communityId).eq('user_id', userId).select('user_id')
  if (error) return fail(humanizeError(error))
  if (!data || data.length === 0) return fail(NOT_ALLOWED)
  return { ok: true, data: undefined }
}

/** Nomme un·e admin ou retire ce rôle (propriétaire uniquement, vérifié par la base). */
export async function setMemberRole(communityId: string, userId: string, role: 'admin' | 'member', viewerId: string): Promise<ActionResult> {
  if (userId === viewerId) return fail(NOT_ALLOWED)
  const { data, error } = await supabase
    .from('community_members')
    .update({ role })
    .eq('community_id', communityId)
    .eq('user_id', userId)
    .eq('status', 'active')
    .select('user_id')
  if (error) return fail(errorCode(error) === 'forbidden' ? NOT_ALLOWED : humanizeError(error))
  if (!data || data.length === 0) return fail(NOT_ALLOWED)
  return { ok: true, data: undefined }
}

/** Texte de confirmation pour quitter un groupe (comme le site). */
export function leaveDescription(community: Pick<Community, 'my_role' | 'visibility' | 'member_count'>): string {
  if (community.member_count <= 1) return 'Tu es la dernière personne du groupe : il sera supprimé avec ses posts.'
  if (community.my_role === 'owner') return 'Tu es propriétaire : la propriété passera à l’admin le plus ancien (sinon au membre le plus ancien).'
  if (community.visibility === 'private') return 'Tu ne verras plus les posts du groupe. Pour revenir, il faudra refaire une demande.'
  return 'Tu ne pourras plus publier dans ce groupe. Tu pourras le rejoindre à nouveau quand tu veux.'
}

/** Actions possibles sur un membre selon mes droits (comme member-list.tsx du site). */
export function memberPermissions(
  viewer: { role: CommunityRole | null; userId: string },
  member: Pick<CommunityMemberView, 'user_id' | 'role'>,
): { promote: boolean; demote: boolean; exclude: boolean } {
  const self = member.user_id === viewer.userId
  const owner = viewer.role === 'owner'
  const admin = viewer.role === 'admin'
  return {
    promote: owner && !self && member.role === 'member',
    demote: owner && !self && member.role === 'admin',
    exclude: !self && member.role !== 'owner' && (owner || (admin && member.role === 'member')),
  }
}
