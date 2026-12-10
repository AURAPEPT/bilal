'use client'

import { useCallback, useDeferredValue, useEffect, useId, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSelectedLayoutSegment } from 'next/navigation'
import { Image as ImageIcon, MessageCircle, Search, SquarePen, UsersRound } from 'lucide-react'
import { Avatar, AvatarStack, Button, EmptyState, IconButton, Input, RelativeTime, useToast } from '@/components/ui'
import { loadConversations } from '@/lib/actions/messages'
import { cn } from '@/lib/cn'
import { humanizeError } from '@/lib/errors'
import { isConversationAddedNotification, parseRealtimeMessage, useRealtimeChanges, type ChangeBinding } from '@/lib/messages/realtime'
import { CONVERSATIONS_PAGE_SIZE, personName, type ConversationSummary } from '@/lib/messages/types'
import type { ProfileSummary } from '@/lib/profiles/types'
import { NewGroupSheet, NewMessageSheet, normalizeSearch } from './new-conversation-sheets'

export type ConversationListProps = {
  initial: ConversationSummary[]
  initialHasMore: boolean
  viewerId: string
  friends: ProfileSummary[]
}

function recency(c: ConversationSummary): number {
  return new Date(c.last_message_at ?? c.created_at).getTime()
}

function sortByRecency(list: ConversationSummary[]): ConversationSummary[] {
  return [...list].sort((a, b) => recency(b) - recency(a) || b.id.localeCompare(a.id))
}

/** Prénom (premier mot du nom affiché) pour les aperçus de groupe. */
function firstName(name: string): string {
  return name.split(/\s+/)[0] || name
}

function Preview({ conversation, viewerId }: { conversation: ConversationSummary; viewerId: string }) {
  const last = conversation.last_message
  if (!last) {
    return <>{conversation.is_group ? 'Nouveau groupe : dis bonjour !' : 'Pas encore de message'}</>
  }
  let prefix = ''
  if (last.sender_id === viewerId) prefix = 'Toi : '
  else if (conversation.is_group) {
    const sender = conversation.others.find((m) => m.user_id === last.sender_id)?.profile
    prefix = `${sender ? firstName(sender.display_name) : 'Quelqu’un'} : `
  }
  const text = last.body.replace(/\s+/g, ' ').trim()
  return (
    <>
      {prefix}
      {last.has_media ? (
        <>
          <ImageIcon aria-hidden="true" className="mr-1 inline size-4 -translate-y-px" />
          {text || 'Photo'}
        </>
      ) : (
        text
      )}
    </>
  )
}

function ConversationAvatar({ conversation }: { conversation: ConversationSummary }) {
  if (!conversation.is_group) {
    const profile = conversation.others[0]?.profile ?? null
    return (
      <Avatar src={profile?.avatar_url} name={personName(profile)} seed={profile?.username} size="lg" decorative />
    )
  }
  const people = conversation.others.map((m) => ({
    name: personName(m.profile),
    src: m.profile?.avatar_url,
    seed: m.profile?.username,
  }))
  return (
    <span aria-hidden="true" className="flex size-12 items-center">
      <AvatarStack people={people.length > 0 ? people : [{ name: conversation.title }]} max={2} size="sm" />
    </span>
  )
}

/**
 * Liste des conversations (volet gauche sur ordinateur, page entière sur mobile).
 * Temps réel : nouveaux messages de toutes MES conversations (RLS), ajout à un groupe.
 */
