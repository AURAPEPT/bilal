// Propriétaire : MOBILE-SOCIAL
/**
 * Page d'un groupe (paramètre `slug`) : en-tête (avatar, nom, visibilité, membres, mon rôle,
 * description), rejoindre / demander / annuler / quitter, posts du groupe (PostList du Fil),
 * « Publier dans le groupe ». Menu « … » : membres, réglages (admins), signaler, quitter.
 * Groupe privé vu de l'extérieur : seulement l'en-tête et l'explication, comme le site.
 */
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import Ellipsis from 'lucide-react-native/icons/ellipsis'
import Lock from 'lucide-react-native/icons/lock'
import MessagesSquare from 'lucide-react-native/icons/messages-square'
import SquarePen from 'lucide-react-native/icons/square-pen'
import UserPlus from 'lucide-react-native/icons/user-plus'
import UsersRound from 'lucide-react-native/icons/users-round'
import { useState } from 'react'
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native'
import { joinCommunity, leaveCommunity, leaveDescription, type Community } from '@/features/groupes/api'
import { useCommunity, useInvalidateCommunities, usePatchCommunity } from '@/features/groupes/hooks'
import { MembershipBadge, Notice, VisibilityBadge } from '@/features/groupes/ui'
import { HeaderActions } from '@/features/messages/ui/HeaderActions'
import { PostList } from '@/features/posts/PostList'
import { useReportAction } from '@/features/signalement/actions'
import { useAuth } from '@/lib/auth'
import { canManageCommunity, canViewCommunity, membersLabel } from '@/shared/communities/types'
import { humanizeError } from '@/shared/errors'
import { space, useTheme } from '@/theme'
import { Avatar, Button, EmptyState, Skeleton, Text, confirm, useActionSheet, useToast, type ActionSheetAction } from '@/ui'

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? ''
}

function GroupHeader({ community, busy, onJoin, onCancel, onPublish, onMembers }: {
  community: Community
  busy: boolean
  onJoin: () => void
  onCancel: () => void
  onPublish: () => void
  onMembers: () => void
}) {
  const { isSuspended } = useAuth()
  const status = community.my_status
  return (
    <View style={styles.header}>
      <View style={styles.identity}>
        <Avatar path={community.avatar_path} name={community.name} seed={community.slug} size={72} />
        <View style={styles.identityText}>
          <Text variant="title" numberOfLines={3}>
            {community.name}
          </Text>
          <View style={styles.badges}>
            <VisibilityBadge visibility={community.visibility} />
            <MembershipBadge community={community} />
          </View>
          <Text variant="meta">{membersLabel(community.member_count)}</Text>
        </View>
      </View>
      {community.description ? <Text selectable>{community.description}</Text> : null}
      <View style={styles.actions}>
        {status === null ? (
          <Button
            label={community.visibility === 'private' ? 'Demander à rejoindre' : 'Rejoindre le groupe'}
            icon={UserPlus}
            loading={busy}
            loadingLabel="Envoi…"
            onPress={onJoin}
          />
        ) : status === 'pending' ? (
          <Button label="Annuler ma demande" variant="secondary" loading={busy} onPress={onCancel} />
        ) : (
          <>
            {!isSuspended ? <Button label="Publier dans le groupe" icon={SquarePen} onPress={onPublish} /> : null}
            <Button label="Membres" icon={UsersRound} variant="secondary" onPress={onMembers} />
          </>
        )}
      </View>
      {status === 'active' ? (
        isSuspended ? (
          <Notice icon={Lock}>Ton compte est suspendu : tu peux lire le groupe, mais plus y publier pour l’instant.</Notice>
        ) : null
      ) : canViewCommunity(community) ? (
        <Notice icon={UserPlus}>Rejoins le groupe pour publier et répondre aux posts.</Notice>
      ) : null}
    </View>
  )
}

function HeaderSkeleton() {
  return (
    <View style={[styles.header, styles.padded]} accessible accessibilityLabel="Chargement du groupe">
      <View style={styles.identity}>
        <Skeleton width={72} height={72} radius={24} />
        <View style={styles.identityText}>
          <Skeleton width="70%" height={24} />
          <Skeleton width="40%" height={16} />
        </View>
      </View>
      <Skeleton width="90%" height={16} />
      <Skeleton width={180} height={44} radius={22} />
    </View>
  )
}

