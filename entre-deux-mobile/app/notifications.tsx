// Propriétaire : MOBILE-SOCIAL
/**
 * Notifications, comme le site : tout est marqué comme lu à l'ouverture (la pastille repasse à
 * 0, les nouvelles restent surlignées), pages de 30, « Tout marquer comme lu », bouton
 * « Nouvelle notification » quand il en arrive pendant la lecture (temps réel). Toucher une
 * notification ouvre l'écran concerné.
 */
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import ArrowUp from 'lucide-react-native/icons/arrow-up'
import BellRing from 'lucide-react-native/icons/bell-ring'
import Briefcase from 'lucide-react-native/icons/briefcase'
import CheckCheck from 'lucide-react-native/icons/check-check'
import Gavel from 'lucide-react-native/icons/gavel'
import Heart from 'lucide-react-native/icons/heart'
import MessageCircle from 'lucide-react-native/icons/message-circle'
import MessagesSquare from 'lucide-react-native/icons/messages-square'
import ShieldCheck from 'lucide-react-native/icons/shield-check'
import UserCheck from 'lucide-react-native/icons/user-check'
import UserPlus from 'lucide-react-native/icons/user-plus'
import Users from 'lucide-react-native/icons/users'
import type { LucideIcon } from 'lucide-react-native'
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, View, type ListRenderItem } from 'react-native'
import { formatRelative } from '@/features/messages/format'
import { useRealtimeChanges } from '@/features/messages/realtime'
import { HeaderActions } from '@/features/messages/ui/HeaderActions'
import { useNow } from '@/features/messages/useNow'
import {
  fetchNotifications,
  markAllNotificationsRead,
  notificationHref,
  notificationText,
  type NotificationCursor,
  type NotificationPage,
  type NotificationType,
  type NotificationView,
} from '@/features/notifications/api'
import { useAuth } from '@/lib/auth'
import { queryKeys } from '@/lib/query'
import { humanizeError } from '@/shared/errors'
import { MIN_TOUCH, brand, space, stickerTones, useTheme, type StickerColor } from '@/theme'
import { Avatar, Button, Divider, EmptyState, Skeleton, Text, useToast } from '@/ui'

const ICONS: Record<NotificationType, { icon: LucideIcon; tone: StickerColor }> = {
  friend_request: { icon: UserPlus, tone: 'sky' },
  friend_accepted: { icon: UserCheck, tone: 'mint' },
  post_like: { icon: Heart, tone: 'rose' },
  post_comment: { icon: MessageCircle, tone: 'sun' },
  offer_interest: { icon: Briefcase, tone: 'tangerine' },
  community_request: { icon: Users, tone: 'lilac' },
  community_approved: { icon: Users, tone: 'mint' },
  conversation_added: { icon: MessagesSquare, tone: 'sky' },
  moderation: { icon: Gavel, tone: 'lilac' },
  report_resolved: { icon: ShieldCheck, tone: 'mint' },
}

const NotificationRow = memo(function NotificationRow({
  item,
  highlighted,
  now,
  onPress,
}: {
  item: NotificationView
  highlighted: boolean
  now: number
  onPress: (item: NotificationView) => void
}) {
  const { colors } = useTheme()
  const { icon: Icon, tone } = ICONS[item.type]
  const vivid = stickerTones(colors, tone).vivid
  const system = item.type === 'moderation' || item.type === 'report_resolved' || !item.actor
  const text = notificationText(item)
  const when = formatRelative(item.created_at, now)
  return (
    <Pressable
      onPress={() => onPress(item)}
      accessibilityRole="button"
      accessibilityLabel={`${highlighted ? 'Non lue. ' : ''}${text} ${when}`}
      testID={`notification-${item.id}`}
      style={({ pressed }) => [styles.row, highlighted && { backgroundColor: colors.accentSoft }, pressed && { backgroundColor: colors.surface2 }]}
    >
      <View>
        {system || !item.actor ? (
          <View style={[styles.systemIcon, { backgroundColor: vivid, borderColor: brand.stickerInk }]}>
            <Icon color={brand.stickerInk} size={20} strokeWidth={2.25} aria-hidden />
          </View>
        ) : (
          <>
            <Avatar uri={item.actor.avatar_url} name={item.actor.display_name} seed={item.actor.username} size={48} />
            <View style={[styles.miniIcon, { backgroundColor: vivid, borderColor: colors.bg }]}>
              <Icon color={brand.stickerInk} size={12} strokeWidth={2.5} aria-hidden />
            </View>
          </>
        )}
      </View>
      <View style={styles.texts}>
        <Text>{text}</Text>
        <Text variant="meta">{when}</Text>
      </View>
      {highlighted ? <View style={[styles.dot, { backgroundColor: colors.accent }]} /> : null}
    </Pressable>
  )
})

