'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState, useTransition, type ReactNode } from 'react'
import {
  ArrowUp,
  BellRing,
  Briefcase,
  CheckCheck,
  Gavel,
  Heart,
  MessageCircle,
  MessagesSquare,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
  type LucideIcon,
} from 'lucide-react'
import { useShellBadges } from '@/components/shell'
import { Avatar } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { RelativeTime } from '@/components/ui/relative-time'
import { useToast } from '@/components/ui/toast'
import { loadMoreNotifications, markAllNotificationsRead } from '@/lib/actions/notifications'
import { cn } from '@/lib/cn'
import { humanizeError } from '@/lib/errors'
import type { NotificationPage, NotificationType, NotificationView } from '@/lib/profiles/notifications'
import { useNotificationInserts } from './realtime-badge'

const ICONS: Record<NotificationType, { icon: LucideIcon; tone: string }> = {
  friend_request: { icon: UserPlus, tone: 'bg-sky' },
  friend_accepted: { icon: UserCheck, tone: 'bg-mint' },
  post_like: { icon: Heart, tone: 'bg-rose' },
  post_comment: { icon: MessageCircle, tone: 'bg-sun' },
  offer_interest: { icon: Briefcase, tone: 'bg-tangerine' },
  community_request: { icon: Users, tone: 'bg-lilac' },
  community_approved: { icon: Users, tone: 'bg-mint' },
  conversation_added: { icon: MessagesSquare, tone: 'bg-sky' },
  moderation: { icon: Gavel, tone: 'bg-lilac' },
  report_resolved: { icon: ShieldCheck, tone: 'bg-mint' },
}

/** Texte de la notification (le nom de l'auteur en gras). */
function NotificationText({ item }: { item: NotificationView }) {
  const who = <strong className="font-semibold text-ink">{item.actor?.display_name ?? 'Quelqu’un'}</strong>
  const subject = item.subject ? <strong className="font-semibold text-ink">{item.subject}</strong> : null
  const texts: Record<NotificationType, ReactNode> = {
    friend_request: <>{who} veut t’ajouter en ami·e.</>,
    friend_accepted: <>{who} a accepté ta demande d’ami. Vous êtes maintenant ami·es.</>,
    post_like: <>{who} a aimé ton post.</>,
    post_comment: <>{who} a commenté ton post.</>,
    offer_interest: <>{who} est intéressé·e par ton bon plan.</>,
    community_request: subject ? (
      <>
        {who} demande à rejoindre {subject}.
      </>
    ) : (
      <>{who} demande à rejoindre ton groupe.</>
    ),
    community_approved: subject ? <>Ta demande pour rejoindre {subject} est acceptée. Bienvenue !</> : <>Ta demande pour rejoindre le groupe est acceptée. Bienvenue !</>,
    conversation_added: subject ? (
      <>
        {who} t’a ajouté·e à la conversation {subject}.
      </>
    ) : (
      <>{who} t’a ajouté·e à une conversation.</>
    ),
    moderation: <>L’équipe de modération a pris une décision qui te concerne. Consulte le détail et les recours possibles.</>,
    report_resolved: <>Ton signalement a été traité. Merci de nous aider à garder Entre-Deux sûr.</>,
  }
  return <>{texts[item.type]}</>
}

