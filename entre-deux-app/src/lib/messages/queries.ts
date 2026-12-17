import 'server-only'

import { cache } from 'react'
import { getSessionUser } from '@/lib/auth'
import { avatarUrl } from '@/lib/media/avatar'
import { signPaths } from '@/lib/media/signed'
import { createClient, type SupabaseServerClient } from '@/lib/supabase/server'
import {
  CONVERSATIONS_PAGE_SIZE,
  CONVERSATIONS_SCAN_MAX,
  conversationTitle,
  MEMBERS_PREVIEW_MAX,
  MESSAGES_PAGE_MAX,
  MESSAGES_PAGE_SIZE,
  type ChatPerson,
  type ConversationDetail,
  type ConversationMemberView,
  type ConversationSummary,
  type MessageCursor,
  type MessagePage,
  type MessageView,
} from './types'

/*
 * Lectures de la messagerie (Server Components et Server Actions).
 * Toujours avec le client serveur de l'utilisateur : la RLS limite tout aux
 * conversations dont il est membre et masque les messages des comptes bloqués.
 * Jamais dans un scope 'use cache' (données personnelles, cookies).
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value)
}

function isIsoDate(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 40 && !Number.isNaN(Date.parse(value))
}

export function isValidCursor(value: unknown): value is MessageCursor {
  if (!value || typeof value !== 'object') return false
  const cursor = value as Partial<MessageCursor>
  return isIsoDate(cursor.at) && isUuid(cursor.id)
}

const PROFILE_COLUMNS = 'id, username, display_name, avatar_path'

type ProfileRow = { id: string; username: string; display_name: string; avatar_path: string | null }

function toPerson(row: ProfileRow | ProfileRow[] | null | undefined): ChatPerson | null {
  const profile = Array.isArray(row) ? row[0] : row
  if (!profile) return null
  return {
    id: profile.id,
    username: profile.username,
    display_name: profile.display_name,
    avatar_url: avatarUrl(profile.avatar_path),
  }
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

function isAfter(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a) return false
  if (!b) return true
  return new Date(a).getTime() > new Date(b).getTime()
}

/* ---------------------------------------------------------------------------
   Messages
--------------------------------------------------------------------------- */

export const MESSAGE_SELECT =
  `id, conversation_id, sender_id, body, media_path, media_kind, created_at, sender:profiles!messages_sender_id_fkey(${PROFILE_COLUMNS})` as const

export type MessageRow = {
  id: string
  conversation_id: string
  sender_id: string
  body: string
  media_path: string | null
  media_kind: 'image' | 'video' | null
  created_at: string
  sender: ProfileRow | ProfileRow[] | null
}