export default function NotificationsScreen() {
  const router = useRouter()
  const toast = useToast()
  const queryClient = useQueryClient()
  const { colors } = useTheme()
  const { user } = useAuth()
  const userId = user?.id ?? ''
  const now = useNow()
  const [incoming, setIncoming] = useState(0)
  const [pulling, setPulling] = useState(false)
  const [marking, setMarking] = useState(false)
  /** Notifications encore surlignées (non lues à l'ouverture), même une fois marquées lues. */
  const [highlight, setHighlight] = useState<ReadonlySet<string>>(new Set())

  const query = useInfiniteQuery({
    queryKey: queryKeys.notifications.list(),
    queryFn: ({ pageParam }) => fetchNotifications(userId, pageParam),
    initialPageParam: null as NotificationCursor | null,
    getNextPageParam: (last: NotificationPage) => last.nextCursor ?? undefined,
    enabled: Boolean(userId),
    staleTime: 0,
  })

  const items = useMemo(() => {
    const seen = new Set<string>()
    const out: NotificationView[] = []
    for (const page of query.data?.pages ?? []) {
      for (const item of page.items) {
        if (seen.has(item.id)) continue
        seen.add(item.id)
        out.push(item)
      }
    }
    return out
  }, [query.data])

  // Non lues reçues du serveur → surlignées (ajustement pendant le rendu, à chaque nouvelle liste).
  const [seenItems, setSeenItems] = useState<NotificationView[] | null>(null)
  if (seenItems !== items) {
    setSeenItems(items)
    const fresh = items.filter((item) => item.unread && !highlight.has(item.id))
    if (fresh.length > 0) {
      const next = new Set(highlight)
      for (const item of fresh) next.add(item.id)
      setHighlight(next)
    }
  }

  // Puis tout est marqué comme lu côté serveur (pastille à 0).
  const markedFor = useRef<string | null>(null)
  useEffect(() => {
    const unread = items.filter((item) => item.unread)
    if (unread.length === 0) return
    const marker = unread.map((item) => item.id).join(',')
    if (markedFor.current === marker) return
    markedFor.current = marker
    markAllNotificationsRead(userId).then(
      () => queryClient.setQueryData(queryKeys.badges.notifications(userId), 0),
      () => undefined,
    )
  }, [items, queryClient, userId])

  useRealtimeChanges({
    channelName: `notifications:${userId}`,
    bindings: [{ event: 'INSERT', table: 'notifications', filter: `user_id=eq.${userId}` }],
    enabled: Boolean(userId),
    onChange: () => setIncoming((n) => n + 1),
  })

  const refresh = useCallback(async () => {
    setIncoming(0)
    const result = await query.refetch()
    if (result.isError) toast.show({ message: humanizeError(result.error), tone: 'danger' })
  }, [query, toast])

  const onPull = useCallback(async () => {
    setPulling(true)
    await refresh()
    setPulling(false)
  }, [refresh])

  const markAll = useCallback(async () => {
    setMarking(true)
    try {
      await markAllNotificationsRead(userId)
      setHighlight(new Set())
      queryClient.setQueryData(queryKeys.badges.notifications(userId), 0)
    } catch (error) {
      toast.show({ message: humanizeError(error), tone: 'danger' })
    } finally {
      setMarking(false)
    }
  }, [queryClient, toast, userId])

  const open = useCallback(
    (item: NotificationView) => {
      setHighlight((current) => {
        if (!current.has(item.id)) return current
        const next = new Set(current)
        next.delete(item.id)
        return next
      })
      router.push(notificationHref(item))
    },
    [router],
  )

  const renderItem = useCallback<ListRenderItem<NotificationView>>(
    ({ item }) => <NotificationRow item={item} highlighted={highlight.has(item.id)} now={now} onPress={open} />,
    [highlight, now, open],
  )

  const anyHighlighted = highlight.size > 0
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = query

  return (
    <>
      {items.length > 0 ? (
        <HeaderActions
          actions={[
            {
              key: 'tout-lu',
              label: 'Tout marquer comme lu',
              sf: 'checkmark.circle',
              icon: CheckCheck,
              disabled: !anyHighlighted || marking,
              onPress: () => void markAll(),
            },
          ]}
        />
      ) : null}
      <FlatList
        testID="notification-list"
        style={{ backgroundColor: colors.bg }}
        contentInsetAdjustmentBehavior="automatic"
        data={items}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        ItemSeparatorComponent={Divider}
        ListHeaderComponent={
          incoming > 0 ? (
            <View style={styles.incoming} accessibilityLiveRegion="polite">
              <Button label={incoming > 1 ? `${incoming} nouvelles notifications` : 'Nouvelle notification'} icon={ArrowUp} size="sm" onPress={() => void refresh()} />
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          query.isPending ? (
            <View style={styles.skeleton} accessible accessibilityLabel="Chargement des notifications">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} height={56} />
              ))}
            </View>
          ) : query.isError ? (
            <EmptyState title="Tes notifications n’ont pas pu s’afficher" message={humanizeError(query.error)} action={{ label: 'Réessayer', onPress: () => void refresh() }} />
          ) : (
            <EmptyState icon={BellRing} title="Rien de neuf pour l’instant" message="On te prévient dès que quelqu’un réagit à tes posts ou t’écrit." />
          )
        }
        ListFooterComponent={
          isFetchingNextPage ? (
            <ActivityIndicator style={styles.footer} accessibilityLabel="Chargement d’autres notifications" />
          ) : query.isFetchNextPageError ? (
            <Button label="Réessayer" variant="ghost" size="sm" onPress={() => void fetchNextPage()} style={styles.footer} />
          ) : undefined
        }
        onEndReached={() => {
          if (hasNextPage && !isFetchingNextPage) void fetchNextPage()
        }}
        onEndReachedThreshold={0.5}
        refreshControl={<RefreshControl refreshing={pulling} onRefresh={onPull} />}
      />
    </>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space[3], paddingHorizontal: space[4], paddingVertical: space[3], minHeight: MIN_TOUCH + 20 },
  systemIcon: { width: 48, height: 48, borderRadius: 16, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  miniIcon: { position: 'absolute', right: -4, bottom: -4, width: 24, height: 24, borderRadius: 12, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  texts: { flex: 1, gap: 2 },
  dot: { width: 10, height: 10, borderRadius: 5, marginTop: space[2] },
  incoming: { alignItems: 'center', paddingVertical: space[2] },
  skeleton: { padding: space[4], gap: space[3] },
  footer: { paddingVertical: space[6], alignSelf: 'center' },
})
