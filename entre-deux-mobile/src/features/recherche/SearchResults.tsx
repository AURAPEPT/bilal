/**
 * Résultats de la recherche du Fil, en trois sections : membres, groupes publics, posts.
 * Chaque section a sa requête (et son état) : une section en erreur n'empêche pas les autres.
 * Sans saisie : accès à « Qui peut m'aider ? » par sujet (Coups de pouce, v1.1 : COMMU).
 * Propriétaire : MOBILE-FIL.
 */
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import HandHeart from 'lucide-react-native/icons/hand-heart'
import SearchX from 'lucide-react-native/icons/search-x'
import UsersRound from 'lucide-react-native/icons/users-round'
import { ActivityIndicator, Pressable, SectionList, StyleSheet, View } from 'react-native'
import { useAuth } from '@/lib/auth'
import { HELP_TOPICS, HELP_TOPIC_LABELS } from '@/shared/profiles/types'
import { MIN_TOUCH, radii, space, useTheme } from '@/theme'
import { Avatar, CategoryBadge, Chip, EmptyState, Text } from '@/ui'
import { describeError } from '../posts/errors'
import { plural } from '../posts/format'
import { RelativeTime } from '../posts/RelativeTime'
import {
  MIN_SEARCH_LENGTH,
  excerptAround,
  normalizeSearchQuery,
  searchCommunities,
  searchKeys,
  searchMembers,
  searchPosts,
  type CommunityResult,
  type MemberResult,
  type PostResult,
} from './search'

type Row =
  | { kind: 'member'; key: string; member: MemberResult }
  | { kind: 'community'; key: string; community: CommunityResult }
  | { kind: 'post'; key: string; post: PostResult }
  | { kind: 'status'; key: string; message: string; tone: 'muted' | 'danger' }

type Section = { title: string; data: Row[] }

function useSearchQueries(query: string) {
  const { user } = useAuth()
  const viewerId = user?.id ?? ''
  const enabled = query.length >= MIN_SEARCH_LENGTH && viewerId !== ''
  const options = { enabled, placeholderData: keepPreviousData, staleTime: 30_000 } as const
  const members = useQuery({ queryKey: searchKeys.members(query), queryFn: () => searchMembers(query, viewerId), ...options })
  const communities = useQuery({ queryKey: searchKeys.communities(query), queryFn: () => searchCommunities(query), ...options })
  const posts = useQuery({ queryKey: searchKeys.posts(query), queryFn: () => searchPosts(query), ...options })
  return { members, communities, posts }
}

