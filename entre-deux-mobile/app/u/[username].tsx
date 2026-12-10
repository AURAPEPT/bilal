// Propriétaire : MOBILE-FIL
/**
 * Profil public d'un membre (le sien compris, depuis « Mon espace ») : en-tête (avatar squircle,
 * nom, pseudo, situation, bio, recherche, ville), actions selon la relation (ajouter en ami,
 * message, modifier son profil, signaler, bloquer) et ses posts (`PostList scope author`).
 * Paramètre : `username`. Introuvable s'il n'existe pas, n'a pas fini son inscription ou en cas
 * de blocage (on ne distingue pas, comme le site).
 * Déclaré dans src/features/coquille/routes.ts (garde de session).
 */
import { useQuery } from '@tanstack/react-query'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import PenLine from 'lucide-react-native/icons/pen-line'
import UserRound from 'lucide-react-native/icons/user-round'
import { StyleSheet, View } from 'react-native'
import { describeError } from '@/features/posts/errors'
import { PostList } from '@/features/posts/PostList'
import { ProfileActions } from '@/features/profil/ProfileActions'
import { ProfileHeader } from '@/features/profil/ProfileHeader'
import { fetchProfileByUsername, fetchRelation, handleFrom, profileKeys } from '@/features/profil/queries'
import { useAuth } from '@/lib/auth'
import { space } from '@/theme'
import { EmptyState, Screen, Skeleton, Text } from '@/ui'

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? ''
}

function ProfileSkeleton() {
  return (
    <View style={styles.skeleton} accessibilityLabel="Chargement du profil…" accessible>
      <View style={styles.skeletonRow}>
        <Skeleton width={88} height={88} radius={31} />
        <View style={styles.skeletonLines}>
          <Skeleton width="70%" height={24} />
          <Skeleton width="40%" height={14} />
          <Skeleton width={140} height={22} radius="pill" />
        </View>
      </View>
      <Skeleton width="100%" height={14} />
      <Skeleton width="65%" height={14} />
      <Skeleton width={180} height={48} radius="pill" />
    </View>
  )
}

export default function ProfilePage() {
  const params = useLocalSearchParams<{ username: string }>()
  const handle = handleFrom(first(params.username))
  const router = useRouter()
  const { user } = useAuth()
  const viewerId = user?.id ?? null

  const profileQuery = useQuery({
    queryKey: profileKeys.byUsername(handle),
    queryFn: () => fetchProfileByUsername(handle, viewerId ?? ''),
    enabled: viewerId !== null && handle.length > 0,
  })
  const profile = profileQuery.data ?? null
  const relationQuery = useQuery({
    queryKey: profileKeys.relation(profile?.id ?? ''),
    queryFn: () => fetchRelation(profile?.id ?? '', viewerId ?? ''),
    enabled: profile !== null && !profile.is_me && viewerId !== null,
  })

  const leave = () => {
    if (router.canGoBack()) router.back()
    else router.replace('/fil')
  }

  const notFound = (profileQuery.isSuccess && profile === null) || relationQuery.data?.state === 'blocked'
  if (notFound) {
    return (
      <Screen title="Profil" largeTitle={false}>
        <EmptyState
          icon={UserRound}
          title="Profil introuvable"
          message="Ce compte n’existe pas, ou il n’est plus visible."
          action={{ label: 'Retour', onPress: leave, variant: 'secondary' }}
          testID="profile-not-found"
        />
      </Screen>
    )
  }

  if (!profile) {
    return (
      <Screen title="Profil" largeTitle={false}>
        {profileQuery.isError ? (
          <EmptyState
            title="Ce profil n’a pas pu se charger"
            message={describeError(profileQuery.error)}
            action={{ label: 'Réessayer', onPress: () => void profileQuery.refetch(), variant: 'secondary' }}
          />
        ) : (
          <ProfileSkeleton />
        )}
      </Screen>
    )
  }

  const firstName = profile.display_name.split(/\s+/)[0] || profile.display_name
  const header = (
    <View style={styles.header}>
      <ProfileHeader profile={profile} actions={<ProfileActions profile={profile} relation={relationQuery.data ?? null} onBlocked={leave} />} />
      <Text variant="heading">{profile.is_me ? 'Mes posts' : 'Posts'}</Text>
    </View>
  )

  const empty = profile.is_me ? (
    <EmptyState
      icon={PenLine}
      title="Tu n’as encore rien posté"
      message="Une question, une astuce, une victoire : ton premier post peut aider quelqu’un."
      action={{ label: 'Poster', icon: PenLine, onPress: () => router.navigate('/poster') }}
    />
  ) : (
    <EmptyState icon={PenLine} title={`${firstName} n’a encore rien posté`} message="Ses posts visibles par toi s’afficheront ici." />
  )

  return (
    <>
      <Stack.Screen options={{ title: profile.is_me ? 'Mon profil' : profile.display_name, headerLargeTitleEnabled: false }} />
      <PostList
        scope={{ kind: 'author', authorId: profile.id }}
        header={header}
        empty={empty}
        onRefresh={() => Promise.all([profileQuery.refetch(), relationQuery.refetch()])}
        testID="profile-posts"
      />
    </>
  )
}

const styles = StyleSheet.create({
  header: { gap: space[6] },
  skeleton: { gap: space[4] },
  skeletonRow: { flexDirection: 'row', alignItems: 'center', gap: space[4] },
  skeletonLines: { flex: 1, gap: space[2] },
})
