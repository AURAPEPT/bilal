// Propriétaire : MOBILE-SOCIAL
/**
 * Accès aux données de la messagerie, portés du site (src/lib/messages/queries.ts et
 * src/lib/actions/messages.ts). Client Supabase de la personne : la RLS limite tout aux
 * conversations dont elle est membre et masque les messages des comptes bloqués.
 *
 * Les fonctions de lecture lèvent l'erreur Supabase (TanStack Query l'affiche via
 * `humanizeError`) ; les actions renvoient `{ ok, error }` avec un message prêt à afficher.
 */
import { avatarUrl } from '@/lib/avatar'
import { supabase } from '@/lib/supabase'
import { LIMITS } from '@/shared/config/policy'
import { APP_ERROR_MESSAGES, humanizeError } from '@/shared/errors'
import {
  CANNOT_SEND_MESSAGE,
  CONVERSATIONS_PAGE_SIZE,
  CONVERSATIONS_SCAN_MAX,
  GROUP_CHAT_MAX_OTHERS,
  GROUP_CHAT_MIN_OTHERS,
  MESSAGES_PAGE_MAX,
  MESSAGES_PAGE_SIZE,
  conversationTitle,
  type ChatPerson,
  type ConversationDetail,
  type ConversationMemberView,
  type MessageCursor,
  type MessagePage,
  type MessageView,
} from '@/shared/messages/types'
import { countUnreadMemberships, isAfter, pageOfMemberships, type ConversationPage, type MembershipRow } from './inbox'
import { isUuid } from './realtime'

export type ActionResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string }

const ok = <T,>(data: T): ActionResult<T> => ({ ok: true, data })
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error })

/** Durée de validité des URL signées des photos de messages (1 h, comme le site). */
export const SIGNED_URL_TTL_SECONDS = 60 * 60

const PROFILE_COLUMNS = 'id, username, display_name, avatar_path'

type ProfileRow = { id: string; username: string; display_name: string; avatar_path: string | null }

export function toPerson(row: ProfileRow | ProfileRow[] | null | undefined): ChatPerson | null {
  const profile = Array.isArray(row) ? row[0] : row
  if (!profile) return null
  return { id: profile.id, username: profile.username, display_name: profile.display_name, avatar_url: avatarUrl(profile.avatar_path) }
}

type MemberRow = {
  user_id: string
  role: 'admin' | 'member'
  created_at: string
  last_read_at?: string | null
  profile: ProfileRow | ProfileRow[] | null
}

function sortMembers<T extends { created_at: string; user_id: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.user_id.localeCompare(b.user_id))
}

function toMember(row: MemberRow): ConversationMemberView {
  return { user_id: row.user_id, role: row.role, profile: toPerson(row.profile) }
}

/** Texte sans caractères de contrôle (sauf retours à la ligne et tabulations). */
export function stripControlChars(value: string): string {
  // eslint-disable-next-line no-control-regex
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
}

/* ---------------------------------------------------------------------------
   Messages
--------------------------------------------------------------------------- */

const MESSAGE_SELECT =
  `id, conversation_id, sender_id, body, media_path, media_kind, created_at, sender:profiles!messages_sender_id_fkey(${PROFILE_COLUMNS})` as const

type MessageRow = {
  id: string
  conversation_id: string
  sender_id: string
  body: string
  media_path: string | null
  media_kind: 'image' | 'video' | null
  created_at: string
  sender: ProfileRow | ProfileRow[] | null
}

/** URL signées (1 h) pour des photos de `message-media` ; un chemin refusé est absent. */
export async function signMessagePaths(paths: readonly (string | null | undefined)[]): Promise<Record<string, string>> {
  const unique = [...new Set(paths.filter((p): p is string => typeof p === 'string' && p.length > 0))]
  if (unique.length === 0) return {}
  const { data, error } = await supabase.storage.from('message-media').createSignedUrls(unique, SIGNED_URL_TTL_SECONDS)
  if (error || !data) return {}
  const urls: Record<string, string> = {}
  for (const item of data) {
    if (item.path && item.signedUrl && !item.error) urls[item.path] = item.signedUrl
  }
  return urls
}

async function toMessageViews(rows: MessageRow[]): Promise<MessageView[]> {
  const urls = await signMessagePaths(rows.map((row) => row.media_path))
  return rows.map((row) => ({
    id: row.id,
    conversation_id: row.conversation_id,
    sender_id: row.sender_id,
    sender: toPerson(row.sender),
    body: row.body,
    media: row.media_path ? { kind: 'image' as const, url: urls[row.media_path] ?? null } : null,
    created_at: row.created_at,
  }))
}

function clampLimit(limit: number | undefined): number {
  const value = Math.trunc(limit ?? MESSAGES_PAGE_SIZE)
  if (!Number.isFinite(value) || value < 1) return MESSAGES_PAGE_SIZE
  return Math.min(value, MESSAGES_PAGE_MAX)
}

