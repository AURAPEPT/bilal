// Propriétaire : MOBILE-SOCIAL
/**
 * Fil d'une conversation ouverte (logique de conversation-view.tsx du site) :
 * - messages les plus récents (TanStack Query), historique vers le haut par curseur ;
 * - temps réel : INSERT filtré sur la conversation, DELETE (non filtrable : tri par id) ;
 *   rattrapage à la reconnexion, au retour au premier plan, et sondage si le canal est coupé ;
 * - envoi optimiste en file (ordre gardé), photo envoyée d'abord dans `message-media` ;
 * - « marquer comme lu » à l'ouverture puis au plus toutes les 4 s, pastille et liste à jour.
 */
import { useQuery, useQueryClient, type InfiniteData, type UseQueryResult } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AppState } from 'react-native'
import { MediaError, uploadMedia } from '@/lib/media'
import { queryKeys } from '@/lib/query'
import { APP_ERROR_MESSAGES, GENERIC_ERROR_MESSAGE, NETWORK_ERROR_MESSAGE, humanizeError, isNetworkError } from '@/shared/errors'
import { CANNOT_SEND_MESSAGE, MESSAGES_PAGE_MAX, type ChatPerson, type ConversationDetail, type MessagePage, type MessageView } from '@/shared/messages/types'
import { deleteMessage, fetchConversation, fetchMessages, markConversationRead, sendMessage } from './api'
import { markReadInInbox, type ConversationPage, type InboxData } from './inbox'
import { messageKeys } from './keys'
import { parseRealtimeMessage, useRealtimeChanges, type ChangeBinding, type LiveStatus } from './realtime'
import {
  addPending,
  confirmPending,
  discardPending,
  failPending,
  firstUnreadId,
  markDeleted,
  mergeServerMessages,
  oldestCursor,
  receiveMessage,
  retryPending,
  settleHydrating,
  syncStart,
  type ChatItem,
  type PendingItem,
} from './thread'
import type { ComposerDraft } from './ui/Composer'

const POLL_INTERVAL_MS = 15_000
const SYNC_MAX_ROUNDS = 4
const MARK_READ_THROTTLE_MS = 4_000