export function ConversationList({ initial, initialHasMore, viewerId, friends }: ConversationListProps) {
  const openId = useSelectedLayoutSegment()
  const router = useRouter()
  const toast = useToast()
  const headingId = useId()
  const searchId = useId()

  const [items, setItems] = useState(initial)
  const [prevInitial, setPrevInitial] = useState(initial)
  const [hasMore, setHasMore] = useState(initialHasMore)
  const [prevOpenId, setPrevOpenId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const deferredQuery = useDeferredValue(query)
  const [sheet, setSheet] = useState<'message' | 'group' | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)

  // Nouvelle liste venue du serveur (router.refresh, navigation) : on repart d'elle.
  if (initial !== prevInitial) {
    setPrevInitial(initial)
    setItems(initial)
    setHasMore(initialHasMore)
  }
  // Conversation ouverte : elle est lue (la page de la conversation gère la pastille).
  if (openId !== prevOpenId) {
    setPrevOpenId(openId)
    if (openId && items.some((c) => c.id === openId && c.unread)) {
      setItems(items.map((c) => (c.id === openId ? { ...c, unread: false } : c)))
    }
  }

  const itemsRef = useRef(items)
  const openIdRef = useRef(openId)
  useEffect(() => {
    itemsRef.current = items
    openIdRef.current = openId
  })

  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const scheduleRefresh = useCallback(() => {
    if (refreshTimer.current) return
    refreshTimer.current = setTimeout(() => {
      refreshTimer.current = null
      router.refresh()
    }, 1200)
  }, [router])
  useEffect(
    () => () => {
      if (refreshTimer.current) clearTimeout(refreshTimer.current)
    },
    [],
  )

  const bindings = useMemo<ChangeBinding[]>(
    () => [
      { event: 'INSERT', table: 'messages' },
      { event: 'INSERT', table: 'notifications', filter: `user_id=eq.${viewerId}` },
    ],
    [viewerId],
  )

  const reload = useCallback(async () => {
    try {
      const result = await loadConversations(Math.max(itemsRef.current.length, CONVERSATIONS_PAGE_SIZE))
      if (result.ok) {
        setItems(result.data.conversations)
        setHasMore(result.data.hasMore)
      }
    } catch {
      // Hors ligne : on réessaiera au prochain réveil.
    }
  }, [])

  const live = useRealtimeChanges({
    channelName: `inbox:${viewerId}`,
    bindings,
    onResync: reload,
    onChange: (binding, payload) => {
      if (binding.table === 'notifications') {
        // Ajout à un groupe de discussion : on recharge la liste. (Une nouvelle conversation
        // 1:1 apparaît avec son premier message, plus bas.)
        if (isConversationAddedNotification(payload.new, viewerId)) scheduleRefresh()
        return
      }
      const row = parseRealtimeMessage(payload.new)
      if (!row) return
      const current = itemsRef.current
      const existing = current.find((c) => c.id === row.conversation_id)
      if (!existing) {
        // Conversation inconnue (nouveau message privé, nouveau groupe) : relecture serveur.
        scheduleRefresh()
        return
      }
      // La pastille de la coquille est tenue par RealtimeMessagesBadge (compte exact).
      const becomesUnread = row.sender_id !== viewerId && row.conversation_id !== openIdRef.current
      setItems((prev) =>
        sortByRecency(
          prev.map((c) =>
            c.id === row.conversation_id
              ? {
                  ...c,
                  last_message_at: row.created_at,
                  unread: c.unread || becomesUnread,
                  last_message: {
                    id: row.id,
                    sender_id: row.sender_id,
                    body: row.body,
                    has_media: row.media_path !== null,
                    created_at: row.created_at,
                  },
                }
              : c,
          ),
        ),
      )
    },
  })

  // Repli sans temps réel : relecture de la liste toutes les 45 s (onglet visible).
  useEffect(() => {
    if (live !== 'offline') return
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void reload()
    }, 45_000)
    return () => clearInterval(timer)
  }, [live, reload])

  async function showMore() {
    setLoadingMore(true)
    try {
      const result = await loadConversations(items.length + CONVERSATIONS_PAGE_SIZE)
      if (!result.ok) toast.error('Impossible d’afficher plus de conversations', result.error)
      else {
        setItems(result.data.conversations)
        setHasMore(result.data.hasMore)
      }
    } catch (error) {
      toast.error('Impossible d’afficher plus de conversations', humanizeError(error))
    } finally {
      setLoadingMore(false)
    }
  }

  const filtered = useMemo(() => {
    const q = normalizeSearch(deferredQuery)
    if (!q) return items
    return items.filter((c) =>
      normalizeSearch(
        [c.title, ...c.others.map((m) => (m.profile ? `${m.profile.display_name} ${m.profile.username}` : ''))].join(' '),
      ).includes(q),
    )
  }, [items, deferredQuery])

  const Heading = openId ? 'h2' : 'h1'

  return (
    <section
      aria-labelledby={headingId}
      className={cn('flex min-w-0 flex-col lg:h-shell lg:overflow-hidden', openId && 'max-lg:hidden')}
    >
      <div className="flex min-h-11 items-center gap-2 px-4 pt-4 md:px-6 md:pt-6 lg:px-4">
        <Heading
          id={headingId}
          className="text-[1.75rem] leading-[1.1] font-extrabold tracking-[-0.025em] text-ink md:text-[2rem] lg:text-[1.75rem]"
        >
          Messages
        </Heading>
        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          <IconButton icon={UsersRound} label="Nouveau groupe" variant="secondary" onClick={() => setSheet('group')} />
          <IconButton icon={SquarePen} label="Nouveau message" variant="primary" onClick={() => setSheet('message')} />
        </div>
      </div>

      {items.length > 0 ? (
        <div className="px-4 pt-3 pb-2 md:px-6 lg:px-4">
          <label htmlFor={searchId} className="sr-only">
            Chercher une conversation
          </label>
          <Input
            id={searchId}
            type="search"
            icon={Search}
            pill
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Chercher une conversation"
            autoComplete="off"
          />
        </div>
      ) : null}

      <div className="min-h-0 flex-1 px-2 pb-6 md:px-4 lg:overflow-y-auto lg:px-2">
        {items.length === 0 ? (
          friends.length === 0 ? (
            <EmptyState
              icon={MessageCircle}
              tone="sky"
              title="Ajoute des amis pour discuter"
              description="Les messages se font entre ami·es : trouve des gens de ta ville ou de ton secteur, puis écris-leur."
              action={<Button href="/amis">Trouver des gens</Button>}
              className="mt-6"
            />
          ) : (
            <EmptyState
              icon={MessageCircle}
              tone="sky"
              title="Pas encore de message"
              description="Écris à un·e ami·e pour lancer la discussion."
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <Button icon={SquarePen} onClick={() => setSheet('message')}>
                    Nouveau message
                  </Button>
                  <Button href="/amis" variant="ghost">
                    Voir mes amis
                  </Button>
                </div>
              }
              className="mt-6"
            />
          )
        ) : (
          <>
            {filtered.length === 0 ? (
              <p role="status" className="px-3 py-6 text-center text-sm text-muted">
                Aucun résultat pour « {query.trim()} ». Vérifie l’orthographe ou essaie un mot plus large.
              </p>
            ) : (
              <ul className="flex flex-col gap-0.5" aria-label="Conversations">
                {filtered.map((conversation) => {
                  const active = conversation.id === openId
                  return (
                    <li key={conversation.id}>
                      <Link
                        href={`/messages/${conversation.id}`}
                        aria-current={active ? 'page' : undefined}
                        className={cn(
                          'flex items-center gap-3 rounded-2xl px-2.5 py-2.5 transition-colors duration-150',
                          active ? 'bg-surface-2' : 'hover:bg-surface-2',
                        )}
                      >
                        <ConversationAvatar conversation={conversation} />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-baseline gap-2">
                            <span
                              className={cn(
                                'min-w-0 truncate text-[0.9375rem] text-ink',
                                conversation.unread ? 'font-extrabold' : 'font-bold',
                              )}
                            >
                              {conversation.title}
                            </span>
                            {conversation.unread ? <span className="sr-only">, non lu</span> : null}
                            {conversation.last_message_at ? (
                              <span className="ml-auto shrink-0 text-xs text-muted">
                                <RelativeTime date={conversation.last_message_at} variant="compact" />
                              </span>
                            ) : null}
                          </span>
                          <span className="mt-0.5 flex items-center gap-2">
                            <span
                              className={cn(
                                'min-w-0 flex-1 truncate text-sm',
                                conversation.unread ? 'font-semibold text-ink' : 'text-muted',
                              )}
                            >
                              <Preview conversation={conversation} viewerId={viewerId} />
                            </span>
                            {conversation.unread ? (
                              <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-accent" />
                            ) : null}
                          </span>
                        </span>
                      </Link>
                    </li>
                  )
                })}
              </ul>
            )}
            {hasMore && !query ? (
              <div className="flex justify-center pt-3">
                <Button variant="ghost" size="sm" onClick={showMore} loading={loadingMore} loadingText="Chargement…">
                  Afficher plus de conversations
                </Button>
              </div>
            ) : null}
            {hasMore && query ? (
              <p className="px-3 pt-3 text-center text-xs text-muted">
                La recherche porte sur tes {items.length} conversations les plus récentes.
              </p>
            ) : null}
          </>
        )}
      </div>

      <NewMessageSheet open={sheet === 'message'} onOpenChange={(open) => setSheet(open ? 'message' : null)} friends={friends} />
      <NewGroupSheet open={sheet === 'group'} onOpenChange={(open) => setSheet(open ? 'group' : null)} friends={friends} />
    </section>
  )
}

