// Propriétaire : MOBILE-SOCIAL
/**
 * Messages : conversations privées et de groupe, de la plus récente à la plus ancienne.
 * Temps réel (nouveaux messages, ajout à un groupe), retour au premier plan, tirer pour
 * rafraîchir. Bouton « Nouveau » : nouveau message ou nouveau groupe de discussion.
 * Garde <TabHeaderActions /> (cloche + Mon espace) et la liste en premier enfant défilant.
 * v1.1 (CROISSANCE) : « Inviter des potes » dans les états vides (sans ami, sans message).
 */
import { Stack, useRouter } from 'expo-router'
import MessageCircle from 'lucide-react-native/icons/message-circle'
import Search from 'lucide-react-native/icons/search'
import SquarePen from 'lucide-react-native/icons/square-pen'
import { useCallback, useMemo, useState, type ReactElement } from 'react'
import { ActivityIndicator, FlatList, Platform, RefreshControl, StyleSheet, View, type ListRenderItem } from 'react-native'
import { useFriends } from '@/features/amis/api'
import { TabHeaderActions } from '@/features/coquille/TabHeaderActions'
import { InviteFriendsButton } from '@/features/croissance/InviteFriendsButton'
import { filterConversations, flattenInbox, type InboxData } from '@/features/messages/inbox'
import { HeaderActions } from '@/features/messages/ui/HeaderActions'
import { ConversationRow } from '@/features/messages/ui/ConversationRow'
import { useInbox } from '@/features/messages/useInbox'
import { useNow } from '@/features/messages/useNow'
import { useAuth } from '@/lib/auth'
import type { ConversationSummary } from '@/shared/messages/types'
import { humanizeError } from '@/shared/errors'
import { space, useTheme } from '@/theme'
import { Button, Divider, EmptyState, Skeleton, Text, TextField, useActionSheet, useToast } from '@/ui'

function Separator() {
  return <Divider inset={space[4] + 52 + space[3]} />
}

function ListSkeleton() {
  return (
    <View style={styles.skeleton} accessibilityLabel="Chargement des conversations" accessible>
      {[0, 1, 2, 3, 4].map((i) => (
        <View key={i} style={styles.skeletonRow}>
          <Skeleton width={52} height={52} radius={18} />
          <View style={styles.skeletonTexts}>
            <Skeleton width="55%" height={16} />
            <Skeleton width="85%" height={14} />
          </View>
        </View>
      ))}
    </View>
  )
}

