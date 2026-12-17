/**
 * Carte d'un post : avatar, nom, @pseudo, date relative, catégorie, texte, médias, « Je viens »
 * pour une sortie (v1.1), « j'aime » optimiste, commentaires, partage, menu natif (bouton « ⋯ »
 * ou appui long).
 * Comme PostCard du site (src/components/post/post-card.tsx).
 * Propriétaire : MOBILE-FIL.
 */
import { useRouter } from 'expo-router'
import Ellipsis from 'lucide-react-native/icons/ellipsis'
import Heart from 'lucide-react-native/icons/heart'
import MessageCircle from 'lucide-react-native/icons/message-circle'
import Share2 from 'lucide-react-native/icons/share-2'
import Users from 'lucide-react-native/icons/users'
import { memo, useState } from 'react'
import { Animated, Pressable, StyleSheet, View } from 'react-native'
import type { PostView } from '@/shared/posts/types'
import { MIN_TOUCH, radii, space, useReduceMotion, useTheme } from '@/theme'
import { Avatar, Badge, Card, CategoryBadge, IconButton, Text } from '@/ui'
import { plural } from './format'
import { MemberText } from './MemberText'
import { OutingBar } from './OutingBar'
import { PostMedia } from './PostMedia'
import { RelativeTime } from './RelativeTime'
import { usePostActions, type PostActionCallbacks } from './usePostActions'
import { useToggleLike } from './useLike'

/** Au-delà : texte replié avec « Lire la suite » (comme le site). */
const LONG_POST = 420
const LONG_LINES = 8

export function isLongPost(body: string): boolean {
  return body.length > LONG_POST || body.split('\n').length > LONG_LINES
}

export function likeLabel(count: number): string {
  return `J’aime, ${plural(count, 'mention')}`
}

export function commentsLabel(count: number): string {
  return count === 0 ? 'Commenter, 0 commentaire' : `Voir les ${plural(count, 'commentaire')}`
}

export type PostCardProps = PostActionCallbacks & {
  post: PostView
  /** Écran du post : texte complet, pas de lien vers soi-même. */
  detail?: boolean
  /** Affiche le groupe du post (profil, recherche, détail). */
  showCommunity?: boolean
}

