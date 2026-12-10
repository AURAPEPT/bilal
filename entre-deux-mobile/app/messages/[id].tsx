// Propriétaire : MOBILE-SOCIAL
/**
 * Conversation (privée ou de groupe), comme conversation-view.tsx du site : bulles groupées
 * par série, séparateurs de jour, repère « Non lus », historique au défilement vers le haut,
 * temps réel, barre de saisie flottante (verre) au-dessus du clavier, envoi optimiste avec
 * retour haptique léger. Appui long sur un message : copier, signaler, supprimer le sien.
 * Menu « … » : infos / ajout / quitter (groupe), profil / signaler / bloquer / masquer (privée).
 */
import * as Clipboard from 'expo-clipboard'
import * as Haptics from 'expo-haptics'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import ArrowDown from 'lucide-react-native/icons/arrow-down'
import Ban from 'lucide-react-native/icons/ban'
import Ellipsis from 'lucide-react-native/icons/ellipsis'
import Lock from 'lucide-react-native/icons/lock'
import MessageCircle from 'lucide-react-native/icons/message-circle'
import ShieldCheck from 'lucide-react-native/icons/shield-check'
import type { LucideIcon } from 'lucide-react-native'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  ActivityIndicator,
  FlatList,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type ListRenderItem,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useQueryClient, type InfiniteData } from '@tanstack/react-query'
import { leaveConversation } from '@/features/messages/api'
import { removeFromInbox, type ConversationPage, type InboxData } from '@/features/messages/inbox'
import { messageKeys } from '@/features/messages/keys'
import { isUuid } from '@/features/messages/realtime'
import { buildRows, type ChatItem, type Row } from '@/features/messages/thread'
import { Composer, type ComposerDraft } from '@/features/messages/ui/Composer'
import { HeaderActions } from '@/features/messages/ui/HeaderActions'
import { ImageViewer } from '@/features/messages/ui/ImageViewer'
import { MessageBubble } from '@/features/messages/ui/MessageBubble'
import { PeopleAvatar } from '@/features/messages/ui/PeopleAvatar'
import { useKeyboardHeight } from '@/features/messages/useKeyboardHeight'
import { useNow } from '@/features/messages/useNow'
import { useThread } from '@/features/messages/useThread'
import { useBlockAction, useReportAction } from '@/features/signalement/actions'
import { useAuth } from '@/lib/auth'
import { humanizeError } from '@/shared/errors'
import { CANNOT_SEND_MESSAGE, GROUP_CHAT_MAX_MEMBERS, personName, type ConversationDetail } from '@/shared/messages/types'
import { space, useTheme } from '@/theme'
import { Button, EmptyState, IconButton, Skeleton, Text, confirm, useActionSheet, useToast, type ActionSheetAction } from '@/ui'

/** Distance (pt) sous laquelle on considère être en bas du fil. */
const NEAR_BOTTOM = 96

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? ''
}

function ReadOnlyNotice({ icon: Icon, title, children, bottom }: { icon: LucideIcon; title: string; children?: ReactNode; bottom: number }) {
  const { colors } = useTheme()
  return (
    <View
      accessibilityRole="summary"
      style={[styles.notice, { backgroundColor: colors.surface2, borderTopColor: colors.line, paddingBottom: bottom + space[3] }]}
    >
      <Icon color={colors.muted} size={20} aria-hidden />
      <View style={styles.noticeTexts}>
        <Text variant="bodyStrong">{title}</Text>
        {children}
      </View>
    </View>
  )
}

function ConversationStart({ conversation }: { conversation: ConversationDetail }) {
  const { colors } = useTheme()
  const others = conversation.members.slice(1)
  const other = conversation.other?.profile ?? null
  return (
    <View style={styles.start}>
      {conversation.is_group ? (
        <PeopleAvatar people={others.map((m) => m.profile).slice(0, 2)} fallback={conversation.title} size={64} />
      ) : (
        <PeopleAvatar people={[other]} fallback={personName(other)} size={72} />
      )}
      <Text variant="bodyStrong" align="center">
        {conversation.is_group ? `Début du groupe « ${conversation.title} »` : `Début de ta conversation avec ${personName(other)}`}
      </Text>
      <View style={styles.tip}>
        <ShieldCheck color={colors.muted} size={16} aria-hidden />
        <Text variant="meta" style={styles.tipText}>
          Ne partage jamais tes codes, ni tes coordonnées bancaires, ni de photo de tes papiers. Un message louche ? Signale-le
          d’un appui long.
        </Text>
      </View>
    </View>
  )
}