/** Squelette du volet des conversations (masqué sur mobile quand une conversation est ouverte). */
export function ConversationListSkeleton() {
  return (
    <div
      aria-busy="true"
      className="flex flex-col gap-1 px-4 pt-4 md:px-6 md:pt-6 lg:h-shell lg:px-4 max-lg:group-has-[[data-conversation-view]]/messages:hidden"
    >
      <p role="status" className="sr-only">
        Chargement des conversations…
      </p>
      <div className="mb-4 h-9 w-40 animate-shimmer rounded-xl bg-surface-2" />
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="flex items-center gap-3 py-2.5">
          <div className="size-12 shrink-0 animate-shimmer rounded-[35%] bg-surface-2" />
          <div className="flex-1">
            <div className="h-4 w-2/5 animate-shimmer rounded-full bg-surface-2" />
            <div className="mt-2 h-3.5 w-4/5 animate-shimmer rounded-full bg-surface-2" />
          </div>
        </div>
      ))}
    </div>
  )
}

/** Volet des conversations quand leur lecture a échoué (les messages restent accessibles par URL). */
export function ConversationListError() {
  const router = useRouter()
  const [pending, setPending] = useState(false)
  return (
    <section aria-labelledby="titre-messages-erreur" className="flex min-w-0 flex-col px-4 pt-4 md:px-6 md:pt-6 lg:h-shell lg:px-4">
      <h2 id="titre-messages-erreur" className="text-[1.75rem] leading-[1.1] font-extrabold tracking-[-0.025em] text-ink">
        Messages
      </h2>
      <div className="pt-6">
        <EmptyState
          icon={MessageCircle}
          size="sm"
          title="Tes conversations n’ont pas pu s’afficher"
          description="Vérifie ta connexion et réessaie dans un instant."
          action={
            <Button
              variant="secondary"
              loading={pending}
              loadingText="Chargement…"
              onClick={() => {
                setPending(true)
                router.refresh()
                setTimeout(() => setPending(false), 1500)
              }}
            >
              Réessayer
            </Button>
          }
        />
      </div>
    </section>
  )
}