function isValidCursor(value: MessageCursor | undefined): value is MessageCursor {
  return Boolean(value && isUuid(value.id) && typeof value.at === 'string' && value.at.length <= 40 && !Number.isNaN(Date.parse(value.at)))
}

/**
 * Une page de messages, du plus ancien au plus récent : sans curseur les plus récents,
 * `before` l'historique, `after` les plus récents que le curseur (rattrapage).
 */
export async function fetchMessages(
  conversationId: string,
  opts: { before?: MessageCursor; after?: MessageCursor; limit?: number } = {},
): Promise<MessagePage> {
  if (!isUuid(conversationId)) return { messages: [], hasMore: false }
  const limit = clampLimit(opts.limit)
  let query = supabase.from('messages').select(MESSAGE_SELECT).eq('conversation_id', conversationId)
  const ascending = Boolean(opts.after)
  if (opts.after && isValidCursor(opts.after)) {
    const at = JSON.stringify(opts.after.at)
    query = query.or(`created_at.gt.${at},and(created_at.eq.${at},id.gt.${opts.after.id})`)
  } else if (opts.before && isValidCursor(opts.before)) {
    const at = JSON.stringify(opts.before.at)
    query = query.or(`created_at.lt.${at},and(created_at.eq.${at},id.lt.${opts.before.id})`)
  }
  const { data, error } = await query.order('created_at', { ascending }).order('id', { ascending }).limit(limit + 1)
  if (error) throw error
  const rows = (data ?? []) as unknown as MessageRow[]
  const hasMore = rows.length > limit
  const page = rows.slice(0, limit)
  if (!ascending) page.reverse()
  return { messages: await toMessageViews(page), hasMore }
}

export type SendMessageInput = { conversationId: string; body: string; mediaPath?: string | null }

/**
 * Envoie un message (texte ≤ LIMITS.messageBody et/ou une photo déjà envoyée et vérifiée
 * par `uploadMedia('message-media')`). En cas d'échec, la photo est retirée.
 */
export async function sendMessage(input: SendMessageInput, userId: string): Promise<ActionResult<MessageView>> {
  const body = stripControlChars(input.body).trim()
  const mediaPath = input.mediaPath ?? null
  if (!isUuid(input.conversationId)) return fail(APP_ERROR_MESSAGES.invalid_conversation)
  if (body.length > LIMITS.messageBody) return fail(`Ton message fait ${LIMITS.messageBody} caractères maximum.`)
  if (!body && !mediaPath) return fail('Écris un message ou ajoute une photo.')
  if (mediaPath && !mediaPath.startsWith(`${userId}/`)) return fail('Cette photo est invalide. Choisis-la à nouveau.')

  const { data, error } = await supabase
    .from('messages')
    .insert({ conversation_id: input.conversationId, sender_id: userId, body, media_path: mediaPath, media_kind: mediaPath ? 'image' : null })
    .select(MESSAGE_SELECT)
    .single()
  if (error || !data) {
    if (mediaPath) await supabase.storage.from('message-media').remove([mediaPath]).catch(() => undefined)
    if (error?.code === '42501') {
      const [active, canSend] = await Promise.all([
        supabase.rpc('is_active_user'),
        supabase.rpc('can_send_message', { conversation_id: input.conversationId }),
      ])
      if (active.data === false) return fail(APP_ERROR_MESSAGES.account_suspended)
      if (canSend.data === false) return fail(CANNOT_SEND_MESSAGE)
    }
    return fail(humanizeError(error))
  }
  const [message] = await toMessageViews([data as unknown as MessageRow])
  return ok(message)
}

/**
 * Supprime un de ses messages. La photo reste en stockage : la tâche quotidienne du site la
 * purge si elle ne sert de preuve à aucun signalement (src/lib/media/cleanup.ts du site).
 */
export async function deleteMessage(messageId: string, userId: string): Promise<ActionResult> {
  if (!isUuid(messageId)) return fail(APP_ERROR_MESSAGES.not_found)
  const { data, error } = await supabase.from('messages').delete().eq('id', messageId).eq('sender_id', userId).select('id')
  if (error) return fail(humanizeError(error))
  if (!data?.[0]) return fail(APP_ERROR_MESSAGES.not_found)
  return ok(undefined)
}

/* ---------------------------------------------------------------------------
   Liste des conversations
--------------------------------------------------------------------------- */

type ConversationDetailsRow = {
  id: string
  conversation_members: MemberRow[]
  messages: { id: string; sender_id: string; body: string; media_kind: string | null; created_at: string }[]
}