export default function MessagesTab() {
  const router = useRouter()
  const toast = useToast()
  const { colors } = useTheme()
  const { user } = useAuth()
  const { showActionSheet } = useActionSheet()
  const viewerId = user?.id ?? ''
  const inbox = useInbox()
  const friends = useFriends()
  const now = useNow()
  const [query, setQuery] = useState('')
  const [pulling, setPulling] = useState(false)

  const all = useMemo(() => flattenInbox(inbox.data as InboxData | undefined), [inbox.data])
  const conversations = useMemo(() => filterConversations(all, query), [all, query])

  const openCompose = useCallback(() => {
    showActionSheet({
      actions: [
        { label: 'Nouveau message', onPress: () => router.push({ pathname: '/messages/nouveau', params: { mode: 'message' } }) },
        { label: 'Nouveau groupe de discussion', onPress: () => router.push({ pathname: '/messages/nouveau', params: { mode: 'groupe' } }) },
      ],
    })
  }, [router, showActionSheet])

  const open = useCallback(
    (conversation: ConversationSummary) => router.push({ pathname: '/messages/[id]', params: { id: conversation.id } }),
    [router],
  )

  const onRefresh = useCallback(async () => {
    setPulling(true)
    const [result] = await Promise.all([inbox.refetch(), friends.refetch()])
    setPulling(false)
    if (result.isError) toast.show({ message: humanizeError(result.error), tone: 'danger' })
  }, [friends, inbox, toast])

  const { hasNextPage, isFetchingNextPage, fetchNextPage } = inbox
  const onEndReached = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage && !query) void fetchNextPage()
  }, [fetchNextPage, hasNextPage, isFetchingNextPage, query])

  const renderItem = useCallback<ListRenderItem<ConversationSummary>>(
    ({ item }) => <ConversationRow conversation={item} viewerId={viewerId} now={now} onPress={open} />,
    [now, open, viewerId],
  )

  const searchBar =
    Platform.OS === 'ios' ? (
      <Stack.Screen
        options={{
          headerSearchBarOptions: {
            placeholder: 'Chercher une conversation',
            onChangeText: (event) => setQuery(event.nativeEvent.text),
            onCancelButtonPress: () => setQuery(''),
            hideWhenScrolling: true,
          },
        }}
      />
    ) : null

  const header =
    Platform.OS !== 'ios' && all.length > 0 ? (
      <View style={styles.search}>
        <TextField
          label="Chercher une conversation"
          icon={Search}
          value={query}
          onChangeText={setQuery}
          placeholder="Nom ou pseudo"
          autoCorrect={false}
          returnKeyType="search"
        />
      </View>
    ) : null

  let empty: ReactElement | null = null
  if (inbox.isPending) empty = <ListSkeleton />
  else if (inbox.isError)
    empty = (
      <EmptyState
        icon={MessageCircle}
        title="Tes conversations n’ont pas pu s’afficher"
        message={humanizeError(inbox.error)}
        action={{ label: 'Réessayer', onPress: () => void inbox.refetch() }}
      />
    )
  else if (query && all.length > 0)
    empty = <EmptyState icon={Search} title={`Aucun résultat pour « ${query.trim()} »`} message="Vérifie l’orthographe ou essaie un mot plus large." />
  else if ((friends.data?.length ?? 0) === 0 && friends.isSuccess)
    empty = (
      <View style={styles.emptyWithInvite}>
        <EmptyState
          icon={MessageCircle}
          title="Ajoute des amis pour discuter"
          message="Les messages se font entre ami·es : trouve des gens de ta ville ou de ton secteur, puis écris-leur."
          action={{ label: 'Trouver des gens', onPress: () => router.push('/amis') }}
        />
        <InviteFriendsButton variant="ghost" />
      </View>
    )
  else
    empty = (
      <View style={styles.emptyWithInvite}>
        <EmptyState
          icon={MessageCircle}
          title="Pas encore de message"
          message="Écris à un·e ami·e pour lancer la discussion."
          action={{ label: 'Nouveau message', icon: SquarePen, onPress: openCompose }}
        />
        <InviteFriendsButton variant="ghost" />
      </View>
    )

  return (
    <>
      <TabHeaderActions />
      <HeaderActions
        placement="left"
        actions={[{ key: 'nouveau', label: 'Nouveau', hint: 'Nouveau message ou nouveau groupe de discussion.', sf: 'square.and.pencil', icon: SquarePen, onPress: openCompose }]}
      />
      {searchBar}
      <FlatList
        testID="conversation-list"
        style={{ backgroundColor: colors.bg }}
        contentInsetAdjustmentBehavior="automatic"
        keyboardDismissMode="on-drag"
        data={conversations}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        ItemSeparatorComponent={Separator}
        ListHeaderComponent={header ?? undefined}
        ListEmptyComponent={empty ?? undefined}
        ListFooterComponent={
          isFetchingNextPage ? (
            <ActivityIndicator style={styles.footer} accessibilityLabel="Chargement d’autres conversations" />
          ) : inbox.isFetchNextPageError ? (
            <View style={styles.footer}>
              <Text variant="meta" align="center">
                Les conversations suivantes n’ont pas pu s’afficher.
              </Text>
              <Button label="Réessayer" variant="ghost" size="sm" onPress={() => void fetchNextPage()} />
            </View>
          ) : undefined
        }
        onEndReached={onEndReached}
        onEndReachedThreshold={0.5}
        refreshControl={<RefreshControl refreshing={pulling} onRefresh={onRefresh} />}
      />
    </>
  )
}

const styles = StyleSheet.create({
  search: { paddingHorizontal: space[4], paddingTop: space[2], paddingBottom: space[3] },
  skeleton: { padding: space[4], gap: space[4] },
  skeletonRow: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  skeletonTexts: { flex: 1, gap: space[2] },
  footer: { paddingVertical: space[6], alignItems: 'center', gap: space[2] },
  emptyWithInvite: { alignItems: 'center', paddingBottom: space[6] },
})
