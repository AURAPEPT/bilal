/**
 * CONTRAT (docs/handoff/ECRANS.md §2), utilisé par le Fil, le profil et SOCIAL (page d'un groupe) :
 *
 *   <PostList scope={{ kind: 'community', communityId }} header={<EnTeteDuGroupe />} />
 *
 * - `scope` : `{ kind: 'feed', category? }` | `{ kind: 'community', communityId }` |
 *   `{ kind: 'author', authorId }`.
 * - `header` : contenu affiché au-dessus des posts (défile avec la liste).
 * - `empty` (facultatif) : état vide personnalisé ; `showCommunity` : nom du groupe sur chaque carte ;
 *   `onRefresh` : relit aussi les données de l'en-tête quand on tire pour rafraîchir.
 *
 * Liste virtualisée (FlatList), pagination par curseur au défilement, tirer pour rafraîchir,
 * squelettes au premier chargement, erreurs avec « Réessayer ». La FlatList est l'élément
 * défilant de l'écran : la mettre en PREMIER enfant pour que le grand titre se réduise.
 * Clé de requête : `queryKeys.feed.list(…)` (invalider `queryKeys.feed.all` la rafraîchit).
 * Propriétaire : MOBILE-FIL.
 */
import MessagesSquare from 'lucide-react-native/icons/messages-square'
import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, View, type ListRenderItem } from 'react-native'
import type { PostView } from '@/shared/posts/types'
import { space, useTheme } from '@/theme'
import { Button, EmptyState, Text, useToast } from '@/ui'
import { flattenPages } from './cache'
import { describeError } from './errors'
import type { PostScope } from './keys'
import { PostCard } from './PostCard'
import { PostListSkeleton } from './PostCardSkeleton'
import { usePostPages } from './usePostPages'

export type { PostScope } from './keys'

export type PostListProps = {
  scope: PostScope
  header?: ReactNode
  empty?: ReactNode
  showCommunity?: boolean
  /** Appelé en plus de la relecture des posts quand on tire pour rafraîchir (données de l'en-tête). */
  onRefresh?: () => Promise<unknown>
  testID?: string
}

function Separator() {
  return <View style={styles.separator} />
}

export function PostList({ scope, header, empty, showCommunity = false, onRefresh: refreshExtra, testID = 'post-list' }: PostListProps) {
  const { colors } = useTheme()
  const toast = useToast()
  const query = usePostPages(scope)
  const [pulling, setPulling] = useState(false)
  const posts = useMemo(() => flattenPages(query.data), [query.data])

  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage, refetch } = query

  const onRefresh = useCallback(async () => {
    setPulling(true)
    const [result] = await Promise.all([refetch(), refreshExtra?.().catch(() => null)])
    setPulling(false)
    if (result.isError) toast.show({ message: describeError(result.error), tone: 'danger' })
  }, [refetch, refreshExtra, toast])

  const onEndReached = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage && !isFetchNextPageError) void fetchNextPage()
  }, [fetchNextPage, hasNextPage, isFetchNextPageError, isFetchingNextPage])

  const renderItem = useCallback<ListRenderItem<PostView>>(
    ({ item }) => <PostCard post={item} showCommunity={showCommunity || scope.kind === 'author'} />,
    [scope.kind, showCommunity],
  )

  let emptyContent: ReactNode
  if (query.isPending) emptyContent = <PostListSkeleton />
  else if (query.isError) {
    emptyContent = (
      <EmptyState
        title="Le fil n’a pas pu se charger"
        message={describeError(query.error)}
        action={{ label: 'Réessayer', onPress: () => void refetch(), variant: 'secondary' }}
        testID="post-list-error"
      />
    )
  } else {
    emptyContent = empty ?? (
      <EmptyState icon={MessagesSquare} title="Rien à afficher pour l’instant" message="Les posts apparaîtront ici dès qu’il y en aura." />
    )
  }

  let footer: ReactNode = null
  if (posts.length > 0) {
    if (isFetchingNextPage) {
      footer = <ActivityIndicator color={colors.muted} accessibilityLabel="Chargement de la suite…" style={styles.footer} />
    } else if (isFetchNextPageError) {
      footer = (
        <View style={styles.footer}>
          <Text variant="meta" tone="danger" align="center" accessibilityRole="alert">
            {describeError(query.error)}
          </Text>
          <Button label="Réessayer" variant="secondary" size="sm" style={styles.center} onPress={() => void fetchNextPage()} />
        </View>
      )
    } else if (!hasNextPage) {
      footer = (
        <Text variant="meta" align="center" style={styles.footer}>
          Tu as tout vu. Reviens plus tard pour la suite.
        </Text>
      )
    }
  }

  return (
    <FlatList
      testID={testID}
      data={posts}
      keyExtractor={(post) => post.id}
      renderItem={renderItem}
      ItemSeparatorComponent={Separator}
      ListHeaderComponent={header ? <View style={styles.header}>{header}</View> : undefined}
      ListEmptyComponent={<View>{emptyContent}</View>}
      ListFooterComponent={footer ? <View>{footer}</View> : undefined}
      onEndReached={onEndReached}
      onEndReachedThreshold={0.6}
      refreshControl={<RefreshControl refreshing={pulling} onRefresh={onRefresh} tintColor={colors.muted} />}
      contentInsetAdjustmentBehavior="automatic"
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
      initialNumToRender={5}
      windowSize={11}
      style={[styles.fill, { backgroundColor: colors.bg }]}
      contentContainerStyle={styles.content}
    />
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { padding: space[4], paddingBottom: space[10], flexGrow: 1 },
  header: { marginBottom: space[4], gap: space[4] },
  separator: { height: space[4] },
  footer: { paddingVertical: space[6], gap: space[3] },
  center: { alignSelf: 'center' },
})