/**
 * Une page de la liste (de la plus récente à la plus ancienne), à partir de `offset`. Les
 * conversations privées vides ouvertes par l'autre personne sont masquées (comme le site).
 */
export async function fetchConversationPage(userId: string, offset = 0, limit = CONVERSATIONS_PAGE_SIZE): Promise<ConversationPage> {
  const { data, error } = await supabase
    .from('conversation_members')
    .select('conversation_id, last_read_at, conversation:conversations!inner(id, is_group, title, last_message_at, created_at, created_by)')
    .eq('user_id', userId)
    .limit(CONVERSATIONS_SCAN_MAX)
  if (error) throw error

  const { page, hasMore } = pageOfMemberships((data ?? []) as unknown as MembershipRow[], userId, offset, limit)
  if (page.length === 0) return { conversations: [], hasMore: false, nextOffset: offset }

  const { data: detailsData, error: detailsError } = await supabase
    .from('conversations')
    .select(
      `id, conversation_members(user_id, role, created_at, profile:profiles(${PROFILE_COLUMNS})), messages(id, sender_id, body, media_kind, created_at)`,
    )
    .in(
      'id',
      page.map((row) => row.conversation_id),
    )
    .order('created_at', { referencedTable: 'messages', ascending: false })
    .limit(1, { referencedTable: 'messages' })
  if (detailsError) throw detailsError

  const details = new Map(((detailsData ?? []) as unknown as ConversationDetailsRow[]).map((row) => [row.id, row]))
  const conversations = page.map((row) => {
    const conversation = row.conversation
    const detail = details.get(conversation.id)
    const members = sortMembers(detail?.conversation_members ?? [])
    const others = members.filter((m) => m.user_id !== userId).map(toMember)
    const memberCount = Math.max(members.length, 1)
    const last = detail?.messages?.[0] ?? null
    return {
      id: conversation.id,
      is_group: conversation.is_group,
      title: conversationTitle({ isGroup: conversation.is_group, customTitle: conversation.title, others, memberCount }),
      last_message_at: conversation.last_message_at,
      created_at: conversation.created_at,
      unread: isAfter(conversation.last_message_at, row.last_read_at),
      others: others.slice(0, 6),
      member_count: memberCount,
      last_message: last
        ? { id: last.id, sender_id: last.sender_id, body: last.body, has_media: last.media_kind !== null, created_at: last.created_at }
        : null,
    }
  })
  return { conversations, hasMore, nextOffset: offset + page.length }
}

/* ---------------------------------------------------------------------------
   Conversation ouverte
--------------------------------------------------------------------------- */

type ConversationRow = {
  id: string
  is_group: boolean
  title: string | null
  dm_key: string | null
  created_at: string
  last_message_at: string | null
  conversation_members: (MemberRow & { last_read_at: string | null })[]
}

/** Autre participant d'une conversation privée, à partir de dm_key (« uuidA:uuidB »). */
export function dmOther(dmKey: string | null, me: string): string | null {
  if (!dmKey) return null
  const [a, b] = dmKey.split(':')
  if (!isUuid(a) || !isUuid(b)) return null
  return a === me ? b : a
}

/** Conversation dont la personne est membre, ou null (inexistante, ou plus membre). */
export async function fetchConversation(id: string, userId: string): Promise<ConversationDetail | null> {
  if (!isUuid(id)) return null
  const { data, error } = await supabase
    .from('conversations')
    .select(
      `id, is_group, title, dm_key, created_at, last_message_at, conversation_members(user_id, role, last_read_at, created_at, profile:profiles(${PROFILE_COLUMNS}))`,
    )
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!data) return null

  const row = data as unknown as ConversationRow
  const members = sortMembers(row.conversation_members ?? [])
  const mine = members.find((m) => m.user_id === userId)
  if (!mine) return null

  const othersRows = members.filter((m) => m.user_id !== userId)
  const others = othersRows.map(toMember)
  const otherId = row.is_group ? null : (dmOther(row.dm_key, userId) ?? othersRows[0]?.user_id ?? null)

  const [canSendResult, blockResult] = await Promise.all([
    supabase.rpc('can_send_message', { conversation_id: row.id }),
    otherId
      ? supabase.from('blocks').select('blocked_id').eq('blocker_id', userId).eq('blocked_id', otherId).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ])

  let other: ConversationDetail['other'] = null
  if (otherId) other = { user_id: otherId, profile: others.find((m) => m.user_id === otherId)?.profile ?? null }

  const title = row.is_group
    ? conversationTitle({ isGroup: true, customTitle: row.title, others, memberCount: members.length })
    : conversationTitle({
        isGroup: false,
        customTitle: null,
        others: other ? [{ user_id: other.user_id, role: 'member', profile: other.profile }] : [],
        memberCount: 2,
      })

  return {
    id: row.id,
    is_group: row.is_group,
    title,
    custom_title: row.title,
    created_at: row.created_at,
    my_role: mine.role,
    my_last_read_at: mine.last_read_at ?? null,
    was_unread: isAfter(row.last_message_at, mine.last_read_at),
    members: [toMember(mine), ...others],
    other,
    blocked_by_me: Boolean(blockResult.data),
    can_send: canSendResult.data === true,
  }
}

