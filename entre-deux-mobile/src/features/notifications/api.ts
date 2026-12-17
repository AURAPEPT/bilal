// Propriétaire : MOBILE-SOCIAL
/**
 * Notifications de la personne connectée, comme src/lib/profiles/notifications.ts du site :
 * pages de 30 (curseur created_at, id), nom des groupes et titre des conversations, écran à
 * ouvrir au toucher. La RLS ne renvoie que les siennes et masque celles des comptes bloqués.
 */
import type { Href } from 'expo-router'
import { avatarUrl } from '@/lib/avatar'
import { supabase } from '@/lib/supabase'
import type { Enums } from '@/shared/database.types'
import { isUuid } from '@/features/messages/realtime'

export type NotificationType = Enums<'notification_type'>
export type NotificationActor = { id: string; username: string; display_name: string; avatar_url: string | null }

export type NotificationView = {
  id: string
  type: NotificationType
  created_at: string
  unread: boolean
  entity_id: string | null
  actor: NotificationActor | null
  /** Nom du groupe ou titre de la conversation, quand il est connu. */
  subject: string | null
  /** Adresse du groupe (demande d'adhésion, adhésion acceptée). */
  community_slug: string | null
}

export type NotificationCursor = { before: string; beforeId: string }
export type NotificationPage = { items: NotificationView[]; nextCursor: NotificationCursor | null }

export const NOTIFICATIONS_PAGE_SIZE = 30

type Row = {
  id: string
  type: NotificationType
  entity_id: string | null
  created_at: string
  read_at: string | null
  actor: { id: string; username: string; display_name: string; avatar_path: string | null } | null
}

const ISO_TIMESTAMP = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}(:?\d{2})?)$/

export function isNotificationCursor(value: unknown): value is NotificationCursor {
  if (!value || typeof value !== 'object') return false
  const { before, beforeId } = value as Record<string, unknown>
  return typeof before === 'string' && ISO_TIMESTAMP.test(before) && isUuid(beforeId)
}

/** Une page de notifications, des plus récentes aux plus anciennes. */
export async function fetchNotifications(userId: string, cursor: NotificationCursor | null = null): Promise<NotificationPage> {
  let query = supabase
    .from('notifications')
    .select('id, type, entity_id, created_at, read_at, actor:profiles!notifications_actor_id_fkey(id, username, display_name, avatar_path)')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(NOTIFICATIONS_PAGE_SIZE + 1)
  if (cursor && isNotificationCursor(cursor)) {
    query = query.or(`created_at.lt."${cursor.before}",and(created_at.eq."${cursor.before}",id.lt.${cursor.beforeId})`)
  }
  const { data, error } = await query
  if (error) throw error

  const rows = (data ?? []) as unknown as Row[]
  const hasMore = rows.length > NOTIFICATIONS_PAGE_SIZE
  const pageRows = rows.slice(0, NOTIFICATIONS_PAGE_SIZE)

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

  const items = pageRows.map<NotificationView>((row) => {
    const community = row.entity_id ? communityById.get(row.entity_id) : undefined
    return {
      id: row.id,
      type: row.type,
      created_at: row.created_at,
      unread: row.read_at === null,
      entity_id: row.entity_id,
      actor: row.actor
        ? { id: row.actor.id, username: row.actor.username, display_name: row.actor.display_name, avatar_url: avatarUrl(row.actor.avatar_path) }
        : null,
      subject:
        community && (row.type === 'community_request' || row.type === 'community_approved')
          ? community.name
          : row.entity_id && row.type === 'conversation_added'
            ? (conversationTitle.get(row.entity_id) ?? null)
            : null,
      community_slug: community?.slug ?? null,
    }
  })
  const last = pageRows[pageRows.length - 1]
  return { items, nextCursor: hasMore && last ? { before: last.created_at, beforeId: last.id } : null }
}

/** Marque toutes les notifications comme lues. */
export async function markAllNotificationsRead(userId: string): Promise<void> {
  const { error } = await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', userId).is('read_at', null)
  if (error) throw error
}

/** Écran à ouvrir au toucher d'une notification (comme `hrefFor` du site). */
export function notificationHref(item: Pick<NotificationView, 'type' | 'entity_id' | 'actor' | 'community_slug'>): Href {
  const id = isUuid(item.entity_id) ? item.entity_id : null
  switch (item.type) {
    case 'friend_request':
      return { pathname: '/amis', params: { onglet: 'recues' } }
    case 'friend_accepted':
      return item.actor ? { pathname: '/u/[username]', params: { username: item.actor.username } } : '/amis'
    case 'post_like':
    case 'post_comment':
      return id ? { pathname: '/post/[id]', params: { id } } : '/fil'
    case 'offer_interest':
      return id ? { pathname: '/taff/[id]', params: { id } } : '/taff'
    case 'community_request':
    case 'community_approved':
      return item.community_slug ? { pathname: '/groupes/[slug]', params: { slug: item.community_slug } } : '/groupes'
    case 'conversation_added':
      return id ? { pathname: '/messages/[id]', params: { id } } : '/messages'
    case 'moderation':
    case 'report_resolved':
      return '/moderation'
  }
}

/** Texte de la notification, comme le site (« Lina a aimé ton post. »). */
export function notificationText(item: Pick<NotificationView, 'type' | 'actor' | 'subject'>): string {
  const who = item.actor?.display_name ?? 'Quelqu’un'
  const subject = item.subject
  switch (item.type) {
    case 'friend_request':
      return `${who} veut t’ajouter en ami·e.`
    case 'friend_accepted':
      return `${who} a accepté ta demande d’ami. Vous êtes maintenant ami·es.`
    case 'post_like':
      return `${who} a aimé ton post.`
    case 'post_comment':
      return `${who} a commenté ton post.`
    case 'offer_interest':
      return `${who} est intéressé·e par ton bon plan.`
    case 'community_request':
      return subject ? `${who} demande à rejoindre ${subject}.` : `${who} demande à rejoindre ton groupe.`
    case 'community_approved':
      return subject ? `Ta demande pour rejoindre ${subject} est acceptée. Bienvenue !` : 'Ta demande pour rejoindre le groupe est acceptée. Bienvenue !'
    case 'conversation_added':
      return subject ? `${who} t’a ajouté·e à la conversation ${subject}.` : `${who} t’a ajouté·e à une conversation.`
    case 'moderation':
      return 'L’équipe de modération a pris une décision qui te concerne. Consulte le détail et les recours possibles.'
    case 'report_resolved':
      return 'Ton signalement a été traité. Merci de nous aider à garder Entre-Deux sûr.'
  }
}