function MemberRow({ member }: { member: MemberResult }) {
  const router = useRouter()
  const { colors } = useTheme()
  const details = [member.job_search, member.city].filter(Boolean).join(' · ')
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${member.display_name}, @${member.username}${details ? `, ${details}` : ''}`}
      onPress={() => router.push({ pathname: '/u/[username]', params: { username: member.username } })}
      style={({ pressed }) => [styles.row, pressed ? { backgroundColor: colors.surface2 } : null]}
      testID={`search-member-${member.username}`}
    >
      <Avatar uri={member.avatar_url} name={member.display_name} seed={member.username} size={44} />
      <View style={styles.rowText}>
        <Text variant="bodyStrong" numberOfLines={1}>
          {member.display_name}
        </Text>
        <Text variant="meta" numberOfLines={1}>
          @{member.username}
          {details ? ` · ${details}` : ''}
        </Text>
      </View>
    </Pressable>
  )
}

function CommunityRow({ community }: { community: CommunityResult }) {
  const router = useRouter()
  const { colors } = useTheme()
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`Groupe ${community.name}, ${plural(community.member_count, 'membre')}`}
      onPress={() => router.push({ pathname: '/groupes/[slug]', params: { slug: community.slug } })}
      style={({ pressed }) => [styles.row, pressed ? { backgroundColor: colors.surface2 } : null]}
      testID={`search-community-${community.slug}`}
    >
      {community.avatar_url ? (
        <Avatar uri={community.avatar_url} name={community.name} seed={community.slug} size={44} />
      ) : (
        <View style={[styles.groupIcon, { backgroundColor: colors.surface2 }]}>
          <UsersRound color={colors.ink} size={22} aria-hidden />
        </View>
      )}
      <View style={styles.rowText}>
        <Text variant="bodyStrong" numberOfLines={1}>
          {community.name}
        </Text>
        <Text variant="meta" numberOfLines={1}>
          {plural(community.member_count, 'membre')}
          {community.description ? ` · ${community.description}` : ''}
        </Text>
      </View>
    </Pressable>
  )
}

function PostRow({ post, query }: { post: PostResult; query: string }) {
  const router = useRouter()
  const { colors } = useTheme()
  const name = post.author?.display_name ?? 'Compte supprimé'
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityHint="Ouvre le post"
      onPress={() => router.push({ pathname: '/post/[id]', params: { id: post.id } })}
      style={({ pressed }) => [styles.row, styles.postRow, pressed ? { backgroundColor: colors.surface2 } : null]}
      testID={`search-post-${post.id}`}
    >
      <Avatar uri={post.author?.avatar_url} name={post.author ? name : '?'} seed={post.author?.username ?? 'compte-supprime'} size={36} />
      <View style={styles.rowText}>
        <View style={styles.postMeta}>
          <Text variant="bodyStrong" numberOfLines={1} style={styles.shrink}>
            {name}
          </Text>
          <RelativeTime date={post.created_at} mode="compact" />
        </View>
        <Text numberOfLines={3}>{excerptAround(post.body, query)}</Text>
        <View style={styles.postMeta}>
          <CategoryBadge category={post.category} />
          {post.community ? (
            <Text variant="meta" numberOfLines={1} style={styles.shrink}>
              dans {post.community.name}
            </Text>
          ) : null}
        </View>
      </View>
    </Pressable>
  )
}

/** « Qui peut m'aider ? » : un sujet ouvre la recherche par sujet d'aide (/entraide). */
function HelpersShortcut() {
  const router = useRouter()
  const { colors } = useTheme()
  return (
    <View style={[styles.helpers, { backgroundColor: colors.surface2 }]} testID="search-helpers">
      <View style={styles.helpersTitle}>
        <HandHeart color={colors.accentText} size={20} aria-hidden />
        <Text variant="bodyStrong" accessibilityRole="header">
          Qui peut m’aider ?
        </Text>
      </View>
      <Text variant="meta">Des membres proposent un coup de pouce. Choisis un sujet.</Text>
      <View style={styles.helpersChips}>
        {HELP_TOPICS.map((topic) => (
          <Chip
            key={topic}
            label={HELP_TOPIC_LABELS[topic]}
            accessibilityHint="Montre les membres qui peuvent t’aider sur ce sujet"
            onPress={() => router.push({ pathname: '/entraide', params: { sujet: topic } })}
            testID={`search-helpers-${topic}`}
          />
        ))}
      </View>
    </View>
  )
}

export type SearchResultsProps = {
  /** Saisie (déjà retardée par l'écran). */
  query: string
}

export function SearchResults({ query: raw }: SearchResultsProps) {
  const { colors } = useTheme()
  const query = normalizeSearchQuery(raw)
  const { members, communities, posts } = useSearchQueries(query)

  if (query.length < MIN_SEARCH_LENGTH) {
    return (
      <SectionList
        sections={[]}
        renderItem={() => null}
        contentInsetAdjustmentBehavior="automatic"
        keyboardDismissMode="on-drag"
        style={[styles.fill, { backgroundColor: colors.bg }]}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          <View>
            <Text tone="muted" align="center" style={styles.hint} testID="search-hint">
              Tape au moins {MIN_SEARCH_LENGTH} caractères pour chercher des posts, des membres ou des groupes.
            </Text>
            <HelpersShortcut />
          </View>
        }
      />
    )
  }

  const section = <T,>(
    title: string,
    result: { data?: T[]; isPending: boolean; isError: boolean; error: unknown },
    toRow: (item: T) => Row,
  ): Section | null => {
    if (result.isError && !result.data) {
      return { title, data: [{ kind: 'status', key: `${title}-error`, message: describeError(result.error), tone: 'danger' }] }
    }
    if (!result.data || result.data.length === 0) return null
    return { title, data: result.data.map(toRow) }
  }

  const sections = [
    section('Membres', members, (member: MemberResult) => ({ kind: 'member', key: `m-${member.id}`, member })),
    section('Groupes', communities, (community: CommunityResult) => ({ kind: 'community', key: `c-${community.id}`, community })),
    section('Posts', posts, (post: PostResult) => ({ kind: 'post', key: `p-${post.id}`, post })),
  ].filter((value): value is Section => value !== null)

  const loading = members.isFetching || communities.isFetching || posts.isFetching
  const settled = !members.isPending && !communities.isPending && !posts.isPending

  return (
    <SectionList<Row, Section>
      testID="search-results"
      sections={sections}
      keyExtractor={(row) => row.key}
      stickySectionHeadersEnabled={false}
      contentInsetAdjustmentBehavior="automatic"
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
      style={[styles.fill, { backgroundColor: colors.bg }]}
      contentContainerStyle={styles.content}
      renderSectionHeader={({ section: { title } }) => (
        <Text variant="micro" tone="muted" accessibilityRole="header" style={styles.sectionTitle}>
          {title.toLocaleUpperCase('fr')}
        </Text>
      )}
      renderItem={({ item }) => {
        switch (item.kind) {
          case 'member':
            return <MemberRow member={item.member} />
          case 'community':
            return <CommunityRow community={item.community} />
          case 'post':
            return <PostRow post={item.post} query={query} />
          case 'status':
            return (
              <Text variant="meta" tone={item.tone} style={styles.status}>
                {item.message}
              </Text>
            )
        }
      }}
      ListHeaderComponent={
        loading ? (
          <View style={styles.loading} accessibilityLiveRegion="polite">
            <ActivityIndicator color={colors.muted} />
            <Text variant="meta">Recherche…</Text>
          </View>
        ) : undefined
      }
      ListEmptyComponent={
        settled && !loading ? (
          <EmptyState icon={SearchX} title={`Aucun résultat pour « ${query} »`} message="Essaie avec un autre mot, un pseudo ou le nom d’un groupe." testID="search-empty" />
        ) : undefined
      }
    />
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { paddingHorizontal: space[2], paddingBottom: space[10] },
  hint: { padding: space[6] },
  sectionTitle: { paddingHorizontal: space[3], paddingTop: space[5], paddingBottom: space[2], letterSpacing: 1.2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3], minHeight: MIN_TOUCH + 12, paddingHorizontal: space[3], paddingVertical: space[2], borderRadius: radii.field },
  postRow: { alignItems: 'flex-start' },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  postMeta: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  shrink: { flexShrink: 1 },
  groupIcon: { width: 44, height: 44, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  status: { paddingHorizontal: space[3], paddingVertical: space[2] },
  loading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space[2], paddingVertical: space[3] },
  helpers: { marginHorizontal: space[4], padding: space[4], gap: space[2], borderRadius: radii.card },
  helpersTitle: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  helpersChips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2], marginTop: space[1] },
})