/* ---------------------------------------------------------------------------
   Actions sur les conversations
--------------------------------------------------------------------------- */

export async function markConversationRead(conversationId: string): Promise<void> {
  if (!isUuid(conversationId)) return
  const { error } = await supabase.rpc('mark_conversation_read', { conversation: conversationId })
  if (error) throw error
}

/** Quitte une conversation (groupe) ou la masque (privée). */
export async function leaveConversation(conversationId: string): Promise<ActionResult> {
  if (!isUuid(conversationId)) return fail(APP_ERROR_MESSAGES.invalid_conversation)
  const { error } = await supabase.rpc('leave_conversation', { conversation: conversationId })
  return error ? fail(humanizeError(error)) : ok(undefined)
}

/** Bloque l'autre personne d'une conversation privée (déduite de dm_key, jamais fournie). */
export async function blockConversationPartner(conversationId: string, userId: string): Promise<ActionResult> {
  if (!isUuid(conversationId)) return fail(APP_ERROR_MESSAGES.invalid_conversation)
  const { data, error } = await supabase.from('conversations').select('id, is_group, dm_key').eq('id', conversationId).maybeSingle()
  if (error) return fail(humanizeError(error))
  if (!data || data.is_group || !data.dm_key) return fail(APP_ERROR_MESSAGES.invalid_conversation)
  const otherId = dmOther(data.dm_key, userId)
  if (!otherId || otherId === userId) return fail(APP_ERROR_MESSAGES.invalid_target)
  const { error: blockError } = await supabase.rpc('block_user', { target: otherId })
  return blockError ? fail(humanizeError(blockError)) : ok(undefined)
}

/** Crée un groupe de discussion avec 2 à 49 ami·es (RPC create_group_chat). */
export async function createGroupChat(input: { title: string; memberIds: string[] }, userId: string): Promise<ActionResult<string>> {
  const title = stripControlChars(input.title).trim()
  if (title.length > LIMITS.groupChatTitle) return fail(`Le nom du groupe fait ${LIMITS.groupChatTitle} caractères maximum.`)
  const memberIds = [...new Set(input.memberIds)].filter((id) => isUuid(id) && id !== userId)
  if (memberIds.length < GROUP_CHAT_MIN_OTHERS || memberIds.length > GROUP_CHAT_MAX_OTHERS) return fail(APP_ERROR_MESSAGES.invalid_members)
  const { data, error } = await supabase.rpc('create_group_chat', { title, member_ids: memberIds })
  if (error || !data) return fail(humanizeError(error))
  return ok(data)
}

/** Ajoute des ami·es à un groupe dont on est membre (50 membres max). */
export async function addGroupMembers(conversationId: string, memberIds: string[], userId: string): Promise<ActionResult<number>> {
  if (!isUuid(conversationId)) return fail(APP_ERROR_MESSAGES.invalid_conversation)
  const unique = [...new Set(memberIds)].filter((id) => isUuid(id) && id !== userId)
  if (unique.length === 0) return fail('Choisis au moins une personne à ajouter.')
  if (unique.length > GROUP_CHAT_MAX_OTHERS) return fail(APP_ERROR_MESSAGES.too_many_members)
  const { error } = await supabase.rpc('add_group_chat_members', { conversation: conversationId, member_ids: unique })
  return error ? fail(humanizeError(error)) : ok(unique.length)
}

/* ---------------------------------------------------------------------------
   Pastilles
--------------------------------------------------------------------------- */

/** Plafond de lignes lues pour le compte (« 99+ » au-delà), comme le site. */
const UNREAD_SCAN_LIMIT = 100

/** Nombre de conversations non lues (dernier message plus récent que ma dernière lecture). */
export async function countUnreadConversations(userId: string): Promise<number> {
  const { data, error } = await supabase
    .from('conversation_members')
    .select('last_read_at, conversations!inner(last_message_at)')
    .eq('user_id', userId)
    .not('conversations.last_message_at', 'is', null)
    .limit(UNREAD_SCAN_LIMIT)
  if (error) throw error
  return countUnreadMemberships(
    (data ?? []).map((row) => ({ last_read_at: row.last_read_at, last_message_at: row.conversations?.last_message_at ?? null })),
  )
}

/** Nombre de notifications non lues. */
export async function countUnreadNotifications(userId: string): Promise<number> {
  const { count, error } = await supabase
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .is('read_at', null)
  if (error) throw error
  return count ?? 0
}