function NotificationItem({ item }: { item: NotificationView }) {
  const { icon: Icon, tone } = ICONS[item.type]
  const systemType = item.type === 'moderation' || item.type === 'report_resolved' || !item.actor
  return (
    <li>
      <Link
        href={item.href}
        className={cn(
          'flex min-h-16 items-start gap-3 rounded-2xl px-3 py-3 outline-offset-2 hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent',
          item.unread && 'bg-accent-soft/60',
        )}
      >
        <span className="relative shrink-0">
          {systemType || !item.actor ? (
            <span
              aria-hidden="true"
              className={cn('flex size-12 items-center justify-center rounded-2xl border-2 border-sticker-ink text-sticker-ink', tone)}
            >
              <Icon className="size-5" strokeWidth={2.25} />
            </span>
          ) : (
            <>
              <Avatar src={item.actor.avatar_url} name={item.actor.display_name} seed={item.actor.id} size="lg" decorative />
              <span
                aria-hidden="true"
                className={cn(
                  'absolute -bottom-1 -right-1 flex size-6 items-center justify-center rounded-full border-2 border-surface text-sticker-ink',
                  tone,
                )}
              >
                <Icon className="size-3" strokeWidth={2.5} />
              </span>
            </>
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[0.9375rem] text-ink">
            <NotificationText item={item} />
          </span>
          <span className="mt-0.5 block text-sm text-muted">
            <RelativeTime date={item.created_at} />
          </span>
        </span>
        {item.unread ? (
          <span className="mt-2 flex shrink-0 items-center">
            <span aria-hidden="true" className="size-2.5 rounded-full bg-accent" />
            <span className="sr-only">Non lue</span>
          </span>
        ) : null}
      </Link>
    </li>
  )
}

/**
 * Liste des notifications : marque tout comme lu à l'ouverture (la pastille repasse à 0,
 * les nouvelles restent surlignées), « Voir plus », et bouton « Nouvelles notifications »
 * quand il en arrive pendant la lecture (Realtime).
 */
export function NotificationList({ initial, userId }: { initial: NotificationPage; userId: string }) {
  const router = useRouter()
  const toast = useToast()
  const { setUnreadNotifications } = useShellBadges()
  const [items, setItems] = useState(initial.items)
  const [cursor, setCursor] = useState(initial.nextCursor)
  const [prevInitial, setPrevInitial] = useState(initial)
  const [incoming, setIncoming] = useState(0)
  const [loadingMore, startLoadMore] = useTransition()
  const [marking, startMarking] = useTransition()
  const [refreshing, startRefresh] = useTransition()

  // Nouvelle première page envoyée par le serveur (après router.refresh()) : on repart d'elle.
  if (prevInitial !== initial) {
    setPrevInitial(initial)
    setItems(initial.items)
    setCursor(initial.nextCursor)
    setIncoming(0)
  }

  const hasUnreadInInitial = initial.items.some((item) => item.unread)

  // Ouverture de la page : tout est lu (la pastille de la coquille repasse à 0).
  useEffect(() => {
    if (!hasUnreadInInitial) {
      setUnreadNotifications(0)
      return
    }
    let cancelled = false
    void markAllNotificationsRead().then((result) => {
      if (!cancelled && result.ok) setUnreadNotifications(0)
    })
    return () => {
      cancelled = true
    }
  }, [initial, hasUnreadInInitial, setUnreadNotifications])

  useNotificationInserts(() => setIncoming((count) => count + 1), userId)

  const loadMore = () => {
    if (!cursor) return
    startLoadMore(async () => {
      try {
        const result = await loadMoreNotifications(cursor)
        if (!result.ok) {
          toast.error(result.error)
          return
        }
        setItems((current) => {
          const seen = new Set(current.map((item) => item.id))
          return [...current, ...result.data.items.filter((item) => !seen.has(item.id))]
        })
        setCursor(result.data.nextCursor)
      } catch (error) {
        toast.error(humanizeError(error))
      }
    })
  }

  const markAll = () =>
    startMarking(async () => {
      const result = await markAllNotificationsRead().catch((error) => ({ ok: false as const, error: humanizeError(error) }))
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      setItems((current) => current.map((item) => (item.unread ? { ...item, unread: false } : item)))
      setUnreadNotifications(0)
    })

  const showIncoming = () => startRefresh(() => router.refresh())

  const anyUnread = items.some((item) => item.unread)

  return (
    <div className="pb-10">
      <div aria-live="polite">
        {incoming > 0 ? (
          <div className="sticky top-2 z-10 flex justify-center py-2">
            <Button size="sm" icon={ArrowUp} loading={refreshing} onClick={showIncoming} className="shadow-pop">
              {incoming > 1 ? `${incoming} nouvelles notifications` : 'Nouvelle notification'}
            </Button>
          </div>
        ) : null}
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon={BellRing}
          tone="sun"
          title="Rien de neuf pour l’instant"
          description="On te prévient dès que quelqu’un réagit à tes posts ou t’écrit."
          className="py-10"
        />
      ) : (
        <>
          <div className="flex justify-end pb-2">
            <Button variant="ghost" size="sm" icon={CheckCheck} loading={marking} disabled={!anyUnread} onClick={markAll}>
              Tout marquer comme lu
            </Button>
          </div>
          <ul aria-label="Notifications" className="flex flex-col gap-1">
            {items.map((item) => (
              <NotificationItem key={item.id} item={item} />
            ))}
          </ul>
          {cursor ? (
            <div className="flex justify-center pt-4">
              <Button variant="secondary" loading={loadingMore} loadingText="Chargement…" onClick={loadMore}>
                Voir plus
              </Button>
            </div>
          ) : null}
        </>
      )}
    </div>
  )
}