function localKey(): string {
  return `envoi-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

function uploadErrorMessage(error: unknown): string {
  if (isNetworkError(error)) return NETWORK_ERROR_MESSAGE
  if (error instanceof MediaError) return error.message
  return error instanceof Error && error.message ? humanizeError(error) : GENERIC_ERROR_MESSAGE
}

export type ThreadState = {
  conversation: ConversationDetail | null | undefined
  conversationQuery: UseQueryResult<ConversationDetail | null>
  latestQuery: UseQueryResult<MessagePage>
  items: ChatItem[]
  firstUnreadId: string | null
  hasOlder: boolean
  loadingOlder: boolean
  olderError: string | null
  loadOlder: () => Promise<void>
  refused: 'suspended' | 'cannot_send' | null
  live: LiveStatus
  send: (draft: ComposerDraft) => void
  retry: (key: string) => void
  discard: (key: string) => void
  remove: (message: MessageView) => Promise<string | null>
  members: ReadonlyMap<string, ChatPerson | null>
  refresh: () => Promise<void>
  /** Nouveaux messages des autres pendant que la personne lit plus haut. */
  onIncoming: (listener: ((count: number) => void) | null) => void
  /** Bas du fil visible (les nouveaux messages sont vus) ou non. */
  setAtBottom: (atBottom: boolean) => void
}

export function useThread(conversationId: string, viewerId: string): ThreadState {
  const queryClient = useQueryClient()

  const conversationQuery = useQuery({
    queryKey: messageKeys.detail(conversationId),
    queryFn: () => fetchConversation(conversationId, viewerId),
    enabled: Boolean(viewerId),
  })
  const latestQuery = useQuery({
    queryKey: messageKeys.latest(conversationId),
    queryFn: () => fetchMessages(conversationId),
    enabled: Boolean(viewerId),
    staleTime: 0,
    gcTime: 60_000,
    // Le fil local se met à jour en temps réel : pas de relecture automatique (rattrapage dédié).
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  const conversation = conversationQuery.data

  const [items, setItems] = useState<ChatItem[]>([])
  const [hasOlder, setHasOlder] = useState(false)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [olderError, setOlderError] = useState<string | null>(null)
  const [refused, setRefused] = useState<'suspended' | 'cannot_send' | null>(null)
  const [unreadMarker, setUnreadMarker] = useState<string | null>(null)

  const itemsRef = useRef<ChatItem[]>([])
  const commit = useCallback((next: ChatItem[]) => {
    itemsRef.current = next
    setItems(next)
  }, [])

  const members = useMemo(
    () => new Map<string, ChatPerson | null>((conversation?.members ?? []).map((m) => [m.user_id, m.profile])),
    [conversation?.members],
  )
  const membersRef = useRef(members)
  useEffect(() => {
    membersRef.current = members
  }, [members])

  /* ---------- Page initiale (et ses relectures) fusionnée dans le fil ---------- */

  const initialized = useRef(false)
  const latest = latestQuery.data
  useEffect(() => {
    if (!latest) return
    commit(mergeServerMessages(itemsRef.current, latest.messages).next)
    if (!initialized.current) {
      initialized.current = true
      setHasOlder(latest.hasMore)
    }
  }, [commit, latest])

  // Repère « Non lus », figé à l'ouverture.
  const markerSet = useRef(false)
  useEffect(() => {
    if (markerSet.current || !latest || !conversation) return
    markerSet.current = true
    setUnreadMarker(firstUnreadId(latest.messages, viewerId, conversation.my_last_read_at, conversation.was_unread))
  }, [conversation, latest, viewerId])

  /* ---------- Lecture ---------- */

  const atBottomRef = useRef(true)
  const markPending = useRef(false)
  const markTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastMark = useRef(0)

  const afterRead = useCallback(() => {
    queryClient.setQueryData<InfiniteData<ConversationPage, number>>(messageKeys.inbox(), (data) =>
      data ? (markReadInInbox(data as InboxData, conversationId) as InfiniteData<ConversationPage, number>) : data,
    )
    void queryClient.invalidateQueries({ queryKey: queryKeys.badges.messages(viewerId) })
  }, [conversationId, queryClient, viewerId])

  const markRead = useCallback(() => {
    if (AppState.currentState !== 'active' || !atBottomRef.current) {
      markPending.current = true
      return
    }
    markPending.current = false
    if (markTimer.current) return
    const wait = Math.max(0, lastMark.current + MARK_READ_THROTTLE_MS - Date.now())
    markTimer.current = setTimeout(() => {
      markTimer.current = null
      lastMark.current = Date.now()
      markConversationRead(conversationId).then(afterRead, () => undefined)
    }, wait)
  }, [afterRead, conversationId])

  const opened = useRef(false)
  useEffect(() => {
    if (opened.current || !conversation) return
    opened.current = true
    lastMark.current = Date.now()
    markConversationRead(conversationId).then(afterRead, () => undefined)
  }, [afterRead, conversation, conversationId])

  useEffect(
    () => () => {
      if (markTimer.current) clearTimeout(markTimer.current)
    },
    [],
  )

  const incomingListener = useRef<((count: number) => void) | null>(null)
  const noteIncoming = useCallback(
    (count: number) => {
      if (count <= 0) return
      incomingListener.current?.(count)
      markRead()
    },
    [markRead],
  )

  const setAtBottom = useCallback(
    (atBottom: boolean) => {
      atBottomRef.current = atBottom
      if (atBottom && markPending.current) markRead()
    },
    [markRead],
  )

  /* ---------- Rattrapage ---------- */

  const applyServer = useCallback(
    (messages: MessageView[]) => {
      const { next, added } = mergeServerMessages(itemsRef.current, messages)
      if (next !== itemsRef.current) commit(next)
      noteIncoming(added.filter((m) => m.sender_id !== viewerId).length)
    },
    [commit, noteIncoming, viewerId],
  )

  const syncBusy = useRef(false)
  const syncAgain = useRef(false)
  const syncNewer = useCallback(async (): Promise<void> => {
    if (syncBusy.current) {
      syncAgain.current = true
      return
    }
    syncBusy.current = true
    try {
      do {
        syncAgain.current = false
        const hydrating = new Set(itemsRef.current.filter((i) => i.type === 'message' && i.hydrating).map((i) => i.key))
        for (let round = 0; round < SYNC_MAX_ROUNDS; round++) {
          const after = syncStart(itemsRef.current)
          const page = await fetchMessages(conversationId, { after: after ?? undefined, limit: MESSAGES_PAGE_MAX })
          applyServer(page.messages)
          if (!after || !page.hasMore) break
        }
        if (hydrating.size > 0) {
          const settled = settleHydrating(itemsRef.current, hydrating)
          if (settled !== itemsRef.current) commit(settled)
        }
      } while (syncAgain.current)
    } catch {
      // Hors ligne : nouvel essai au prochain réveil ou sondage.
    } finally {
      syncBusy.current = false
    }
  }, [applyServer, commit, conversationId])

  const syncTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const scheduleSync = useCallback(() => {
    if (syncTimer.current) return
    syncTimer.current = setTimeout(() => {
      syncTimer.current = null
      void syncNewer()
    }, 400)
  }, [syncNewer])
  useEffect(
    () => () => {
      if (syncTimer.current) clearTimeout(syncTimer.current)
    },
    [],
  )

  /* ---------- Temps réel ---------- */

  const bindings = useMemo<ChangeBinding[]>(
    () => [
      { event: 'INSERT', table: 'messages', filter: `conversation_id=eq.${conversationId}` },
      { event: 'DELETE', table: 'messages' },
    ],
    [conversationId],
  )

  const live = useRealtimeChanges({
    channelName: `conversation:${conversationId}`,
    bindings,
    enabled: Boolean(viewerId) && conversation !== null,
    onResync: () => {
      void syncNewer()
      if (markPending.current) markRead()
    },
    onChange: (binding, payload) => {
      if (binding.event === 'DELETE') {
        const old = payload.old as Record<string, unknown> | undefined
        if (typeof old?.id === 'string') {
          const next = markDeleted(itemsRef.current, old.id)
          if (next !== itemsRef.current) commit(next)
        }
        return
      }
      const row = parseRealtimeMessage(payload.new)
      if (!row || row.conversation_id !== conversationId) return
      const result = receiveMessage(itemsRef.current, row, viewerId, membersRef.current)
      if (result.outcome === 'duplicate') return
      commit(result.next)
      if (result.needsSync) scheduleSync()
      if (result.outcome === 'added' && row.sender_id !== viewerId) noteIncoming(1)
    },
  })

  // Premier abonnement actif : rattrape ce qui a été écrit entre la lecture et l'abonnement.
  const firstLive = useRef(false)
  useEffect(() => {
    if (live !== 'live' || firstLive.current || !latest) return
    firstLive.current = true
    void syncNewer()
  }, [latest, live, syncNewer])

  // Repli sans temps réel : relecture toutes les 15 s (appli au premier plan).
  useEffect(() => {
    if (live !== 'offline' || !latest) return
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') void syncNewer()
    }, POLL_INTERVAL_MS)
    return () => clearInterval(timer)
  }, [latest, live, syncNewer])

  /* ---------- Historique ---------- */

  const olderBusy = useRef(false)
  const loadOlder = useCallback(async () => {
    if (olderBusy.current) return
    const cursor = oldestCursor(itemsRef.current)
    if (!cursor) {
      setHasOlder(false)
      return
    }
    olderBusy.current = true
    setLoadingOlder(true)
    setOlderError(null)
    try {
      const page = await fetchMessages(conversationId, { before: cursor })
      commit(mergeServerMessages(itemsRef.current, page.messages).next)
      setHasOlder(page.hasMore)
    } catch (error) {
      setOlderError(humanizeError(error))
    } finally {
      olderBusy.current = false
      setLoadingOlder(false)
    }
  }, [commit, conversationId])

  /* ---------- Envoi ---------- */

  const queue = useRef<Promise<void>>(Promise.resolve())

  const fail = useCallback(
    (key: string, error: string) => {
      const result = failPending(itemsRef.current, key, error, { conversationId, viewerId, me: membersRef.current.get(viewerId) ?? null })
      commit(result.next)
      if (result.needsSync) scheduleSync()
    },
    [commit, conversationId, scheduleSync, viewerId],
  )

  const deliver = useCallback(
    async (key: string) => {
      const item = itemsRef.current.find((i): i is PendingItem => i.type === 'pending' && i.key === key)
      if (!item) return
      let mediaPath: string | null = null
      if (item.file) {
        try {
          const [uploaded] = await uploadMedia('message-media', [item.file])
          mediaPath = uploaded?.path ?? null
        } catch (error) {
          fail(key, uploadErrorMessage(error))
          return
        }
      }
      try {
        const result = await sendMessage({ conversationId, body: item.body, mediaPath }, viewerId)
        if (result.ok) {
          commit(confirmPending(itemsRef.current, key, result.data))
          void queryClient.invalidateQueries({ queryKey: messageKeys.inbox() })
          return
        }
        if (result.error === CANNOT_SEND_MESSAGE) setRefused('cannot_send')
        else if (result.error === APP_ERROR_MESSAGES.account_suspended) setRefused('suspended')
        fail(key, result.error)
      } catch (error) {
        fail(key, humanizeError(error))
      }
    },
    [commit, conversationId, fail, queryClient, viewerId],
  )

  const enqueue = useCallback(
    (key: string) => {
      queue.current = queue.current.then(() => deliver(key)).catch(() => undefined)
    },
    [deliver],
  )

  const send = useCallback(
    (draft: ComposerDraft) => {
      const pending: PendingItem = {
        type: 'pending',
        key: localKey(),
        body: draft.body,
        file: draft.file,
        created_at: new Date().toISOString(),
        status: 'sending',
      }
      commit(addPending(itemsRef.current, pending))
      enqueue(pending.key)
    },
    [commit, enqueue],
  )

  const retry = useCallback(
    (key: string) => {
      commit(retryPending(itemsRef.current, key))
      enqueue(key)
    },
    [commit, enqueue],
  )

  const discard = useCallback((key: string) => commit(discardPending(itemsRef.current, key)), [commit])

  const remove = useCallback(
    async (message: MessageView): Promise<string | null> => {
      const result = await deleteMessage(message.id, viewerId).catch((error: unknown) => ({ ok: false as const, error: humanizeError(error) }))
      if (!result.ok) return result.error
      commit(markDeleted(itemsRef.current, message.id))
      void queryClient.invalidateQueries({ queryKey: messageKeys.inbox() })
      return null
    },
    [commit, queryClient, viewerId],
  )

  const refresh = useCallback(async () => {
    await Promise.all([conversationQuery.refetch(), syncNewer()])
  }, [conversationQuery, syncNewer])

  const onIncoming = useCallback((listener: ((count: number) => void) | null) => {
    incomingListener.current = listener
  }, [])

  return {
    conversation,
    conversationQuery,
    latestQuery,
    items,
    firstUnreadId: unreadMarker,
    hasOlder,
    loadingOlder,
    olderError,
    loadOlder,
    refused,
    live,
    send,
    retry,
    discard,
    remove,
    members,
    refresh,
    onIncoming,
    setAtBottom,
  }
}