function ThreadSkeleton() {
  return (
    <View style={styles.skeleton} accessible accessibilityLabel="Chargement de la conversation">
      <Skeleton width="55%" height={40} radius={20} />
      <Skeleton width="40%" height={40} radius={20} style={styles.skeletonMine} />
      <Skeleton width="65%" height={56} radius={20} />
      <Skeleton width="35%" height={40} radius={20} style={styles.skeletonMine} />
    </View>
  )
}

export default function ConversationScreen() {
  const params = useLocalSearchParams<{ id?: string }>()
  const conversationId = first(params.id)
  const router = useRouter()
  const toast = useToast()
  const queryClient = useQueryClient()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const keyboard = useKeyboardHeight()
  const { showActionSheet } = useActionSheet()
  const report = useReportAction()
  const block = useBlockAction()
  const { user, isSuspended } = useAuth()
  const viewerId = user?.id ?? ''
  const now = useNow()
  const thread = useThread(conversationId, viewerId)
  const { conversation, items, send: sendDraft, onIncoming, setAtBottom: markAtBottom, remove, members, retry, discard } = thread

  const listRef = useRef<FlatList<Row>>(null)
  const [composerHeight, setComposerHeight] = useState(60)
  const [atBottom, setAtBottom] = useState(true)
  const [unseen, setUnseen] = useState(0)
  const [viewerUrl, setViewerUrl] = useState<string | null>(null)
  const atBottomRef = useRef(true)

  useEffect(() => {
    onIncoming((count) => {
      if (!atBottomRef.current) setUnseen((n) => n + count)
    })
    return () => onIncoming(null)
  }, [onIncoming])

  const rows = useMemo(
    () => buildRows(items, { viewerId, now, firstUnreadId: thread.firstUnreadId }).reverse(),
    [items, now, thread.firstUnreadId, viewerId],
  )

  const isGroup = conversation?.is_group ?? false
  const otherProfile = conversation?.other?.profile ?? null
  const otherName = personName(otherProfile)
  const readOnly: 'suspended' | 'blocked' | 'cannot_send' | null = !conversation
    ? null
    : isSuspended || thread.refused === 'suspended'
      ? 'suspended'
      : !isGroup && conversation.blocked_by_me
        ? 'blocked'
        : !conversation.can_send || thread.refused === 'cannot_send'
          ? 'cannot_send'
          : null

  const scrollToLatest = useCallback(() => {
    listRef.current?.scrollToOffset({ offset: 0, animated: true })
    setUnseen(0)
  }, [])

  const send = useCallback(
    (draft: ComposerDraft) => {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined)
      sendDraft(draft)
      requestAnimationFrame(scrollToLatest)
    },
    [scrollToLatest, sendDraft],
  )

  const onScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const bottom = event.nativeEvent.contentOffset.y <= NEAR_BOTTOM
      if (bottom === atBottomRef.current) return
      atBottomRef.current = bottom
      setAtBottom(bottom)
      markAtBottom(bottom)
      if (bottom) setUnseen(0)
    },
    [markAtBottom],
  )

  /* ---------- Menus ---------- */

  const openMessageMenu = useCallback(
    (item: ChatItem) => {
      if (item.type !== 'message' || item.deleted) return
      const message = item.message
      const mine = message.sender_id === viewerId
      const sender = message.sender ?? members.get(message.sender_id) ?? null
      const actions: ActionSheetAction[] = []
      if (message.body) {
        actions.push({
          label: 'Copier le texte',
          onPress: () => {
            Clipboard.setStringAsync(message.body).then(
              () => toast.show({ message: 'Texte copié', tone: 'success' }),
              () => toast.show({ message: 'Impossible de copier le texte.', tone: 'danger' }),
            )
          },
        })
      }
      if (!mine) {
        actions.push({ label: 'Signaler ce message', onPress: () => report({ type: 'message', id: message.id, label: `le message de ${personName(sender)}` }) })
      }
      if (mine) {
        actions.push({
          label: 'Supprimer le message',
          destructive: true,
          onPress: async () => {
            const ok = await confirm({
              title: 'Supprimer ce message ?',
              message: 'Il disparaîtra pour tout le monde dans la conversation. Impossible de revenir en arrière.',
              confirmLabel: 'Supprimer',
              cancelLabel: 'Garder',
              destructive: true,
            })
            if (!ok) return
            const error = await remove(message)
            toast.show(error ? { message: error, tone: 'danger' } : { message: 'Message supprimé', tone: 'success' })
          },
        })
      }
      if (actions.length > 0) showActionSheet({ actions })
    },
    [members, remove, report, showActionSheet, toast, viewerId],
  )

  const leave = useCallback(async () => {
    if (!conversation) return
    const ok = await confirm({
      title: isGroup ? `Quitter « ${conversation.title} » ?` : 'Masquer cette conversation ?',
      message: isGroup
        ? 'Tu ne verras plus les messages du groupe.'
        : `Elle disparaît de ta liste. Si ${otherName} t’écrit à nouveau, elle réapparaîtra avec l’historique.`,
      confirmLabel: isGroup ? 'Quitter le groupe' : 'Masquer',
      destructive: isGroup,
    })
    if (!ok) return
    const result = await leaveConversation(conversation.id)
    if (!result.ok) {
      toast.show({ message: result.error, tone: 'danger' })
      return
    }
    toast.show({ message: isGroup ? 'Tu as quitté le groupe' : 'Conversation masquée', tone: 'success' })
    queryClient.setQueryData<InfiniteData<ConversationPage, number>>(messageKeys.inbox(), (data) =>
      data ? (removeFromInbox(data as InboxData, conversation.id) as InfiniteData<ConversationPage, number>) : data,
    )
    void queryClient.invalidateQueries({ queryKey: messageKeys.inbox() })
    if (router.canGoBack()) router.back()
    else router.replace('/messages')
  }, [conversation, isGroup, otherName, queryClient, router, toast])

  const openMenu = useCallback(() => {
    if (!conversation) return
    if (conversation.is_group) {
      const full = conversation.members.length >= GROUP_CHAT_MAX_MEMBERS
      showActionSheet({
        title: conversation.title,
        actions: [
          { label: 'Infos du groupe', onPress: () => router.push({ pathname: '/messages/infos', params: { id: conversation.id } }) },
          ...(full || readOnly === 'suspended'
            ? []
            : [{ label: 'Ajouter des membres', onPress: () => router.push({ pathname: '/messages/nouveau', params: { mode: 'ajout', id: conversation.id } }) }]),
          { label: 'Quitter le groupe', destructive: true, onPress: () => void leave() },
        ],
      })
      return
    }
    const profile = conversation.other?.profile ?? null
    showActionSheet({
      title: conversation.title,
      actions: [
        ...(profile
          ? [
              { label: 'Voir le profil', onPress: () => router.push({ pathname: '/u/[username]', params: { username: profile.username } }) },
              { label: `Signaler ${profile.display_name}`, onPress: () => report({ type: 'profile', id: profile.id, label: `le profil de ${profile.display_name}` }) },
            ]
          : []),
        ...(profile && !conversation.blocked_by_me
          ? [
              {
                label: `Bloquer ${profile.display_name}`,
                destructive: true,
                onPress: () => {
                  void block(profile.id, profile.display_name).then((done) => {
                    if (done) void thread.conversationQuery.refetch()
                  })
                },
              },
            ]
          : []),
        { label: 'Masquer la conversation', onPress: () => void leave() },
      ],
    })
  }, [block, conversation, leave, readOnly, report, router, showActionSheet, thread.conversationQuery])

  /* ---------- Rendu ---------- */

  const renderItem = useCallback<ListRenderItem<Row>>(
    ({ item: row }) => {
      if (row.kind === 'day') {
        return (
          <View style={styles.day}>
            <Text variant="micro" tone="muted" style={[styles.dayLabel, { backgroundColor: colors.surface2 }]} accessibilityRole="header">
              {row.label}
            </Text>
          </View>
        )
      }
      if (row.kind === 'unread') {
        return (
          <View style={styles.unread} accessible accessibilityLabel="Messages non lus">
            <View style={[styles.unreadLine, { backgroundColor: colors.accent }]} />
            <Text variant="micro" tone="accent">
              Non lus
            </Text>
            <View style={[styles.unreadLine, { backgroundColor: colors.accent }]} />
          </View>
        )
      }
      const mine = row.senderId === viewerId
      const sender =
        row.item.type === 'message' ? (row.item.message.sender ?? members.get(row.senderId) ?? null) : (members.get(viewerId) ?? null)
      return (
        <MessageBubble
          item={row.item}
          mine={mine}
          isGroup={isGroup}
          sender={sender}
          position={row.position}
          onMenu={openMessageMenu}
          onOpenImage={setViewerUrl}
          onRetry={retry}
          onDiscard={discard}
        />
      )
    },
    [colors, discard, isGroup, members, openMessageMenu, retry, viewerId],
  )

  const composerBottom = keyboard > 0 ? keyboard + space[2] : insets.bottom + space[2]

  if (!isUuid(conversationId) || thread.conversationQuery.data === null) {
    return (
      <View style={[styles.fill, { backgroundColor: colors.bg }]}>
        <Stack.Screen options={{ title: 'Conversation' }} />
        <EmptyState
          icon={MessageCircle}
          title="Conversation introuvable"
          message="Cette conversation n’existe pas (ou plus), ou tu n’en fais plus partie."
          action={{ label: 'Retour aux messages', onPress: () => router.replace('/messages') }}
        />
      </View>
    )
  }

  if (thread.conversationQuery.isError && !conversation) {
    return (
      <View style={[styles.fill, { backgroundColor: colors.bg }]}>
        <Stack.Screen options={{ title: 'Conversation' }} />
        <EmptyState
          icon={MessageCircle}
          title="La conversation n’a pas pu s’afficher"
          message={humanizeError(thread.conversationQuery.error)}
          action={{ label: 'Réessayer', onPress: () => void thread.refresh() }}
        />
      </View>
    )
  }

  const loading = !conversation || (thread.latestQuery.isPending && items.length === 0)
  const listBottomSpace = readOnly ? space[4] : composerHeight + composerBottom + space[2]

  const historyFooter = thread.loadingOlder ? (
    <ActivityIndicator style={styles.older} accessibilityLabel="Chargement des messages précédents" />
  ) : thread.olderError ? (
    <View style={styles.older}>
      <Text variant="meta" align="center">
        {thread.olderError}
      </Text>
      <Button label="Réessayer" size="sm" variant="ghost" onPress={() => void thread.loadOlder()} />
    </View>
  ) : !thread.hasOlder && conversation && !thread.latestQuery.isPending ? (
    <ConversationStart conversation={conversation} />
  ) : null

  return (
    <View style={[styles.fill, { backgroundColor: colors.bg }]}>
      <Stack.Screen options={{ title: conversation?.title ?? 'Conversation' }} />
      {conversation ? (
        <HeaderActions actions={[{ key: 'menu', label: 'Options de la conversation', sf: 'ellipsis.circle', icon: Ellipsis, onPress: openMenu }]} />
      ) : null}

      {loading ? (
        <ThreadSkeleton />
      ) : (
        <FlatList
          ref={listRef}
          testID="message-list"
          inverted
          data={rows}
          keyExtractor={(row) => row.key}
          renderItem={renderItem}
          ListHeaderComponent={<View style={{ height: listBottomSpace }} />}
          ListFooterComponent={historyFooter ?? undefined}
          onEndReached={() => {
            if (thread.hasOlder && !thread.loadingOlder && !thread.olderError) void thread.loadOlder()
          }}
          onEndReachedThreshold={0.4}
          onScroll={onScroll}
          scrollEventThrottle={64}
          maintainVisibleContentPosition={{ minIndexForVisible: 0, autoscrollToTopThreshold: NEAR_BOTTOM }}
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.listContent}
        />
      )}

      {!atBottom && !loading ? (
        <View style={[styles.jump, { bottom: listBottomSpace + space[2] }]} pointerEvents="box-none">
          {unseen > 0 ? (
            <Button label={unseen > 1 ? `${unseen} nouveaux messages` : 'Nouveau message'} icon={ArrowDown} size="sm" onPress={scrollToLatest} />
          ) : (
            <IconButton icon={ArrowDown} accessibilityLabel="Aller aux derniers messages" variant="filled" onPress={scrollToLatest} />
          )}
        </View>
      ) : null}

      {conversation && readOnly === 'suspended' ? (
        <ReadOnlyNotice icon={Lock} title="Ton compte est suspendu" bottom={insets.bottom}>
          <Text variant="meta">Tu peux lire tes messages, mais plus en envoyer pour l’instant.</Text>
        </ReadOnlyNotice>
      ) : conversation && readOnly === 'blocked' ? (
        <ReadOnlyNotice icon={Ban} title={`Tu as bloqué ${otherName}`} bottom={insets.bottom}>
          <Text variant="meta">Pour lui écrire à nouveau, débloque cette personne dans tes paramètres.</Text>
          <Button label="Comptes bloqués" size="sm" variant="ghost" onPress={() => router.push('/parametres/bloques')} />
        </ReadOnlyNotice>
      ) : conversation && readOnly === 'cannot_send' ? (
        <ReadOnlyNotice icon={Lock} title={CANNOT_SEND_MESSAGE} bottom={insets.bottom}>
          <Text variant="meta">{isGroup ? 'Tu ne fais plus partie de ce groupe.' : 'Les messages privés se font entre ami·es.'}</Text>
        </ReadOnlyNotice>
      ) : conversation ? (
        <Composer
          onSend={send}
          placeholder={isGroup ? 'Écris au groupe…' : `Écris à ${otherName}…`}
          onLayout={(event: LayoutChangeEvent) => setComposerHeight(Math.round(event.nativeEvent.layout.height))}
          style={[styles.composer, { bottom: composerBottom }]}
        />
      ) : null}

      <ImageViewer url={viewerUrl} label="Photo envoyée dans la conversation" onClose={() => setViewerUrl(null)} />
    </View>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  listContent: { paddingTop: space[2] },
  day: { alignItems: 'center', paddingTop: space[4], paddingBottom: space[1] },
  dayLabel: { paddingHorizontal: space[3], paddingVertical: space[1], borderRadius: 999, overflow: 'hidden' },
  unread: { flexDirection: 'row', alignItems: 'center', gap: space[3], paddingHorizontal: space[4], paddingTop: space[4], paddingBottom: space[1] },
  unreadLine: { flex: 1, height: StyleSheet.hairlineWidth * 2, opacity: 0.6 },
  start: { alignItems: 'center', gap: space[2], paddingHorizontal: space[6], paddingTop: space[6], paddingBottom: space[4] },
  tip: { flexDirection: 'row', gap: space[2], alignItems: 'flex-start', maxWidth: 340 },
  tipText: { flex: 1 },
  older: { paddingVertical: space[4], alignItems: 'center', gap: space[2] },
  composer: { position: 'absolute', left: space[3], right: space[3] },
  jump: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  notice: { flexDirection: 'row', gap: space[3], paddingHorizontal: space[4], paddingTop: space[3], borderTopWidth: StyleSheet.hairlineWidth },
  noticeTexts: { flex: 1, gap: space[1] },
  skeleton: { flex: 1, justifyContent: 'flex-end', padding: space[4], gap: space[3], paddingBottom: 120 },
  skeletonMine: { alignSelf: 'flex-end' },
})
