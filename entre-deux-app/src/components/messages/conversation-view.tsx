'use client'

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  ArrowDown,
  ArrowLeft,
  Ban,
  EyeOff,
  Flag,
  Info,
  Lock,
  LogOut,
  ShieldCheck,
  UserPlus,
  UserRound,
  WifiOff,
} from 'lucide-react'
import { ReportDialog, type ReportTargetType } from '@/components/report/report-dialog'
import { useShellBadges } from '@/components/shell'
import {
  Avatar,
  AvatarStack,
  Button,
  ConfirmDialog,
  DropdownMenu,
  IconButton,
  Lightbox,
  Spinner,
  useToast,
  type DropdownMenuItem,
} from '@/components/ui'
import {
  blockConversationPartner,
  deleteMessage,
  leaveConversation,
  loadNewerMessages,
  loadOlderMessages,
  markConversationRead,
  sendMessage,
} from '@/lib/actions/messages'
import { APP_ERROR_MESSAGES, GENERIC_ERROR_MESSAGE, humanizeError, isNetworkError, NETWORK_ERROR_MESSAGE } from '@/lib/errors'
import { uploadMedia } from '@/lib/media/upload'
import { dayKey, formatDayLabel, useDisplayTimeZone, useMinuteNow } from '@/lib/messages/format'
import { parseRealtimeMessage, useRealtimeChanges, type ChangeBinding, type RealtimeMessageRow } from '@/lib/messages/realtime'
import {
  CANNOT_SEND_MESSAGE,
  GROUP_CHAT_MAX_MEMBERS,
  MESSAGES_PAGE_SIZE,
  UNAVAILABLE_ACCOUNT,
  personName,
  type ChatPerson,
  type ConversationDetail,
  type ConversationMemberView,
  type MessageCursor,
  type MessageView,
} from '@/lib/messages/types'
import type { ProfileSummary } from '@/lib/profiles/types'
import { AddMembersSheet, GroupInfoSheet } from './group-sheets'
import { MessageBubble, type BubblePosition, type ChatItem } from './message-bubble'
import { MessageComposer, type ComposerDraft } from './message-composer'

type MessageItem = Extract<ChatItem, { type: 'message' }>
type PendingItem = Extract<ChatItem, { type: 'pending' }>

/** Deux messages du même expéditeur à moins de 5 min forment une série (bulles groupées). */
const RUN_GAP_MS = 5 * 60_000
/** Distance (px) en dessous de laquelle on considère être « en bas » du fil. */
const NEAR_BOTTOM_PX = 96
/** Repli sans temps réel : relecture des nouveaux messages (onglet visible). */
const POLL_INTERVAL_MS = 15_000
/** Recouvrement des resynchronisations (transactions validées dans le désordre). */
const SYNC_OVERLAP_MS = 10_000
const SYNC_MAX_ROUNDS = 4
/** Au plus un « marquer comme lu » toutes les 4 s pendant une discussion active. */
const MARK_READ_THROTTLE_MS = 4_000
const NIL_UUID = '00000000-0000-0000-0000-000000000000'

/* ---------------------------------------------------------------------------
   Utilitaires purs
--------------------------------------------------------------------------- */

