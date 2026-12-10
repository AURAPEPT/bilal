// Propriétaire : MOBILE-SOCIAL
/**
 * Fil d'une conversation : réducteur PUR des éléments affichés (messages confirmés, envois
 * en cours), porté de conversation-view.tsx du site.
 *
 * - Envoi optimiste : un élément `pending` apparaît tout de suite, puis devient un message
 *   confirmé (réponse du serveur) ; l'écho temps réel de son propre envoi est rattaché à
 *   l'envoi en cours au lieu de le doubler.
 * - Messages reçus en temps réel : ajoutés à leur place (date, id) ; ceux qui ont une photo
 *   ou un expéditeur inconnu sont « à compléter » (rattrapage serveur pour l'URL signée).
 * - Suppression : « Message supprimé » à la place du contenu.
 */
import type { PickedMedia } from '@/lib/media'
import type { ChatPerson, MessageCursor, MessageView } from '@/shared/messages/types'
import { dayKey, formatDayLabel, normalizeIso, toTimestamp } from './format'
import type { RealtimeMessageRow } from './realtime'

export type MessageItem = {
  type: 'message'
  key: string
  message: MessageView
  /** Supprimé pendant la session (« Message supprimé »). */
  deleted?: boolean
  /** Reçu en temps réel, en attente des données complètes (photo signée, profil). */
  hydrating?: boolean
}

export type PendingItem = {
  type: 'pending'
  key: string
  body: string
  /** Photo choisie (aperçu local par son `uri`). */
  file: PickedMedia | null
  created_at: string
  status: 'sending' | 'failed'
  error?: string
  /** Ligne reçue en temps réel pour cet envoi (le message existe déjà en base). */
  echo?: { id: string; created_at: string }
}

export type ChatItem = MessageItem | PendingItem

/** Deux messages du même expéditeur à moins de 5 min forment une série (bulles groupées). */
export const RUN_GAP_MS = 5 * 60_000
/** Recouvrement des rattrapages (transactions validées dans le désordre). */
export const SYNC_OVERLAP_MS = 10_000
const NIL_UUID = '00000000-0000-0000-0000-000000000000'