/** Lignes `messages` → vues, avec les URL signées (1 h) des photos (RLS Storage). */
export async function toMessageViews(rows: MessageRow[]): Promise<MessageView[]> {
  const urls = await signPaths(
    'message-media',
    rows.map((row) => row.media_path),
  )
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

/**
 * Une page de messages d'une conversation, du plus ancien au plus récent.
 * - sans curseur : les plus récents ;
 * - `before` : les messages plus anciens que ce curseur (charger l'historique) ;
 * - `after` : les messages plus récents que ce curseur (resynchronisation).
 * Conversation dont on n'est pas membre : page vide (RLS).
 */
export async function getMessages(
  conversationId: string,
  opts: { before?: MessageCursor; after?: MessageCursor; limit?: number } = {},
  client?: SupabaseServerClient,
): Promise<MessagePage> {
  if (!isUuid(conversationId)) return { messages: [], hasMore: false }
  const limit = clampLimit(opts.limit)
  const supabase = client ?? (await createClient())

  let query = supabase.from('messages').select(MESSAGE_SELECT).eq('conversation_id', conversationId)
  const ascending = Boolean(opts.after)
  if (opts.after && isValidCursor(opts.after)) {
    const at = JSON.stringify(opts.after.at)
    query = query.or(`created_at.gt.${at},and(created_at.eq.${at},id.gt.${opts.after.id})`)
  } else if (opts.before && isValidCursor(opts.before)) {
    const at = JSON.stringify(opts.before.at)
    query = query.or(`created_at.lt.${at},and(created_at.eq.${at},id.lt.${opts.before.id})`)
  }

  const { data, error } = await query
    .order('created_at', { ascending })
    .order('id', { ascending })
    .limit(limit + 1)
  if (error) throw new Error(`Lecture des messages impossible : ${error.message}`)

  const rows = (data ?? []) as unknown as MessageRow[]
  const hasMore = rows.length > limit
  const page = rows.slice(0, limit)
  if (!ascending) page.reverse()
  return { messages: await toMessageViews(page), hasMore }
}

/* ---------------------------------------------------------------------------
   Liste des conversations
--------------------------------------------------------------------------- */

type MembershipRow = {
  conversation_id: string
  last_read_at: string | null
  conversation: {
    id: string
    is_group: boolean
    title: string | null
    last_message_at: string | null
    created_at: string
    created_by: string | null
  } | null
}

type ConversationDetailsRow = {
  id: string
  conversation_members: MemberRow[]
  messages: { id: string; sender_id: string; body: string; media_kind: string | null; created_at: string }[]
}

/**
 * Conversations de l'utilisateur courant, de la plus récente à la plus ancienne
 * (dernier message, sinon création). Les conversations 1:1 encore vides ouvertes par
 * l'autre personne sont masquées tant qu'aucun message n'y a été écrit.
 */
export async function listConversations(
  opts: { limit?: number } = {},
): Promise<{ conversations: ConversationSummary[]; hasMore: boolean }> {
  const user = await getSessionUser()
  if (!user) return { conversations: [], hasMore: false }
  const limit = Math.min(Math.max(Math.trunc(opts.limit ?? CONVERSATIONS_PAGE_SIZE), 1), CONVERSATIONS_SCAN_MAX)

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('conversation_members')
    .select('conversation_id, last_read_at, conversation:conversations!inner(id, is_group, title, last_message_at, created_at, created_by)')
    .eq('user_id', user.id)
    .limit(CONVERSATIONS_SCAN_MAX)
  if (error) throw new Error(`Lecture des conversations impossible : ${error.message}`)

  const memberships = ((data ?? []) as unknown as MembershipRow[]).filter(
    (row): row is MembershipRow & { conversation: NonNullable<MembershipRow['conversation']> } =>
      row.conversation !== null &&
      (row.conversation.is_group || row.conversation.last_message_at !== null || row.conversation.created_by === user.id),
  )
  const recency = (row: (typeof memberships)[number]) =>
    new Date(row.conversation.last_message_at ?? row.conversation.created_at).getTime()
  memberships.sort((a, b) => recency(b) - recency(a) || b.conversation_id.localeCompare(a.conversation_id))

  const page = memberships.slice(0, limit)
  const hasMore = memberships.length > limit
  if (page.length === 0) return { conversations: [], hasMore: false }

  const { data: detailsData, error: detailsError } = await supabase
    .from('conversations')
    .select(
      `id,
       conversation_members(user_id, role, created_at, profile:profiles(${PROFILE_COLUMNS})),
       messages(id, sender_id, body, media_kind, created_at)`,
    )
    .in(
      'id',
      page.map((row) => row.conversation_id),
    )
    .order('created_at', { referencedTable: 'messages', ascending: false })
    .limit(1, { referencedTable: 'messages' })
  if (detailsError) throw new Error(`Lecture des conversations impossible : ${detailsError.message}`)

  const details = new Map(((detailsData ?? []) as unknown as ConversationDetailsRow[]).map((row) => [row.id, row]))

  const conversations = page.map((row): ConversationSummary => {
    const conversation = row.conversation
    const detail = details.get(conversation.id)
    const members = sortMembers(detail?.conversation_members ?? [])
    const others = members.filter((m) => m.user_id !== user.id).map(toMember)
    const memberCount = Math.max(members.length, 1)
    const last = detail?.messages?.[0] ?? null
    return {
      id: conversation.id,
      is_group: conversation.is_group,
      title: conversationTitle({
        isGroup: conversation.is_group,
        customTitle: conversation.title,
        others,
        memberCount,
      }),
      last_message_at: conversation.last_message_at,
      created_at: conversation.created_at,
      unread: isAfter(conversation.last_message_at, row.last_read_at),
      others: others.slice(0, MEMBERS_PREVIEW_MAX),
      member_count: memberCount,
      last_message: last
        ? {
            id: last.id,
            sender_id: last.sender_id,
            body: last.body,
            has_media: last.media_kind !== null,
            created_at: last.created_at,
          }
        : null,
    }
  })

  return { conversations, hasMore }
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

/** Autre participant d'une conversation 1:1, à partir de dm_key (« uuidA:uuidB »). */
function dmOther(dmKey: string | null, me: string): string | null {
  if (!dmKey) return null
  const [a, b] = dmKey.split(':')
  if (!isUuid(a) || !isUuid(b)) return null
  return a === me ? b : a
}

/**
 * Conversation dont l'utilisateur courant est membre, ou null (inexistante, ou pas
 * membre : la RLS ne la renvoie pas). Mémoïsée par requête.
 */
export const getConversation = cache(async (id: string): Promise<ConversationDetail | null> => {
  if (!isUuid(id)) return null
  const user = await getSessionUser()
  if (!user) return null

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('conversations')
    .select(
      `id, is_group, title, dm_key, created_at, last_message_at,
       conversation_members(user_id, role, last_read_at, created_at, profile:profiles(${PROFILE_COLUMNS}))`,
    )
    .eq('id', id)
    .maybeSingle()
  if (error) throw new Error(`Lecture de la conversation impossible : ${error.message}`)
  if (!data) return null

  const row = data as unknown as ConversationRow
  const members = sortMembers(row.conversation_members ?? [])
  const mine = members.find((m) => m.user_id === user.id)
  // Défense en profondeur : la RLS ne renvoie la conversation qu'à ses membres.
  if (!mine) return null

  const othersRows = members.filter((m) => m.user_id !== user.id)
  const others = othersRows.map(toMember)
  const memberViews = [toMember(mine), ...others]

  let other: ConversationDetail['other'] = null
  let blockedByMe = false
  const otherId = row.is_group ? null : (dmOther(row.dm_key, user.id) ?? othersRows[0]?.user_id ?? null)

  const [canSendResult, blockResult] = await Promise.all([
    supabase.rpc('can_send_message', { conversation_id: row.id }),
    otherId
      ? supabase.from('blocks').select('blocked_id').eq('blocker_id', user.id).eq('blocked_id', otherId).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ])

  if (otherId) {
    const member = others.find((m) => m.user_id === otherId)
    other = { user_id: otherId, profile: member?.profile ?? null }
    blockedByMe = Boolean(blockResult.data)
  }

  const title = row.is_group
    ? conversationTitle({ isGroup: true, customTitle: row.title, others, memberCount: members.length })
    : conversationTitle({ isGroup: false, customTitle: null, others: other ? [{ user_id: other.user_id, role: 'member', profile: other.profile }] : [], memberCount: 2 })

  return {
    id: row.id,
    is_group: row.is_group,
    title,
    custom_title: row.title,
    created_at: row.created_at,
    my_role: mine.role,
    my_last_read_at: mine.last_read_at ?? null,
    was_unread: isAfter(row.last_message_at, mine.last_read_at),
    members: memberViews,
    other,
    blocked_by_me: blockedByMe,
    can_send: canSendResult.data === true,
  }
})

/* ---------------------------------------------------------------------------
   Pastille « messages non lus »
--------------------------------------------------------------------------- */

/** Plafond de lignes lues pour le compte (même valeur que le layout (app) : « 99+ » au-delà). */
const UNREAD_SCAN_LIMIT = 100

/**
 * Nombre de conversations non lues de `userId` (dernier message plus récent que sa
 * dernière lecture) : même calcul que la pastille du layout (app).
 */
export async function countUnreadConversations(userId: string, client?: SupabaseServerClient): Promise<number> {
  const supabase = client ?? (await createClient())
  const { data, error } = await supabase
    .from('conversation_members')
    .select('last_read_at, conversations!inner(last_message_at)')
    .eq('user_id', userId)
    .not('conversations.last_message_at', 'is', null)
    .limit(UNREAD_SCAN_LIMIT)
  if (error) throw new Error(`Lecture des conversations non lues impossible : ${error.message}`)
  return (data ?? []).filter((row) => isAfter(row.conversations?.last_message_at ?? null, row.last_read_at)).length
}
