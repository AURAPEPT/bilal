// Propriétaire : MOBILE-FIL
/**
 * Détail d'un post : la carte complète (texte entier, médias, « j'aime », menu), « Qui vient ? »
 * pour une sortie (v1.1), puis les commentaires (ordre chronologique, pagination au défilement, tirer pour rafraîchir), et la
 * barre de saisie d'un commentaire en bas, au-dessus du clavier. Paramètre : `id` (uuid).
 * Déclaré dans src/features/coquille/routes.ts (garde de session).
 */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import MessageCircle from 'lucide-react-native/icons/message-circle'
import Newspaper from 'lucide-react-native/icons/newspaper'
import { useMemo, useState } from 'react'
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, View } from 'react-native'
import { fetchPost, isUuid } from '@/features/posts/api'
import { findCachedPost } from '@/features/posts/cache'
import { CommentComposer } from '@/features/posts/CommentComposer'
import { CommentItem } from '@/features/posts/CommentItem'
import { flattenComments, useCommentPages } from '@/features/posts/comments'
import { describeError } from '@/features/posts/errors'
import { postKeys } from '@/features/posts/keys'
import { PostCard } from '@/features/posts/PostCard'
import { PostListSkeleton } from '@/features/posts/PostCardSkeleton'
import { ParticipantList } from '@/features/posts/ParticipantList'
import { useAuth } from '@/lib/auth'
import { space, useTheme } from '@/theme'
import { Button, EmptyState, Screen, Text, useToast } from '@/ui'

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? ''
}

export default function PostDetail() {
  const params = useLocalSearchParams<{ id: string }>()
  const id = first(params.id)
  const router = useRouter()
  const queryClient = useQueryClient()
  const toast = useToast()
  const { colors } = useTheme()
  const { user } = useAuth()
  const viewerId = user?.id ?? null
  const valid = isUuid(id)
  const [pulling, setPulling] = useState(false)

  const postQuery = useQuery({
    queryKey: postKeys.detail(id),
    queryFn: () => fetchPost(id, viewerId ?? ''),
    enabled: valid && viewerId !== null,
    // Affichage immédiat si le post est déjà dans une liste ; relu en arrière-plan.
    placeholderData: () => (valid ? findCachedPost(queryClient, id) : undefined),
  })
  const post = postQuery.data ?? null
  const comments = useCommentPages(id, post?.is_mine ?? false, valid && post !== null)
  const list = useMemo(() => flattenComments(comments.data), [comments.data])

  // Le React Compiler mémorise ces fonctions : pas de useCallback manuel.
  const leave = () => {
    if (router.canGoBack()) router.back()
    else router.replace('/fil')
  }

  const onRefresh = async () => {
    setPulling(true)
    const [p, c] = await Promise.all([
      postQuery.refetch(),
      comments.refetch(),
      queryClient.invalidateQueries({ queryKey: postKeys.participants(id) }),
    ])
    setPulling(false)
    const failed = p.error ?? c.error
    if (failed) toast.show({ message: describeError(failed), tone: 'danger' })
  }

  if (!valid || (postQuery.isSuccess && !postQuery.isPlaceholderData && postQuery.data === null)) {
    return (
      <Screen title="Post" largeTitle={false}>
        <EmptyState
          icon={Newspaper}
          title="Ce post n’existe plus"
          message="Il a peut-être été supprimé, ou tu n’as plus accès à son contenu."
          action={{ label: 'Retour au fil', onPress: () => router.replace('/fil'), variant: 'secondary' }}
          testID="post-not-found"
        />
      </Screen>
    )
  }

  if (!post) {
    return (
      <Screen title="Post" largeTitle={false}>
        {postQuery.isError ? (
          <EmptyState
            title="Ce post n’a pas pu se charger"
            message={describeError(postQuery.error)}
            action={{ label: 'Réessayer', onPress: () => void postQuery.refetch(), variant: 'secondary' }}
          />
        ) : (
          <PostListSkeleton count={1} label="Chargement du post…" />
        )}
      </Screen>
    )
  }

  const header = (
    <View style={styles.header}>
      <PostCard post={post} detail showCommunity onDeleted={leave} onAuthorBlocked={leave} />
      {post.category === 'sortie' ? <ParticipantList postId={post.id} total={post.participant_count} isMine={post.is_mine} /> : null}
      <Text variant="heading">
        Commentaires <Text variant="heading" tone="muted">({post.comment_count})</Text>
      </Text>
    </View>
  )

  let empty = null
  if (comments.isPending) empty = <ActivityIndicator color={colors.muted} accessibilityLabel="Chargement des commentaires…" style={styles.pad} />
  else if (comments.isError) {
    empty = (
      <View style={styles.pad}>
        <Text tone="danger" align="center" accessibilityRole="alert">
          {describeError(comments.error)}
        </Text>
        <Button label="Réessayer" variant="secondary" size="sm" style={styles.center} onPress={() => void comments.refetch()} />
      </View>
    )
  } else {
    empty = (
      <EmptyState icon={MessageCircle} title="Pas encore de commentaire" message="Un conseil, un encouragement, une question : lance la discussion." />
    )
  }

  let footer = null
  if (comments.isFetchingNextPage) footer = <ActivityIndicator color={colors.muted} style={styles.pad} />
  else if (comments.isFetchNextPageError) {
    footer = <Button label="Réessayer" variant="secondary" size="sm" style={[styles.center, styles.pad]} onPress={() => void comments.fetchNextPage()} />
  }

  return (
    <View style={[styles.fill, { backgroundColor: colors.bg }]} testID="screen-post">
      <Stack.Screen options={{ title: 'Post', headerLargeTitleEnabled: false }} />
      <FlatList
        data={list}
        keyExtractor={(comment) => comment.id}
        renderItem={({ item }) => <CommentItem comment={item} postId={post.id} />}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        ListFooterComponent={footer ?? undefined}
        onEndReached={() => {
          if (comments.hasNextPage && !comments.isFetchingNextPage && !comments.isFetchNextPageError) void comments.fetchNextPage()
        }}
        onEndReachedThreshold={0.5}
        refreshControl={<RefreshControl refreshing={pulling} onRefresh={onRefresh} tintColor={colors.muted} />}
        contentInsetAdjustmentBehavior="automatic"
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        style={styles.fill}
        contentContainerStyle={styles.content}
      />
      <CommentComposer postId={post.id} />
    </View>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { padding: space[4], paddingBottom: space[6] },
  header: { gap: space[5], marginBottom: space[4] },
  separator: { height: space[3] },
  pad: { paddingVertical: space[6], gap: space[3] },
  center: { alignSelf: 'center' },
})