export function compareMessages(a: MessageView, b: MessageView): number {
  const diff = toTimestamp(a.created_at) - toTimestamp(b.created_at)
  if (diff !== 0) return diff
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

/** Messages confirmés triés (date, id), puis envois en cours dans l'ordre d'envoi. */
export function sortItems(items: ChatItem[]): ChatItem[] {
  const confirmed = items.filter((i): i is MessageItem => i.type === 'message').sort((a, b) => compareMessages(a.message, b.message))
  return [...confirmed, ...items.filter((i) => i.type === 'pending')]
}

export function toItem(message: MessageView): MessageItem {
  return { type: 'message', key: message.id, message }
}

/** Fusionne des messages venus du serveur (données complètes, photo signée) dans le fil. */
export function mergeServerMessages(items: ChatItem[], incoming: MessageView[]): { next: ChatItem[]; added: MessageView[] } {
  if (incoming.length === 0) return { next: items, added: [] }
  const fresh = new Map(incoming.map((m) => [m.id, m]))
  const next: ChatItem[] = []
  for (const item of items) {
    if (item.type === 'message') {
      const update = fresh.get(item.message.id)
      if (update) fresh.delete(item.message.id)
      next.push(update && !item.deleted ? { ...item, message: update, hydrating: false } : item)
    } else {
      const update = item.echo ? fresh.get(item.echo.id) : undefined
      if (update) {
        fresh.delete(update.id)
        next.push({ type: 'message', key: item.key, message: update })
      } else next.push(item)
    }
  }
  const added = [...fresh.values()]
  for (const message of added) next.push(toItem(message))
  return { next: sortItems(next), added }
}

/** Point de départ d'un rattrapage : dernier message connu, moins un recouvrement. */
export function syncStart(items: ChatItem[]): MessageCursor | null {
  let newest: number | null = null
  let oldestHydrating: number | null = null
  for (const item of items) {
    if (item.type !== 'message') continue
    const t = toTimestamp(item.message.created_at)
    if (newest === null || t > newest) newest = t
    if (item.hydrating && (oldestHydrating === null || t < oldestHydrating)) oldestHydrating = t
  }
  if (newest === null) return null
  const from = Math.min(newest - SYNC_OVERLAP_MS, oldestHydrating === null ? Infinity : oldestHydrating - 1_000)
  return { at: new Date(from).toISOString(), id: NIL_UUID }
}

/** Plus ancien message confirmé (curseur de l'historique). */
export function oldestCursor(items: ChatItem[]): MessageCursor | null {
  const oldest = items.find((i): i is MessageItem => i.type === 'message')
  return oldest ? { at: oldest.message.created_at, id: oldest.message.id } : null
}

export type ReceiveResult = {
  next: ChatItem[]
  /** Ce qui s'est passé : ignoré (doublon), rattaché à un envoi en cours, ou ajouté. */
  outcome: 'duplicate' | 'echo' | 'added'
  /** Ajouté sans données complètes (photo à signer, membre inconnu) : rattrapage à prévoir. */
  needsSync: boolean
}

/**
 * Réducteur du temps réel (INSERT sur `messages`) : ajoute la ligne reçue au fil.
 * `members` : profils connus de la conversation (pour afficher l'expéditeur tout de suite).
 */
export function receiveMessage(
  items: ChatItem[],
  row: RealtimeMessageRow,
  viewerId: string,
  members: ReadonlyMap<string, ChatPerson | null>,
): ReceiveResult {
  if (items.some((i) => (i.type === 'message' ? i.message.id === row.id : i.echo?.id === row.id))) {
    return { next: items, outcome: 'duplicate', needsSync: false }
  }
  if (row.sender_id === viewerId) {
    const index = items.findIndex(
      (i) => i.type === 'pending' && i.status === 'sending' && !i.echo && i.body === row.body && Boolean(i.file) === Boolean(row.media_path),
    )
    if (index >= 0) {
      const next = [...items]
      next[index] = { ...(items[index] as PendingItem), echo: { id: row.id, created_at: row.created_at } }
      return { next, outcome: 'echo', needsSync: false }
    }
  }
  const needsSync = Boolean(row.media_path) || !members.has(row.sender_id)
  const message: MessageView = {
    id: row.id,
    conversation_id: row.conversation_id,
    sender_id: row.sender_id,
    sender: members.get(row.sender_id) ?? null,
    body: row.body,
    media: row.media_path ? { kind: 'image', url: null } : null,
    created_at: normalizeIso(row.created_at),
  }
  return { next: sortItems([...items, { type: 'message', key: row.id, message, hydrating: needsSync }]), outcome: 'added', needsSync }
}

/** Remplace le contenu d'un message supprimé par « Message supprimé ». */
export function markDeleted(items: ChatItem[], id: string): ChatItem[] {
  const index = items.findIndex((i) => i.type === 'message' && i.message.id === id)
  if (index < 0) return items
  const item = items[index] as MessageItem
  if (item.deleted) return items
  const next = [...items]
  next[index] = { ...item, deleted: true, hydrating: false, message: { ...item.message, body: '', media: null } }
  return next
}

/** Nouvel envoi en cours (à la fin du fil). */
export function addPending(items: ChatItem[], pending: PendingItem): ChatItem[] {
  return [...items, pending]
}

/** Envoi confirmé par le serveur : l'élément devient le message (sans doublon avec un écho). */
export function confirmPending(items: ChatItem[], key: string, message: MessageView): ChatItem[] {
  const other = items.find((i) => i.type === 'message' && i.message.id === message.id && i.key !== key)
  const next = other
    ? items
        .filter((i) => i.key !== key)
        .map((i) => (i === other && i.type === 'message' && !i.deleted ? { ...i, message, hydrating: false } : i))
    : items.map((i): ChatItem => (i.key === key ? { type: 'message', key, message } : i))
  return sortItems(next)
}

/**
 * Envoi refusé ou interrompu. S'il y a eu un écho temps réel, le message existe : il devient
 * un message confirmé à compléter (`needsSync`). Sinon « Échec » avec Réessayer / Annuler.
 */
export function failPending(
  items: ChatItem[],
  key: string,
  error: string,
  ctx: { conversationId: string; viewerId: string; me: ChatPerson | null },
): { next: ChatItem[]; needsSync: boolean } {
  const index = items.findIndex((i) => i.key === key)
  const item = items[index]
  if (!item || item.type !== 'pending') return { next: items, needsSync: false }
  const next = [...items]
  if (item.echo) {
    next[index] = {
      type: 'message',
      key,
      hydrating: true,
      message: {
        id: item.echo.id,
        conversation_id: ctx.conversationId,
        sender_id: ctx.viewerId,
        sender: ctx.me,
        body: item.body,
        media: item.file ? { kind: 'image', url: null } : null,
        created_at: normalizeIso(item.echo.created_at),
      },
    }
    return { next: sortItems(next), needsSync: true }
  }
  next[index] = { ...item, status: 'failed', error }
  return { next, needsSync: false }
}

export function retryPending(items: ChatItem[], key: string): ChatItem[] {
  return items.map((i) => (i.key === key && i.type === 'pending' ? { ...i, status: 'sending' as const, error: undefined } : i))
}

export function discardPending(items: ChatItem[], key: string): ChatItem[] {
  return items.filter((i) => i.key !== key)
}

/** Fin d'un rattrapage : les messages « à compléter » que le serveur ne renvoie plus restent tels quels. */
export function settleHydrating(items: ChatItem[], keys: ReadonlySet<string>): ChatItem[] {
  if (!items.some((i) => i.type === 'message' && i.hydrating && keys.has(i.key))) return items
  return items.map((i) => (i.type === 'message' && i.hydrating && keys.has(i.key) ? { ...i, hydrating: false } : i))
}

/* ---------------------------------------------------------------------------
   Lignes affichées
--------------------------------------------------------------------------- */

export type BubblePosition = { first: boolean; last: boolean }

export type Row =
  | { kind: 'day'; key: string; label: string }
  | { kind: 'unread'; key: string }
  | { kind: 'item'; key: string; item: ChatItem; senderId: string; position: BubblePosition }

/** Lignes du fil : séparateurs de jour, repère « Non lus », bulles groupées par série. */
export function buildRows(items: ChatItem[], opts: { viewerId: string; now: number; firstUnreadId: string | null }): Row[] {
  const meta = items.map((item) => {
    const createdAt = item.type === 'message' ? item.message.created_at : item.created_at
    return {
      item,
      createdAt,
      senderId: item.type === 'message' ? item.message.sender_id : opts.viewerId,
      time: toTimestamp(createdAt),
      day: dayKey(createdAt),
      unreadStart: item.type === 'message' && item.message.id === opts.firstUnreadId,
    }
  })
  const startsRun = meta.map((m, i) => {
    if (i === 0) return true
    const prev = meta[i - 1]
    return prev.senderId !== m.senderId || prev.day !== m.day || m.time - prev.time > RUN_GAP_MS || m.unreadStart
  })
  const rows: Row[] = []
  meta.forEach((m, i) => {
    if (i === 0 || meta[i - 1].day !== m.day) rows.push({ kind: 'day', key: `day-${m.day}`, label: formatDayLabel(m.createdAt, opts.now) })
    if (m.unreadStart && i > 0) rows.push({ kind: 'unread', key: 'unread' })
    rows.push({
      kind: 'item',
      key: m.item.key,
      item: m.item,
      senderId: m.senderId,
      position: { first: startsRun[i], last: i === meta.length - 1 || startsRun[i + 1] },
    })
  })
  return rows
}

/** Premier message non lu à l'ouverture (repère « Non lus »), ou null. */
export function firstUnreadId(messages: MessageView[], viewerId: string, lastReadAt: string | null, wasUnread: boolean): string | null {
  if (!wasUnread) return null
  const lastRead = lastReadAt ? toTimestamp(lastReadAt) : null
  return messages.find((m) => m.sender_id !== viewerId && (lastRead === null || toTimestamp(m.created_at) > lastRead))?.id ?? null
}
