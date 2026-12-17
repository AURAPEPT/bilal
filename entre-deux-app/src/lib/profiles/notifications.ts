import 'server-only'

import { getSessionUser } from '@/lib/auth'
import type { Enums } from '@/lib/database.types'
import { avatarUrl } from '@/lib/media/avatar'
import { createClient } from '@/lib/supabase/server'
import { isUuid } from './queries'

/*
 * Notifications de la personne connectée (propriétaire : agent COMPTES). La RLS ne renvoie
 * que les siennes et masque celles des membres bloqués. Lecture par session : jamais dans
 * un scope 'use cache'.
 */

export type NotificationType = Enums<'notification_type'>

export type NotificationActor = { id: string; username: string; display_name: string; avatar_url: string | null }

export type NotificationView = {
  id: string
  type: NotificationType
  created_at: string
  unread: boolean
  /** Lien interne vers l'objet concerné. */
  href: string
  /** null : compte supprimé ou notification sans auteur (modération). */
  actor: NotificationActor | null
  /** Nom du groupe ou titre de la conversation, quand il est connu. */
  subject: string | null
}

export type NotificationCursor = { before: string; beforeId: string }
export type NotificationPage = { items: NotificationView[]; nextCursor: NotificationCursor | null }

export const NOTIFICATIONS_PAGE_SIZE = 30

const ISO_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:\d{2})$/

export function isNotificationCursor(value: unknown): value is NotificationCursor {
  if (!value || typeof value !== 'object') return false
  const { before, beforeId } = value as Record<string, unknown>
  return typeof before === 'string' && ISO_TIMESTAMP.test(before) && isUuid(beforeId)
}

type Row = {
  id: string
  type: NotificationType
  entity_id: string | null
  created_at: string
  read_at: string | null
  actor: { id: string; username: string; display_name: string; avatar_path: string | null } | null
}

function hrefFor(row: Row, communitySlugs: Map<string, { slug: string; name: string }>): string {
  const id = row.entity_id
  switch (row.type) {
    case 'friend_request':
      return '/amis?onglet=demandes'
    case 'friend_accepted':
      return row.actor ? `/u/${row.actor.username}` : '/amis'
    case 'post_like':
    case 'post_comment':
      return id ? `/post/${id}` : '/fil'
    case 'offer_interest':
      return id ? `/taff/${id}` : '/taff'
    case 'community_request':
    case 'community_approved': {
      const community = id ? communitySlugs.get(id) : undefined
      return community ? `/groupes/${community.slug}` : '/groupes'
    }
    case 'conversation_added':
      return id ? `/messages/${id}` : '/messages'
    // Ancres posées par /moderation (agent MODÉRATION) : décision me concernant, suite de mon signalement.
    case 'moderation':
      return id ? `/moderation#decision-${id}` : '/moderation'
    case 'report_resolved':
      return id ? `/moderation#signalement-${id}` : '/moderation'
  }
}

/** Une page de notifications, des plus récentes aux plus anciennes (curseur created_at, id). */
export async function getNotifications(cursor: NotificationCursor | null = null): Promise<NotificationPage> {
  const empty: NotificationPage = { items: [], nextCursor: null }
  const user = await getSessionUser()
  if (!user) return empty

  const supabase = await createClient()
  let query = supabase
    .from('notifications')
    .select(
      'id, type, entity_id, created_at, read_at, actor:profiles!notifications_actor_id_fkey(id, username, display_name, avatar_path)',
    )
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(NOTIFICATIONS_PAGE_SIZE + 1)
  if (cursor && isNotificationCursor(cursor)) {
    // Valeurs validées (horodatage ISO, uuid) et entre guillemets : rien d'interprétable.
    query = query.or(`created_at.lt."${cursor.before}",and(created_at.eq."${cursor.before}",id.lt.${cursor.beforeId})`)
  }
  const { data, error } = await query
  if (error) throw new Error(`Lecture des notifications impossible : ${error.message}`)

  const rows = (data ?? []) as Row[]
  const hasMore = rows.length > NOTIFICATIONS_PAGE_SIZE
  const pageRows = rows.slice(0, NOTIFICATIONS_PAGE_SIZE)

  // Noms des groupes (lisibles par tous les membres) et titres des conversations (membres).
  const communityIds = [
    ...new Set(
      pageRows
        .filter((row) => (row.type === 'community_request' || row.type === 'community_approved') && isUuid(row.entity_id))
        .map((row) => row.entity_id as string),
    ),
  ]
  const conversationIds = [
    ...new Set(pageRows.filter((row) => row.type === 'conversation_added' && isUuid(row.entity_id)).map((row) => row.entity_id as string)),
  ]
  const [communities, conversations] = await Promise.all([
    communityIds.length ? supabase.from('communities').select('id, slug, name').in('id', communityIds) : null,
    conversationIds.length ? supabase.from('conversations').select('id, title').in('id', conversationIds) : null,
  ])
  const communityById = new Map((communities?.data ?? []).map((c) => [c.id, { slug: c.slug, name: c.name }]))
  const conversationTitle = new Map((conversations?.data ?? []).map((c) => [c.id, c.title]))

  const items = pageRows.map<NotificationView>((row) => ({
    id: row.id,
    type: row.type,
    created_at: row.created_at,
    unread: row.read_at === null,
    href: hrefFor(row, communityById),
    actor: row.actor
      ? {
          id: row.actor.id,
          username: row.actor.username,
          display_name: row.actor.display_name,
          avatar_url: avatarUrl(row.actor.avatar_path),
        }
      : null,
    subject:
      row.entity_id && (row.type === 'community_request' || row.type === 'community_approved')
        ? (communityById.get(row.entity_id)?.name ?? null)
        : row.entity_id && row.type === 'conversation_added'
          ? (conversationTitle.get(row.entity_id) ?? null)
          : null,
  }))

  const last = pageRows[pageRows.length - 1]
  return { items, nextCursor: hasMore && last ? { before: last.created_at, beforeId: last.id } : null }
}