export default function GroupPage() {
  const params = useLocalSearchParams<{ slug: string }>()
  const slug = first(params.slug)
  const router = useRouter()
  const toast = useToast()
  const { colors } = useTheme()
  const { user } = useAuth()
  const { showActionSheet } = useActionSheet()
  const report = useReportAction()
  const query = useCommunity(slug)
  const invalidate = useInvalidateCommunities()
  const patch = usePatchCommunity(slug)
  const [busy, setBusy] = useState(false)
  const [pulling, setPulling] = useState(false)
  const community = query.data ?? null

  const join = async () => {
    if (!community || busy) return
    setBusy(true)
    const result = await joinCommunity(community.id)
    setBusy(false)
    if (!result.ok) return toast.show({ message: `Impossible de rejoindre le groupe. ${result.error}`, tone: 'danger' })
    if (result.data === 'active') {
      patch({ my_status: 'active', my_role: 'member', member_count: community.member_count + 1 })
      toast.show({ message: 'Tu as rejoint le groupe', tone: 'success' })
    } else {
      patch({ my_status: 'pending', my_role: null })
      toast.show({ message: 'Demande envoyée. Les admins du groupe vont la regarder : tu seras prévenu·e de leur réponse.', tone: 'success' })
    }
    invalidate({ feed: community.visibility === 'private' })
  }

  const leave = async (cancelling: boolean) => {
    if (!community || !user || busy) return
    const ok = cancelling
      ? await confirm({ title: 'Annuler ta demande ?', message: 'Tu pourras en refaire une plus tard.', confirmLabel: 'Annuler la demande', cancelLabel: 'Garder ma demande' })
      : await confirm({ title: `Quitter « ${community.name} » ?`, message: leaveDescription(community), confirmLabel: 'Quitter le groupe', destructive: true })
    if (!ok) return
    setBusy(true)
    const result = await leaveCommunity(community.id, user.id)
    setBusy(false)
    if (!result.ok) {
      return toast.show({ message: `${cancelling ? 'Ta demande n’a pas été annulée' : 'Impossible de quitter le groupe'}. ${result.error}`, tone: 'danger' })
    }
    invalidate({ feed: true })
    if (result.data.deleted) {
      toast.show({ message: 'Groupe supprimé : tu étais la dernière personne du groupe.', tone: 'success' })
      router.back()
      return
    }
    patch({ my_status: null, my_role: null, member_count: cancelling ? community.member_count : Math.max(0, community.member_count - 1) })
    toast.show({ message: cancelling ? 'Demande annulée' : 'Tu as quitté le groupe', tone: 'success' })
  }

  const openMembers = () => community && router.push({ pathname: '/groupes/membres', params: { slug: community.slug } })
  const openSettings = () => community && router.push({ pathname: '/groupes/a-propos', params: { slug: community.slug } })
  const publish = () => community && router.push({ pathname: '/poster', params: { communityId: community.id } })

  const openMenu = () => {
    if (!community) return
    const actions: ActionSheetAction[] = []
    if (community.my_status === 'active') actions.push({ label: 'Membres', onPress: openMembers })
    if (canManageCommunity(community)) actions.push({ label: 'Réglages du groupe', onPress: openSettings })
    else actions.push({ label: 'À propos du groupe', onPress: openSettings })
    actions.push({ label: 'Signaler le groupe', onPress: () => report({ type: 'community', id: community.id, label: `le groupe « ${community.name} »` }) })
    if (community.my_status === 'active') actions.push({ label: 'Quitter le groupe', destructive: true, onPress: () => void leave(false) })
    if (community.my_status === 'pending') actions.push({ label: 'Annuler ma demande', onPress: () => void leave(true) })
    showActionSheet({ title: community.name, actions })
  }

  const refreshHeader = () => query.refetch()

  const screen = (
    <>
      <Stack.Screen options={{ title: community?.name ?? 'Groupe' }} />
      {community ? (
        <HeaderActions actions={[{ key: 'menu', label: 'Options du groupe', sf: 'ellipsis', icon: Ellipsis, onPress: openMenu }]} />
      ) : null}
    </>
  )

  if (query.isPending) {
    return (
      <>
        {screen}
        <ScrollView style={{ backgroundColor: colors.bg }} contentInsetAdjustmentBehavior="automatic">
          <HeaderSkeleton />
        </ScrollView>
      </>
    )
  }

  if (query.isError || !community) {
    return (
      <>
        {screen}
        <ScrollView style={{ backgroundColor: colors.bg }} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.padded}>
          {query.isError ? (
            <EmptyState
              icon={UsersRound}
              title="Le groupe n’a pas pu s’afficher"
              message={humanizeError(query.error)}
              action={{ label: 'Réessayer', onPress: () => void query.refetch() }}
            />
          ) : (
            <EmptyState
              icon={UsersRound}
              title="Ce groupe n’existe pas (ou plus)"
              message="Il a peut-être été supprimé, ou le lien est incomplet."
              action={{ label: 'Voir les groupes', variant: 'secondary', onPress: () => router.navigate('/groupes') }}
            />
          )}
        </ScrollView>
      </>
    )
  }

  const header = (
    <GroupHeader
      community={community}
      busy={busy}
      onJoin={() => void join()}
      onCancel={() => void leave(true)}
      onPublish={publish}
      onMembers={openMembers}
    />
  )

  if (!canViewCommunity(community)) {
    return (
      <>
        {screen}
        <ScrollView
          style={{ backgroundColor: colors.bg }}
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={[styles.padded, styles.gate]}
          refreshControl={
            <RefreshControl
              refreshing={pulling}
              onRefresh={async () => {
                setPulling(true)
                await refreshHeader()
                setPulling(false)
              }}
            />
          }
        >
          {header}
          <EmptyState
            icon={Lock}
            title="Ce groupe est privé"
            message={
              community.my_status === 'pending'
                ? 'Ta demande est envoyée : tu verras les posts et les membres dès qu’un·e admin l’aura acceptée.'
                : 'Seuls ses membres voient les posts. Demande à le rejoindre : un·e admin acceptera ta demande.'
            }
          />
        </ScrollView>
      </>
    )
  }

  const member = community.my_status === 'active'
  return (
    <>
      {screen}
      <PostList
        key={`${community.id}:${community.my_status ?? 'none'}`}
        scope={{ kind: 'community', communityId: community.id }}
        header={<View style={styles.padded}>{header}</View>}
        onRefresh={refreshHeader}
        testID="group-posts"
        empty={
          <EmptyState
            icon={MessagesSquare}
            title="Pas encore de post dans ce groupe"
            message={member ? 'Une question, une astuce, une victoire : lance la discussion.' : 'Rejoins le groupe et lance la première discussion.'}
            action={member ? { label: 'Publier dans le groupe', icon: SquarePen, onPress: publish } : undefined}
          />
        }
      />
    </>
  )
}

const styles = StyleSheet.create({
  padded: { padding: space[4] },
  gate: { gap: space[6] },
  header: { gap: space[4] },
  identity: { flexDirection: 'row', alignItems: 'center', gap: space[4] },
  identityText: { flex: 1, gap: space[1] },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
})