/** Horodatage (ms) d'une date ISO, tolérant au format texte de Postgres. */
function toTimestamp(iso: string): number {
  const direct = Date.parse(iso)
  if (!Number.isNaN(direct)) return direct
  const fixed = Date.parse(iso.replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00'))
  return Number.isNaN(fixed) ? 0 : fixed
}

function normalizeIso(iso: string): string {
  return Number.isNaN(Date.parse(iso)) ? new Date(toTimestamp(iso) || Date.now()).toISOString() : iso
}

function compareMessages(a: MessageView, b: MessageView): number {
  const diff = toTimestamp(a.created_at) - toTimestamp(b.created_at)
  if (diff !== 0) return diff
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

/** Messages confirmés triés (date, id), puis envois en cours dans l'ordre d'envoi. */
function sortItems(items: ChatItem[]): ChatItem[] {
  const confirmed = items.filter((i): i is MessageItem => i.type === 'message').sort((a, b) => compareMessages(a.message, b.message))
  return [...confirmed, ...items.filter((i) => i.type === 'pending')]
}

function toItem(message: MessageView): MessageItem {
  return { type: 'message', key: message.id, message }
}

/** Fusionne des messages venus du serveur (données complètes, photo signée) dans le fil. */
function mergeServerMessages(items: ChatItem[], incoming: MessageView[]): { next: ChatItem[]; added: MessageView[] } {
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

/** Point de départ d'une resynchronisation : dernier message connu (moins un recouvrement). */
function syncStart(items: ChatItem[]): MessageCursor | null {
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

type Row =
  | { kind: 'day'; key: string; label: string; live: boolean }
  | { kind: 'unread'; key: string; live: boolean }
  | { kind: 'item'; key: string; item: ChatItem; senderId: string; position: BubblePosition; live: boolean }

/** Lignes du fil : séparateurs de jour, repère « Non lus », bulles groupées par série. */
function buildRows(
  items: ChatItem[],
  opts: { viewerId: string; timeZone: string; now: number | null; boundary: MessageView | null; firstUnreadId: string | null },
): Row[] {
  const meta = items.map((item) => {
    const createdAt = item.type === 'message' ? item.message.created_at : item.created_at
    return {
      item,
      createdAt,
      senderId: item.type === 'message' ? item.message.sender_id : opts.viewerId,
      time: toTimestamp(createdAt),
      day: dayKey(createdAt, opts.timeZone),
      unreadStart: item.type === 'message' && item.message.id === opts.firstUnreadId,
      // « Direct » : arrivé après l'ouverture (annoncé par la région live).
      live: item.type === 'pending' || opts.boundary === null || compareMessages(item.message, opts.boundary) > 0,
    }
  })
  const startsRun = meta.map((m, i) => {
    if (i === 0) return true
    const prev = meta[i - 1]
    return prev.senderId !== m.senderId || prev.day !== m.day || m.time - prev.time > RUN_GAP_MS || m.unreadStart
  })
  const rows: Row[] = []
  meta.forEach((m, i) => {
    if (i === 0 || meta[i - 1].day !== m.day) {
      rows.push({ kind: 'day', key: `day-${m.day}`, label: formatDayLabel(m.createdAt, opts.timeZone, opts.now), live: m.live })
    }
    if (m.unreadStart && i > 0) rows.push({ kind: 'unread', key: 'unread', live: m.live })
    rows.push({
      kind: 'item',
      key: m.item.key,
      item: m.item,
      senderId: m.senderId,
      position: { first: startsRun[i], last: i === meta.length - 1 || startsRun[i + 1] },
      live: m.live,
    })
  })
  return rows
}

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** Clé locale d'un envoi (crypto.randomUUID n'existe qu'en contexte sécurisé). */
function localKey(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

function uploadErrorMessage(error: unknown): string {
  if (isNetworkError(error)) return NETWORK_ERROR_MESSAGE
  return error instanceof Error && error.message ? error.message : GENERIC_ERROR_MESSAGE
}

/* ---------------------------------------------------------------------------
   Sous-composants
--------------------------------------------------------------------------- */

function ReadOnlyNotice({ icon: Icon, children }: { icon: typeof Lock; children: ReactNode }) {
  return (
    <div
      role="status"
      className="flex shrink-0 items-start gap-3 border-t border-line bg-surface-2 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] text-sm text-muted md:px-6"
    >
      <Icon aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}

function ConversationStart({ conversation }: { conversation: ConversationDetail }) {
  const others = conversation.members.slice(1)
  const other = conversation.other?.profile ?? null
  return (
    <div className="flex flex-col items-center gap-2 px-6 pt-6 pb-4 text-center">
      {conversation.is_group ? (
        <AvatarStack
          people={others.map((m) => ({ name: personName(m.profile), src: m.profile?.avatar_url, seed: m.profile?.username }))}
          max={3}
          size="md"
        />
      ) : (
        <Avatar src={other?.avatar_url} name={personName(other)} seed={other?.username} size="xl" decorative />
      )}
      <p className="font-extrabold text-ink">
        {conversation.is_group ? `Début du groupe « ${conversation.title} »` : `Début de ta conversation avec ${personName(other)}`}
      </p>
      <p className="flex max-w-sm items-start gap-1.5 text-left text-xs text-muted">
        <ShieldCheck aria-hidden="true" className="mt-px size-4 shrink-0" />
        <span>
          Ne partage jamais tes codes, ni tes coordonnées bancaires, ni de photo de tes papiers. Un message louche ? Signale-le
          depuis son menu.
        </span>
      </p>
    </div>
  )
}

/* ---------------------------------------------------------------------------
   Vue d'une conversation
--------------------------------------------------------------------------- */

export type ConversationViewProps = {
  conversation: ConversationDetail
  /** Messages les plus récents, du plus ancien au plus récent. */
  initialMessages: MessageView[]
  initialHasMore: boolean
  viewerId: string
  /** Ami·es (ajout de membres à un groupe) ; vide pour une conversation 1:1. */
  friends: ProfileSummary[]
  /** Compte suspendu : lecture seule. */
  suspended: boolean
}

/**
 * Conversation ouverte : en-tête et menu, fil de messages (historique paginé vers le haut,
 * nouveaux messages en temps réel annoncés par une région live), composeur avec envoi
 * optimiste (photo comprise), suppression et signalement.
 *
 * Temps réel : canal `conversation:<id>` (INSERT filtré sur la conversation ; RLS côté
 * serveur), chaque événement est revérifié ici. Coupure → repli par sondage (15 s) et
 * resynchronisation au retour (réseau, onglet, abonnement).
 */
export function ConversationView({
  conversation,
  initialMessages,
  initialHasMore,
  viewerId,
  friends,
  suspended,
}: ConversationViewProps) {
  const router = useRouter()
  const toast = useToast()
  const { setUnreadMessages } = useShellBadges()
  const timeZone = useDisplayTimeZone()
  const now = useMinuteNow()
  const conversationId = conversation.id

  const [items, setItems] = useState<ChatItem[]>(() => initialMessages.map(toItem))
  const [prevInitial, setPrevInitial] = useState(initialMessages)
  const [hasOlder, setHasOlder] = useState(initialHasMore)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [olderError, setOlderError] = useState<string | null>(null)
  const [refused, setRefused] = useState<'suspended' | 'cannot_send' | null>(null)
  const [pinned, setPinned] = useState(true)
  const [unseen, setUnseen] = useState(0)
  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null)
  const [dialog, setDialog] = useState<'info' | 'add' | 'leave' | 'block' | null>(null)
  const [toDelete, setToDelete] = useState<MessageView | null>(null)
  const [report, setReport] = useState<{ type: ReportTargetType; id: string; label: string } | null>(null)
  const [reportOpen, setReportOpen] = useState(false)

  // Figés à l'ouverture : frontière historique / direct, premier message non lu.
  const [opening] = useState(() => {
    const lastRead = conversation.my_last_read_at ? toTimestamp(conversation.my_last_read_at) : null
    const firstUnread = conversation.was_unread
      ? initialMessages.find((m) => m.sender_id !== viewerId && (lastRead === null || toTimestamp(m.created_at) > lastRead))
      : undefined
    return { boundary: initialMessages.at(-1) ?? null, firstUnreadId: firstUnread?.id ?? null }
  })

  // Nouvelle page venue du serveur (router.refresh après un ajout de membres…) : fusion.
  if (initialMessages !== prevInitial) {
    setPrevInitial(initialMessages)
    setItems(mergeServerMessages(items, initialMessages).next)
  }

  const membersById = useMemo(
    () => new Map<string, ChatPerson | null>(conversation.members.map((m) => [m.user_id, m.profile])),
    [conversation.members],
  )

  /* Références lues par les rappels asynchrones (temps réel, envois, sondage). */
  const itemsRef = useRef(items)
  const membersRef = useRef(membersById)
  const scrollRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const topRef = useRef<HTMLDivElement>(null)
  const pinnedRef = useRef(true)
  const stickNextRef = useRef(false)
  const lastKeyRef = useRef<string | null>(items.at(-1)?.key ?? null)
  const prependAnchorRef = useRef<{ height: number; top: number } | null>(null)
  const readyRef = useRef(false)
  const queueRef = useRef<Promise<void>>(Promise.resolve())
  const syncBusyRef = useRef(false)
  const syncAgainRef = useRef(false)
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const markTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const markPendingRef = useRef(false)
  const lastMarkRef = useRef(0)
  const openedRef = useRef(false)
  const firstLiveRef = useRef(false)
  const previewsRef = useRef<Set<string>>(new Set())

  useLayoutEffect(() => {
    itemsRef.current = items
    membersRef.current = membersById
  })

  const commit = useCallback((next: ChatItem[]) => {
    itemsRef.current = next
    setItems(next)
  }, [])

  /* -------------------------------------------------------------------------
     Lecture : « marquer comme lu » (ouverture, puis messages vus) et pastille
  ------------------------------------------------------------------------- */

  const markRead = useCallback(() => {
    if (document.visibilityState !== 'visible' || !pinnedRef.current) {
      // Message pas encore vu (onglet caché, lecture plus haut) : on attendra.
      markPendingRef.current = true
      return
    }
    markPendingRef.current = false
    if (markTimerRef.current) return
    const wait = Math.max(0, lastMarkRef.current + MARK_READ_THROTTLE_MS - Date.now())
    markTimerRef.current = setTimeout(() => {
      markTimerRef.current = null
      lastMarkRef.current = Date.now()
      markConversationRead(conversationId)
        .then((result) => {
          if (result.ok && result.data.unread !== null) setUnreadMessages(result.data.unread)
        })
        .catch(() => undefined)
    }, wait)
  }, [conversationId, setUnreadMessages])

  useEffect(() => {
    if (openedRef.current) return
    openedRef.current = true
    lastMarkRef.current = Date.now()
    markConversationRead(conversationId)
      .then((result) => {
        if (!result.ok) return
        if (result.data.unread !== null) setUnreadMessages(result.data.unread)
        else if (conversation.was_unread) setUnreadMessages((n) => n - 1)
      })
      .catch(() => undefined)
  }, [conversationId, conversation.was_unread, setUnreadMessages])

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && markPendingRef.current) markRead()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      if (markTimerRef.current) clearTimeout(markTimerRef.current)
      if (syncTimerRef.current) clearTimeout(syncTimerRef.current)
    }
  }, [markRead])

  /** Nouveaux messages d'autres membres : compteur « nouveaux messages » et lecture. */
  const noteIncoming = useCallback(
    (count: number) => {
      if (count <= 0) return
      if (!pinnedRef.current) setUnseen((n) => n + count)
      markRead()
    },
    [markRead],
  )

  /* -------------------------------------------------------------------------
     Synchronisation avec le serveur (rattrapage, photos, repli sans temps réel)
  ------------------------------------------------------------------------- */

  const applyServer = useCallback(
    (messages: MessageView[]) => {
      const { next, added } = mergeServerMessages(itemsRef.current, messages)
      if (next !== itemsRef.current) commit(next)
      noteIncoming(added.filter((m) => m.sender_id !== viewerId).length)
    },
    [commit, noteIncoming, viewerId],
  )

  /** Une passe de rattrapage : messages postérieurs au dernier connu (avec recouvrement). */
  const syncOnce = useCallback(async (): Promise<void> => {
    const hydrating = new Set(itemsRef.current.filter((i) => i.type === 'message' && i.hydrating).map((i) => i.key))
    for (let round = 0; round < SYNC_MAX_ROUNDS; round++) {
      const after = syncStart(itemsRef.current)
      const result = await loadNewerMessages(conversationId, after)
      if (!result.ok) return
      applyServer(result.data.messages)
      if (!after || !result.data.hasMore) break
    }
    // Messages reçus en direct que le serveur ne renvoie plus (supprimés, masqués) : photo indisponible.
    if (hydrating.size > 0) {
      const current = itemsRef.current
      if (current.some((i) => i.type === 'message' && i.hydrating && hydrating.has(i.key))) {
        commit(current.map((i) => (i.type === 'message' && i.hydrating && hydrating.has(i.key) ? { ...i, hydrating: false } : i)))
      }
    }
  }, [applyServer, commit, conversationId])

  /** Rattrapage sérialisé : une demande pendant une passe en relance une après elle. */
  const syncNewer = useCallback(async (): Promise<void> => {
    if (syncBusyRef.current) {
      syncAgainRef.current = true
      return
    }
    syncBusyRef.current = true
    try {
      do {
        syncAgainRef.current = false
        await syncOnce()
      } while (syncAgainRef.current)
    } catch {
      // Hors ligne : on réessaiera au prochain réveil ou sondage.
    } finally {
      syncBusyRef.current = false
    }
  }, [syncOnce])

  const scheduleSync = useCallback(() => {
    if (syncTimerRef.current) return
    syncTimerRef.current = setTimeout(() => {
      syncTimerRef.current = null
      void syncNewer()
    }, 400)
  }, [syncNewer])

  /* -------------------------------------------------------------------------
     Temps réel
  ------------------------------------------------------------------------- */

  const markDeleted = useCallback(
    (id: string) => {
      const current = itemsRef.current
      const index = current.findIndex((i) => i.type === 'message' && i.message.id === id)
      if (index < 0) return
      const item = current[index] as MessageItem
      if (item.deleted) return
      const next = [...current]
      next[index] = { ...item, deleted: true, hydrating: false, message: { ...item.message, body: '', media: null } }
      commit(next)
      const url = item.message.media?.url
      if (url) setLightboxUrl((open) => (open === url ? null : open))
    },
    [commit],
  )

  const receive = useCallback(
    (row: RealtimeMessageRow) => {
      const current = itemsRef.current
      if (current.some((i) => (i.type === 'message' ? i.message.id === row.id : i.echo?.id === row.id))) return
      if (row.sender_id === viewerId) {
        // Écho de notre propre envoi : on le rattache à l'envoi en cours plutôt que de le doubler.
        const index = current.findIndex(
          (i) => i.type === 'pending' && i.status === 'sending' && !i.echo && i.body === row.body && Boolean(i.file) === Boolean(row.media_path),
        )
        if (index >= 0) {
          const next = [...current]
          next[index] = { ...(current[index] as PendingItem), echo: { id: row.id, created_at: row.created_at } }
          commit(next)
          return
        }
      }
      const known = membersRef.current.has(row.sender_id)
      const needsData = Boolean(row.media_path) || !known
      const message: MessageView = {
        id: row.id,
        conversation_id: row.conversation_id,
        sender_id: row.sender_id,
        sender: membersRef.current.get(row.sender_id) ?? null,
        body: row.body,
        media: row.media_path ? { kind: 'image', url: null } : null,
        created_at: normalizeIso(row.created_at),
      }
      commit(sortItems([...current, { type: 'message', key: row.id, message, hydrating: needsData }]))
      // Photo à signer ou membre inconnu (ajouté depuis l'ouverture) : données complètes.
      if (needsData) scheduleSync()
      if (row.sender_id !== viewerId) noteIncoming(1)
    },
    [commit, noteIncoming, scheduleSync, viewerId],
  )

  const bindings = useMemo<ChangeBinding[]>(
    () => [
      { event: 'INSERT', table: 'messages', filter: `conversation_id=eq.${conversationId}` },
      // Les suppressions ne sont pas filtrables (seule la clé est transmise) : tri local par id.
      { event: 'DELETE', table: 'messages' },
    ],
    [conversationId],
  )

  const live = useRealtimeChanges({
    channelName: `conversation:${conversationId}`,
    bindings,
    onResync: () => void syncNewer(),
    onChange: (binding, payload) => {
      if (binding.event === 'DELETE') {
        const old = payload.old as Record<string, unknown> | undefined
        if (typeof old?.id === 'string') markDeleted(old.id)
        return
      }
      const row = parseRealtimeMessage(payload.new)
      // Défense en profondeur : on ne garde que les messages de CETTE conversation.
      if (row && row.conversation_id === conversationId) receive(row)
    },
  })

  // Premier abonnement actif : rattrape les messages écrits entre le rendu serveur et l'abonnement.
  useEffect(() => {
    if (live !== 'live' || firstLiveRef.current) return
    firstLiveRef.current = true
    void syncNewer()
  }, [live, syncNewer])

  // Repli sans temps réel : relecture toutes les 15 s (onglet visible).
  useEffect(() => {
    if (live !== 'offline') return
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void syncNewer()
    }, POLL_INTERVAL_MS)
    return () => clearInterval(timer)
  }, [live, syncNewer])

  /* -------------------------------------------------------------------------
     Défilement
  ------------------------------------------------------------------------- */

  const scrollToBottom = useCallback((smooth: boolean) => {
    const el = scrollRef.current
    if (!el) return
    el.scrollTo({ top: el.scrollHeight, behavior: smooth && !prefersReducedMotion() ? 'smooth' : 'auto' })
  }, [])

  // Ouverture : en bas du fil.
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
    readyRef.current = true
  }, [])

  // Après chaque changement du fil : ancre lors d'un chargement d'historique, sinon suivi du bas.
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const anchor = prependAnchorRef.current
    if (anchor) {
      prependAnchorRef.current = null
      el.scrollTop = anchor.top + (el.scrollHeight - anchor.height)
      return
    }
    const lastKey = items.at(-1)?.key ?? null
    const appended = lastKey !== lastKeyRef.current
    lastKeyRef.current = lastKey
    if (stickNextRef.current || (appended && pinnedRef.current)) {
      stickNextRef.current = false
      scrollToBottom(true)
    }
  }, [items, scrollToBottom])

  // Photos qui se chargent, composeur qui grandit, clavier : on reste en bas si on y était.
  useEffect(() => {
    const el = scrollRef.current
    const content = contentRef.current
    if (!el || !content || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      if (pinnedRef.current) el.scrollTop = el.scrollHeight
    })
    observer.observe(el)
    observer.observe(content)
    return () => observer.disconnect()
  }, [])

  function handleScroll() {
    const el = scrollRef.current
    if (!el) return
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight <= NEAR_BOTTOM_PX
    if (atBottom !== pinnedRef.current) {
      pinnedRef.current = atBottom
      setPinned(atBottom)
    }
    if (atBottom) {
      setUnseen(0)
      if (markPendingRef.current) markRead()
    }
  }

  function jumpToLatest() {
    pinnedRef.current = true
    setPinned(true)
    setUnseen(0)
    scrollToBottom(true)
    if (markPendingRef.current) markRead()
  }

  /* -------------------------------------------------------------------------
     Historique (vers le haut)
  ------------------------------------------------------------------------- */

  const loadOlder = useCallback(async () => {
    if (loadingOlder) return
    const oldest = itemsRef.current.find((i): i is MessageItem => i.type === 'message')
    if (!oldest) {
      setHasOlder(false)
      return
    }
    setLoadingOlder(true)
    setOlderError(null)
    try {
      const result = await loadOlderMessages(
        conversationId,
        { at: oldest.message.created_at, id: oldest.message.id },
        MESSAGES_PAGE_SIZE,
      )
      if (!result.ok) {
        setOlderError(result.error)
        return
      }
      const el = scrollRef.current
      if (el && result.data.messages.length > 0) prependAnchorRef.current = { height: el.scrollHeight, top: el.scrollTop }
      const { next } = mergeServerMessages(itemsRef.current, result.data.messages)
      commit(next)
      setHasOlder(result.data.hasMore)
    } catch (error) {
      setOlderError(humanizeError(error))
    } finally {
      setLoadingOlder(false)
    }
  }, [commit, conversationId, loadingOlder])

  // Chargement automatique quand le haut du fil approche (le bouton reste pour le clavier).
  useEffect(() => {
    const root = scrollRef.current
    const target = topRef.current
    if (!root || !target || !hasOlder || loadingOlder || olderError || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      (entries) => {
        if (readyRef.current && entries.some((e) => e.isIntersecting)) void loadOlder()
      },
      { root, rootMargin: '240px 0px 0px 0px' },
    )
    observer.observe(target)
    return () => observer.disconnect()
  }, [hasOlder, loadingOlder, olderError, loadOlder])

  /* -------------------------------------------------------------------------
     Envoi (optimiste, file d'attente pour garder l'ordre)
  ------------------------------------------------------------------------- */

  // Aperçus locaux (objets Blob) des envois : libérés quand l'envoi quitte le fil.
  useEffect(() => {
    const current = new Set(items.flatMap((i) => (i.type === 'pending' && i.previewUrl ? [i.previewUrl] : [])))
    for (const url of previewsRef.current) if (!current.has(url)) URL.revokeObjectURL(url)
    previewsRef.current = current
  }, [items])
  useEffect(
    () => () => {
      for (const url of previewsRef.current) URL.revokeObjectURL(url)
    },
    [],
  )

  const confirmPending = useCallback(
    (key: string, message: MessageView) => {
      const current = itemsRef.current
      const other = current.find((i) => i.type === 'message' && i.message.id === message.id && i.key !== key)
      const next = other
        ? current
            .filter((i) => i.key !== key)
            .map((i) => (i === other && i.type === 'message' && !i.deleted ? { ...i, message, hydrating: false } : i))
        : current.map((i): ChatItem => (i.key === key ? { type: 'message', key, message } : i))
      commit(sortItems(next))
    },
    [commit],
  )

  const failPending = useCallback(
    (key: string, error: string) => {
      const current = itemsRef.current
      const index = current.findIndex((i) => i.key === key)
      const item = current[index]
      if (!item || item.type !== 'pending') return
      const next = [...current]
      if (item.echo) {
        // Le message a bien été enregistré (vu en temps réel) : il est envoyé.
        next[index] = {
          type: 'message',
          key,
          hydrating: true,
          message: {
            id: item.echo.id,
            conversation_id: conversationId,
            sender_id: viewerId,
            sender: membersRef.current.get(viewerId) ?? null,
            body: item.body,
            media: item.file ? { kind: 'image', url: null } : null,
            created_at: normalizeIso(item.echo.created_at),
          },
        }
        commit(sortItems(next))
        scheduleSync()
        return
      }
      next[index] = { ...item, status: 'failed', error }
      commit(next)
    },
    [commit, conversationId, scheduleSync, viewerId],
  )

  const deliver = useCallback(
    async (key: string) => {
      const item = itemsRef.current.find((i): i is PendingItem => i.type === 'pending' && i.key === key)
      if (!item) return
      let mediaPath: string | undefined
      if (item.file) {
        try {
          mediaPath = (await uploadMedia('message-media', item.file)).path
        } catch (error) {
          failPending(key, uploadErrorMessage(error))
          return
        }
      }
      try {
        const result = await sendMessage({ conversationId, body: item.body, mediaPath })
        if (result.ok) {
          confirmPending(key, result.data)
          return
        }
        if (result.error === CANNOT_SEND_MESSAGE) setRefused('cannot_send')
        else if (result.error === APP_ERROR_MESSAGES.account_suspended) setRefused('suspended')
        failPending(key, result.error)
      } catch (error) {
        failPending(key, humanizeError(error))
      }
    },
    [confirmPending, conversationId, failPending],
  )

  const enqueue = useCallback(
    (key: string) => {
      queueRef.current = queueRef.current.then(() => deliver(key)).catch(() => undefined)
    },
    [deliver],
  )

  function send(draft: ComposerDraft) {
    const pending: PendingItem = {
      type: 'pending',
      key: `envoi-${localKey()}`,
      body: draft.body,
      file: draft.file,
      previewUrl: draft.file ? URL.createObjectURL(draft.file) : null,
      created_at: new Date().toISOString(),
      status: 'sending',
    }
    pinnedRef.current = true
    stickNextRef.current = true
    setPinned(true)
    setUnseen(0)
    setSelectedKey(null)
    commit([...itemsRef.current, pending])
    enqueue(pending.key)
  }

  function retry(key: string) {
    const current = itemsRef.current
    commit(current.map((i) => (i.key === key && i.type === 'pending' ? { ...i, status: 'sending', error: undefined } : i)))
    enqueue(key)
  }

  function discard(key: string) {
    commit(itemsRef.current.filter((i) => i.key !== key))
  }

  /* -------------------------------------------------------------------------
     Actions sur les messages et la conversation
  ------------------------------------------------------------------------- */

  async function copyText(text: string) {
    try {
      await navigator.clipboard.writeText(text)
      toast.success('Texte copié')
    } catch {
      toast.error('Impossible de copier le texte', 'Sélectionne-le puis copie-le à la main.')
    }
  }

  async function confirmDelete() {
    const message = toDelete
    if (!message) return
    try {
      const result = await deleteMessage(message.id)
      if (!result.ok) {
        toast.error('Le message n’a pas été supprimé', result.error)
        return
      }
      markDeleted(message.id)
      toast.success('Message supprimé')
    } catch (error) {
      toast.error('Le message n’a pas été supprimé', humanizeError(error))
    }
  }

  function openReport(type: ReportTargetType, id: string, label: string) {
    setReport({ type, id, label })
    setReportOpen(true)
  }

  function reportMember(member: ConversationMemberView) {
    if (!member.profile) return
    openReport('profile', member.user_id, `le profil de ${member.profile.display_name}`)
  }

  async function confirmLeave() {
    try {
      const result = await leaveConversation(conversationId)
      if (!result.ok) {
        toast.error(conversation.is_group ? 'Impossible de quitter le groupe' : 'Impossible de masquer la conversation', result.error)
        return false
      }
      toast.success(conversation.is_group ? 'Tu as quitté le groupe' : 'Conversation masquée')
      router.replace('/messages')
      router.refresh()
    } catch (error) {
      toast.error('Ça n’a pas marché', humanizeError(error))
      return false
    }
  }

  async function confirmBlock() {
    try {
      const result = await blockConversationPartner(conversationId)
      if (!result.ok) {
        toast.error('Le blocage n’a pas marché', result.error)
        return false
      }
      toast.success(`${otherName} est bloqué·e`, 'Tu peux la·le débloquer depuis tes paramètres.')
    } catch (error) {
      toast.error('Le blocage n’a pas marché', humanizeError(error))
      return false
    }
  }

  /* -------------------------------------------------------------------------
     Rendu
  ------------------------------------------------------------------------- */

  const isGroup = conversation.is_group
  const otherProfile = conversation.other?.profile ?? null
  const otherName = personName(otherProfile)
  const memberCount = conversation.members.length
  const others = conversation.members.filter((m) => m.user_id !== viewerId)

  const readOnly: 'suspended' | 'blocked' | 'cannot_send' | null =
    suspended || refused === 'suspended'
      ? 'suspended'
      : !isGroup && conversation.blocked_by_me
        ? 'blocked'
        : !conversation.can_send || refused === 'cannot_send'
          ? 'cannot_send'
          : null

  const rows = useMemo(
    () =>
      buildRows(items, {
        viewerId,
        timeZone,
        now,
        boundary: opening.boundary,
        firstUnreadId: opening.firstUnreadId,
      }),
    [items, viewerId, timeZone, now, opening],
  )

  const menuItems: DropdownMenuItem[] = isGroup
    ? [
        { label: 'Infos du groupe', icon: Info, onSelect: () => setDialog('info') },
        {
          label: 'Ajouter des membres',
          icon: UserPlus,
          onSelect: () => setDialog('add'),
          disabled: memberCount >= GROUP_CHAT_MAX_MEMBERS || readOnly === 'suspended',
        },
        { separator: true },
        { label: 'Quitter le groupe', icon: LogOut, tone: 'danger', onSelect: () => setDialog('leave') },
      ]
    : [
        ...(otherProfile
          ? ([
              { label: 'Voir le profil', icon: UserRound, href: `/u/${otherProfile.username}` },
              {
                label: `Signaler ${otherProfile.display_name}`,
                icon: Flag,
                onSelect: () => openReport('profile', otherProfile.id, `le profil de ${otherProfile.display_name}`),
              },
            ] satisfies DropdownMenuItem[])
          : []),
        ...(otherProfile && !conversation.blocked_by_me
          ? ([{ label: `Bloquer ${otherProfile.display_name}`, icon: Ban, tone: 'danger', onSelect: () => setDialog('block') }] satisfies DropdownMenuItem[])
          : []),
        ...(otherProfile ? ([{ separator: true }] satisfies DropdownMenuItem[]) : []),
        { label: 'Masquer la conversation', icon: EyeOff, onSelect: () => setDialog('leave') },
      ]

  function renderRow(row: Row) {
    if (row.kind === 'day') {
      return (
        <li key={row.key} className="flex justify-center px-4 pt-5 pb-1">
          <span className="rounded-full bg-surface-2 px-3 py-1 text-xs font-bold text-muted">{row.label}</span>
        </li>
      )
    }
    if (row.kind === 'unread') {
      return (
        <li key={row.key} className="flex items-center gap-3 px-4 pt-4 pb-1 md:px-6">
          <span aria-hidden="true" className="h-px flex-1 bg-accent/50" />
          <span className="text-xs font-extrabold text-accent-text">Non lus</span>
          <span aria-hidden="true" className="h-px flex-1 bg-accent/50" />
        </li>
      )
    }
    const { item } = row
    const mine = row.senderId === viewerId
    const sender = item.type === 'message' ? (item.message.sender ?? membersById.get(row.senderId) ?? null) : (membersById.get(viewerId) ?? null)
    return (
      <MessageBubble
        key={row.key}
        item={item}
        mine={mine}
        isGroup={isGroup}
        sender={sender}
        position={row.position}
        timeZone={timeZone}
        selected={selectedKey === row.key}
        onSelect={() => setSelectedKey((k) => (k === row.key ? null : row.key))}
        onOpenImage={setLightboxUrl}
        onMediaLoad={() => {
          const el = scrollRef.current
          if (el && pinnedRef.current) el.scrollTop = el.scrollHeight
        }}
        onCopy={copyText}
        onDelete={setToDelete}
        onReport={(message) => openReport('message', message.id, `le message de ${personName(sender)}`)}
        onRetry={retry}
        onDiscard={discard}
      />
    )
  }

  const historyRows = rows.filter((r) => !r.live)
  const liveRows = rows.filter((r) => r.live)

  return (
    <div data-conversation-view="" className="flex h-shell min-h-0 flex-col bg-bg pt-safe md:pt-0">
      {/* En-tête */}
      <header className="flex shrink-0 items-center gap-2 border-b border-line bg-surface px-2 py-2 md:px-4">
        <IconButton href="/messages" icon={ArrowLeft} label="Retour aux conversations" className="shrink-0 lg:hidden" />
        <div className="flex min-w-0 flex-1 items-center gap-3">
          {isGroup ? (
            <button
              type="button"
              onClick={() => setDialog('info')}
              className="shrink-0 cursor-pointer rounded-full"
              aria-label={`Infos du groupe ${conversation.title}`}
            >
              <AvatarStack
                people={others.map((m) => ({ name: personName(m.profile), src: m.profile?.avatar_url, seed: m.profile?.username }))}
                max={2}
                size="sm"
              />
            </button>
          ) : otherProfile ? (
            <Link href={`/u/${otherProfile.username}`} className="shrink-0 rounded-full" aria-label={`Voir le profil de ${otherName}`}>
              <Avatar src={otherProfile.avatar_url} name={otherName} seed={otherProfile.username} size="md" decorative />
            </Link>
          ) : (
            <Avatar name={UNAVAILABLE_ACCOUNT} size="md" decorative className="shrink-0" />
          )}
          <div className="min-w-0">
            <h1 className="truncate text-base leading-tight font-extrabold text-ink md:text-lg">{conversation.title}</h1>
            <p className="truncate text-xs text-muted">
              {isGroup ? (
                <button type="button" onClick={() => setDialog('info')} className="cursor-pointer underline-offset-2 hover:underline">
                  {memberCount} membres
                </button>
              ) : otherProfile ? (
                `@${otherProfile.username}`
              ) : (
                'Profil indisponible'
              )}
            </p>
          </div>
        </div>
        {isGroup ? (
          <IconButton icon={Info} label="Infos du groupe" onClick={() => setDialog('info')} className="shrink-0 max-sm:hidden" />
        ) : null}
        <DropdownMenu label="Options de la conversation" items={menuItems} align="end" triggerSize="md" className="shrink-0" />
      </header>

      {live === 'offline' ? (
        <p role="status" className="flex shrink-0 items-center justify-center gap-2 bg-warning-soft px-4 py-1.5 text-center text-xs font-semibold text-ink">
          <WifiOff aria-hidden="true" className="size-4 shrink-0" />
          Connexion instable : les nouveaux messages peuvent arriver avec un peu de retard.
        </p>
      ) : null}

      {/* Fil */}
      <div className="relative min-h-0 flex-1">
        <div
          ref={scrollRef}
          onScroll={handleScroll}
          className="h-full overflow-y-auto overscroll-contain [overflow-anchor:none]"
        >
          <div ref={contentRef} className="flex min-h-full flex-col justify-end pb-3">
            <div ref={topRef} className="flex min-h-14 flex-col items-center justify-center">
              {hasOlder ? (
                olderError ? (
                  <div role="alert" className="flex flex-col items-center gap-1 px-4 py-3 text-center text-sm text-muted">
                    <p>{olderError}</p>
                    <Button size="sm" variant="ghost" onClick={() => void loadOlder()}>
                      Réessayer
                    </Button>
                  </div>
                ) : loadingOlder ? (
                  <div className="py-4">
                    <Spinner label="Chargement des messages précédents…" />
                  </div>
                ) : (
                  <Button size="sm" variant="ghost" onClick={() => void loadOlder()} className="my-2">
                    Afficher les messages précédents
                  </Button>
                )
              ) : (
                <ConversationStart conversation={conversation} />
              )}
            </div>

            <ol aria-label="Messages" className="flex flex-col">
              {historyRows.map(renderRow)}
            </ol>
            <div role="log" aria-live="polite" aria-relevant="additions" aria-label="Nouveaux messages">
              <ol className="flex flex-col">{liveRows.map(renderRow)}</ol>
            </div>
          </div>
        </div>

        {!pinned ? (
          <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center">
            {unseen > 0 ? (
              <Button size="sm" icon={ArrowDown} onClick={jumpToLatest} className="pointer-events-auto shadow-pop">
                {unseen > 1 ? `${unseen} nouveaux messages` : 'Nouveau message'}
              </Button>
            ) : (
              <IconButton
                icon={ArrowDown}
                label="Aller aux derniers messages"
                variant="secondary"
                onClick={jumpToLatest}
                className="pointer-events-auto shadow-pop"
              />
            )}
          </div>
        ) : null}
      </div>

      {/* Composeur ou lecture seule */}
      {readOnly === 'suspended' ? (
        <ReadOnlyNotice icon={Lock}>
          <p className="font-bold text-ink">Ton compte est suspendu</p>
          <p>Tu peux lire tes messages, mais plus en envoyer pour l’instant.</p>
        </ReadOnlyNotice>
      ) : readOnly === 'blocked' ? (
        <ReadOnlyNotice icon={Ban}>
          <p className="font-bold text-ink">Tu as bloqué {otherName}</p>
          <p>
            Pour lui écrire à nouveau, débloque cette personne dans{' '}
            <Link href="/parametres#bloques" className="link">
              tes paramètres
            </Link>
            .
          </p>
        </ReadOnlyNotice>
      ) : readOnly === 'cannot_send' ? (
        <ReadOnlyNotice icon={Lock}>
          <p className="font-bold text-ink">{CANNOT_SEND_MESSAGE}</p>
          <p>{isGroup ? 'Tu ne fais plus partie de ce groupe.' : 'Les messages privés se font entre ami·es.'}</p>
        </ReadOnlyNotice>
      ) : (
        <MessageComposer
          key={conversationId}
          onSend={send}
          autoFocus
          placeholder={isGroup ? 'Écris au groupe…' : `Écris à ${otherName}…`}
        />
      )}

      {/* Fenêtres */}
      <Lightbox
        images={lightboxUrl ? [{ url: lightboxUrl, alt: 'Photo envoyée dans la conversation' }] : []}
        index={lightboxUrl ? 0 : null}
        onIndexChange={(index) => {
          if (index === null) setLightboxUrl(null)
        }}
      />

      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(open) => {
          if (!open) setToDelete(null)
        }}
        title="Supprimer ce message ?"
        description="Il disparaîtra pour tout le monde dans la conversation. Impossible de revenir en arrière."
        confirmLabel="Supprimer le message"
        cancelLabel="Garder le message"
        onConfirm={confirmDelete}
      />

      <ConfirmDialog
        open={dialog === 'leave'}
        onOpenChange={(open) => setDialog(open ? 'leave' : null)}
        title={isGroup ? `Quitter « ${conversation.title} » ?` : 'Masquer cette conversation ?'}
        description={
          isGroup
            ? 'Tu ne verras plus les messages du groupe.'
            : `Elle disparaît de ta liste. Si ${otherName} t’écrit à nouveau, elle réapparaîtra avec l’historique.`
        }
        confirmLabel={isGroup ? 'Quitter le groupe' : 'Masquer la conversation'}
        onConfirm={confirmLeave}
      />

      {!isGroup && otherProfile ? (
        <ConfirmDialog
          open={dialog === 'block'}
          onOpenChange={(open) => setDialog(open ? 'block' : null)}
          title={`Bloquer ${otherName} ?`}
          description="Cette personne ne pourra plus voir ton profil ni t’écrire. Elle ne sera pas prévenue."
          confirmLabel={`Bloquer ${otherName}`}
          onConfirm={confirmBlock}
        />
      ) : null}

      {isGroup ? (
        <>
          <GroupInfoSheet
            open={dialog === 'info'}
            onOpenChange={(open) => setDialog(open ? 'info' : null)}
            conversation={conversation}
            viewerId={viewerId}
            onReportMember={(member) => {
              setDialog(null)
              reportMember(member)
            }}
            onAddMembers={() => setDialog('add')}
            onLeave={() => setDialog('leave')}
          />
          <AddMembersSheet
            open={dialog === 'add'}
            onOpenChange={(open) => setDialog(open ? 'add' : null)}
            conversation={conversation}
            friends={friends}
          />
        </>
      ) : null}

      {report ? (
        <ReportDialog
          open={reportOpen}
          onOpenChange={setReportOpen}
          targetType={report.type}
          targetId={report.id}
          targetLabel={report.label}
        />
      ) : null}
    </div>
  )
}
