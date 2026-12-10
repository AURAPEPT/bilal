// Propriétaire : MOBILE-SOCIAL
/**
 * Liste des conversations : fonctions pures (tri, filtrage, non lus, application du temps
 * réel au cache), comme src/lib/messages/queries.ts et conversation-list.tsx du site.
 */
import { personName, type ConversationSummary } from '@/shared/messages/types'
import { normalizeSearch, toTimestamp } from './format'
import type { RealtimeMessageRow } from './realtime'

/** Vrai si `a` est postérieure à `b` (b absente : toujours vrai ; a absente : faux). */
export function isAfter(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a) return false
  if (!b) return true
  return toTimestamp(a) > toTimestamp(b)
}

/** Ligne `conversation_members` jointe à sa conversation (lecture de la liste). */
export type MembershipRow = {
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

export type VisibleMembership = MembershipRow & { conversation: NonNullable<MembershipRow['conversation']> }

/**
 * Conversations à afficher, de la plus récente à la plus ancienne (dernier message, sinon
 * création ; à égalité, id décroissant). Une conversation privée encore vide ouverte par
 * l'autre personne reste masquée tant qu'aucun message n'y a été écrit.
 */
export function sortMemberships(rows: MembershipRow[], userId: string): VisibleMembership[] {
  const visible = rows.filter(
    (row): row is VisibleMembership =>
      row.conversation !== null &&
      (row.conversation.is_group || row.conversation.last_message_at !== null || row.conversation.created_by === userId),
  )
  const recency = (row: VisibleMembership) => toTimestamp(row.conversation.last_message_at ?? row.conversation.created_at)
  return visible.sort((a, b) => recency(b) - recency(a) || b.conversation_id.localeCompare(a.conversation_id))
}

export function pageOfMemberships(
  rows: MembershipRow[],
  userId: string,
  offset: number,
  limit: number,
): { page: VisibleMembership[]; hasMore: boolean } {
  const sorted = sortMemberships(rows, userId)
  const page = sorted.slice(offset, offset + limit)
  return { page, hasMore: sorted.length > offset + page.length }
}

/** Nombre de conversations non lues (pastille Messages). */
export function countUnreadMemberships(rows: { last_read_at: string | null; last_message_at: string | null }[]): number {
  return rows.filter((row) => isAfter(row.last_message_at, row.last_read_at)).length
}

/* ---------------------------------------------------------------------------
   Cache de la liste (pages de useInfiniteQuery)
--------------------------------------------------------------------------- */

export type ConversationPage = { conversations: ConversationSummary[]; hasMore: boolean; nextOffset: number }
export type InboxData = { pages: ConversationPage[]; pageParams: unknown[] }

function recency(c: ConversationSummary): number {
  return toTimestamp(c.last_message_at ?? c.created_at)
}

export function sortByRecency(list: ConversationSummary[]): ConversationSummary[] {
  return [...list].sort((a, b) => recency(b) - recency(a) || b.id.localeCompare(a.id))
}

/** Toutes les conversations chargées, sans doublon (une conversation remontée entre deux pages). */
export function flattenInbox(data: InboxData | undefined): ConversationSummary[] {
  if (!data) return []
  const seen = new Set<string>()
  const out: ConversationSummary[] = []
  for (const page of data.pages) {
    for (const conversation of page.conversations) {
      if (seen.has(conversation.id)) continue
      seen.add(conversation.id)
      out.push(conversation)
    }
  }
  return out
}

export type IncomingResult = { data: InboxData; known: boolean }

/**
 * Applique un nouveau message reçu en temps réel à la liste : aperçu, date, non lu (sauf
 * message de soi ou conversation ouverte), puis la conversation remonte en tête. `known`
 * faux : conversation absente de la liste (nouvelle conversation) → relire le serveur.
 */
export function applyIncomingMessage(
  data: InboxData,
  row: RealtimeMessageRow,
  viewerId: string,
  openConversationId: string | null = null,
): IncomingResult {
  let found: ConversationSummary | null = null
  for (const page of data.pages) {
    const match = page.conversations.find((c) => c.id === row.conversation_id)
    if (match) {
      found = match
      break
    }
  }
  if (!found) return { data, known: false }
  if (found.last_message?.id === row.id) return { data, known: true }
  if (found.last_message_at && toTimestamp(row.created_at) < toTimestamp(found.last_message_at)) return { data, known: true }

  const becomesUnread = row.sender_id !== viewerId && row.conversation_id !== openConversationId
  const updated: ConversationSummary = {
    ...found,
    last_message_at: row.created_at,
    unread: found.unread || becomesUnread,
    last_message: { id: row.id, sender_id: row.sender_id, body: row.body, has_media: row.media_path !== null, created_at: row.created_at },
  }
  const pages = data.pages.map((page, index) => {
    const rest = page.conversations.filter((c) => c.id !== row.conversation_id)
    return index === 0 ? { ...page, conversations: sortByRecency([updated, ...rest]) } : { ...page, conversations: rest }
  })
  return { data: { ...data, pages }, known: true }
}

/** Marque une conversation comme lue dans la liste (ouverture). */
export function markReadInInbox(data: InboxData, conversationId: string): InboxData {
  let changed = false
  const pages = data.pages.map((page) => {
    if (!page.conversations.some((c) => c.id === conversationId && c.unread)) return page
    changed = true
    return { ...page, conversations: page.conversations.map((c) => (c.id === conversationId ? { ...c, unread: false } : c)) }
  })
  return changed ? { ...data, pages } : data
}

/** Retire une conversation de la liste (quittée ou masquée). */
export function removeFromInbox(data: InboxData, conversationId: string): InboxData {
  return { ...data, pages: data.pages.map((page) => ({ ...page, conversations: page.conversations.filter((c) => c.id !== conversationId) })) }
}

/* ---------------------------------------------------------------------------
   Affichage
--------------------------------------------------------------------------- */

/** Prénom (premier mot du nom affiché) pour les aperçus de groupe. */
export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || name
}

/** Aperçu du dernier message : « Toi : … », « Lina : … » (groupe), « Photo » (l'icône est ajoutée par la ligne). */
export function previewText(conversation: ConversationSummary, viewerId: string): string {
  const last = conversation.last_message
  if (!last) return conversation.is_group ? 'Nouveau groupe : dis bonjour !' : 'Pas encore de message'
  let prefix = ''
  if (last.sender_id === viewerId) prefix = 'Toi : '
  else if (conversation.is_group) {
    const sender = conversation.others.find((m) => m.user_id === last.sender_id)?.profile
    prefix = `${sender ? firstName(sender.display_name) : 'Quelqu’un'} : `
  }
  const text = last.body.replace(/\s+/g, ' ').trim()
  if (last.has_media) return `${prefix}${text || 'Photo'}`
  return `${prefix}${text}`
}

/** Filtre local (titre, noms et pseudos des membres), sans accents ni majuscules. */
export function filterConversations(list: ConversationSummary[], query: string): ConversationSummary[] {
  const needle = normalizeSearch(query)
  if (!needle) return list
  return list.filter((c) => {
    const haystack = [c.title, ...c.others.flatMap((m) => (m.profile ? [m.profile.display_name, m.profile.username] : [personName(null)]))]
    return haystack.some((value) => normalizeSearch(value).includes(needle))
  })
}