function PostCardBase({ post, detail = false, showCommunity = false, onDeleted, onAuthorBlocked }: PostCardProps) {
  const router = useRouter()
  const { colors } = useTheme()
  const reduceMotion = useReduceMotion()
  const toggleLike = useToggleLike()
  const actions = usePostActions()
  const [expanded, setExpanded] = useState(detail)
  const [scale] = useState(() => new Animated.Value(1))

  const author = post.author
  const name = author?.display_name ?? 'Compte supprimé'
  const long = isLongPost(post.body)
  const callbacks = { onDeleted, onAuthorBlocked }

  const openPost = () => {
    if (!detail) router.push({ pathname: '/post/[id]', params: { id: post.id } })
  }
  const openAuthor = () => {
    if (author) router.push({ pathname: '/u/[username]', params: { username: author.username } })
  }
  const openMenu = () => actions.open(post, callbacks)

  const onLike = () => {
    if (!post.liked_by_me && !reduceMotion) {
      scale.setValue(0.8)
      Animated.spring(scale, { toValue: 1, friction: 3, tension: 160, useNativeDriver: true }).start()
    }
    toggleLike(post)
  }

  const likeColor = post.liked_by_me ? colors.accentText : colors.muted

  return (
    <Card padded={false} testID={`post-${post.id}`}>
      <View style={styles.header}>
        <Pressable
          onPress={openAuthor}
          disabled={!author}
          accessibilityRole="link"
          accessibilityLabel={author ? `${name}, @${author.username}` : 'Compte supprimé'}
          accessibilityHint={author ? 'Ouvre son profil' : undefined}
          style={({ pressed }) => [styles.author, pressed ? styles.pressed : null]}
        >
          <Avatar path={null} uri={author?.avatar_url} name={author ? name : '?'} seed={author?.username ?? 'compte-supprime'} size={44} />
          <View style={styles.authorText}>
            <View style={styles.nameRow}>
              <Text variant="bodyStrong" numberOfLines={1} tone={author ? 'ink' : 'muted'} style={styles.shrink}>
                {name}
              </Text>
              {author ? (
                <Text variant="meta" numberOfLines={1} style={styles.shrink}>
                  @{author.username}
                </Text>
              ) : null}
            </View>
            <View style={styles.metaRow}>
              <RelativeTime date={post.created_at} />
              {post.edited_at ? <Text variant="meta"> · modifié</Text> : null}
              {showCommunity && post.community ? (
                <Text variant="meta" numberOfLines={1} style={styles.shrink}>
                  {' · dans '}
                  <Text
                    variant="meta"
                    tone="ink"
                    accessibilityRole="link"
                    onPress={() => router.push({ pathname: '/groupes/[slug]', params: { slug: post.community?.slug ?? '' } })}
                  >
                    {post.community.name}
                  </Text>
                </Text>
              ) : null}
            </View>
          </View>
        </Pressable>
        <IconButton icon={Ellipsis} accessibilityLabel={`Options du post de ${name}`} onPress={openMenu} testID={`post-menu-${post.id}`} />
      </View>

      <View style={styles.badges}>
        <CategoryBadge category={post.category} />
        {post.visibility === 'friends' ? <Badge label="Amis" icon={Users} /> : null}
      </View>

      {post.body ? (
        <Pressable
          onPress={detail ? undefined : openPost}
          onLongPress={openMenu}
          delayLongPress={350}
          accessibilityRole={detail ? 'text' : 'button'}
          accessibilityHint={detail ? undefined : 'Ouvre le post et ses commentaires. Appui long : options.'}
          style={styles.body}
        >
          <MemberText text={post.body} numberOfLines={!expanded && long ? LONG_LINES : undefined} style={styles.bodyText} />
        </Pressable>
      ) : null}
      {!expanded && long ? (
        <Pressable onPress={() => setExpanded(true)} accessibilityRole="button" style={styles.more} hitSlop={4}>
          <Text variant="bodyStrong" tone="accent">
            Lire la suite
          </Text>
        </Pressable>
      ) : null}

      {post.media.length > 0 ? (
        <View style={styles.media}>
          <PostMedia media={post.media} authorName={name} />
        </View>
      ) : null}

      {post.category === 'sortie' ? <OutingBar post={post} /> : null}

      <View style={styles.footer}>
        <Pressable
          onPress={onLike}
          accessibilityRole="button"
          accessibilityLabel={likeLabel(post.like_count)}
          accessibilityState={{ selected: post.liked_by_me }}
          style={({ pressed }) => [styles.action, pressed ? { backgroundColor: colors.surface2 } : null]}
          testID={`post-like-${post.id}`}
        >
          <Animated.View style={{ transform: [{ scale }] }}>
            <Heart color={likeColor} fill={post.liked_by_me ? likeColor : 'transparent'} size={22} strokeWidth={2} aria-hidden />
          </Animated.View>
          <Text variant="bodyStrong" style={[styles.count, { color: likeColor }]}>
            {post.like_count}
          </Text>
        </Pressable>

        <Pressable
          onPress={openPost}
          disabled={detail}
          accessibilityRole={detail ? 'text' : 'button'}
          accessibilityLabel={detail ? plural(post.comment_count, 'commentaire') : commentsLabel(post.comment_count)}
          style={({ pressed }) => [styles.action, pressed ? { backgroundColor: colors.surface2 } : null]}
        >
          <MessageCircle color={colors.muted} size={22} strokeWidth={2} aria-hidden />
          <Text variant="bodyStrong" tone="muted" style={styles.count}>
            {post.comment_count}
          </Text>
        </Pressable>

        <Pressable
          onPress={() => void actions.share(post)}
          accessibilityRole="button"
          accessibilityLabel="Partager"
          style={({ pressed }) => [styles.action, styles.share, pressed ? { backgroundColor: colors.surface2 } : null]}
        >
          <Share2 color={colors.muted} size={20} strokeWidth={2} aria-hidden />
          <Text variant="meta">Partager</Text>
        </Pressable>
      </View>
    </Card>
  )
}

export const PostCard = memo(PostCardBase)

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: space[1], paddingLeft: space[4], paddingRight: space[1], paddingTop: space[3] },
  author: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space[3], minHeight: MIN_TOUCH, borderRadius: radii.field },
  authorText: { flex: 1, minWidth: 0 },
  nameRow: { flexDirection: 'row', alignItems: 'baseline', gap: space[1] + 2, flexWrap: 'wrap' },
  metaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  shrink: { flexShrink: 1 },
  pressed: { opacity: 0.7 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2], paddingHorizontal: space[4], paddingTop: space[2] },
  body: { paddingHorizontal: space[4], paddingTop: space[2] },
  bodyText: { fontSize: 16, lineHeight: 24 },
  more: { alignSelf: 'flex-start', minHeight: MIN_TOUCH, justifyContent: 'center', paddingHorizontal: space[4] },
  media: { paddingHorizontal: space[4], paddingTop: space[3] },
  footer: { flexDirection: 'row', alignItems: 'center', gap: space[1], paddingHorizontal: space[2], paddingVertical: space[1], marginTop: space[1] },
  action: { flexDirection: 'row', alignItems: 'center', gap: space[2], minHeight: MIN_TOUCH, minWidth: MIN_TOUCH, paddingHorizontal: space[3], borderRadius: radii.pill },
  share: { marginLeft: 'auto' },
  count: { fontVariant: ['tabular-nums'] },
})
