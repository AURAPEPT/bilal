// Propriétaire : MOBILE-SOCIAL
/**
 * Membres d'un groupe (paramètre `slug`), visibles par les membres actifs (RLS). Owner/admin :
 * demandes en attente (accepter / refuser). Propriétaire : nommer ou retirer un·e admin.
 * Exclusion selon les droits (memberPermissions), signalement d'un membre. Comme member-list du site.
 */
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import Check from 'lucide-react-native/icons/check'
import Ellipsis from 'lucide-react-native/icons/ellipsis'
import UsersRound from 'lucide-react-native/icons/users-round'
import X from 'lucide-react-native/icons/x'
import { useMemo, useState } from 'react'
import { RefreshControl, StyleSheet, View } from 'react-native'
import {
  approveMember,
  fetchCommunityMembers,
  groupKeys,
  memberPermissions,
  removeMember,
  setMemberRole,
  type Community,
} from '@/features/groupes/api'
import { useCommunity, useInvalidateCommunities } from '@/features/groupes/hooks'
import { useReportAction } from '@/features/signalement/actions'
import { useAuth } from '@/lib/auth'
import { ROLE_LABELS, canManageCommunity, type CommunityMemberView, type MembershipStatus } from '@/shared/communities/types'
import type { ActionResult } from '@/features/messages/api'
import { UNAVAILABLE_ACCOUNT } from '@/shared/messages/types'
import { humanizeError } from '@/shared/errors'
import { MIN_TOUCH, space } from '@/theme'
import { Avatar, Badge, Button, Card, Divider, EmptyState, IconButton, Screen, Skeleton, Text, confirm, useActionSheet, useToast, type ActionSheetAction } from '@/ui'

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? ''
}

const memberName = (member: CommunityMemberView) => member.profile?.display_name ?? UNAVAILABLE_ACCOUNT

function useMembers(community: Community | null, status: MembershipStatus, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: groupKeys.members(community?.slug ?? '', status),
    queryFn: ({ pageParam }) => fetchCommunityMembers(community?.id ?? '', status, pageParam),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.hasMore ? last.nextOffset : undefined),
    enabled: enabled && community !== null,
  })
}

function MemberIdentity({ member, me }: { member: CommunityMemberView; me: boolean }) {
  const profile = member.profile
  return (
    <>
      <Avatar uri={profile?.avatar_url} name={memberName(member)} seed={profile?.username} size={44} />
      <View style={styles.identity}>
        <Text variant="bodyStrong" numberOfLines={1}>
          {me ? `${memberName(member)} (toi)` : memberName(member)}
        </Text>
        {profile ? (
          <Text variant="meta" numberOfLines={1}>
            @{profile.username}
          </Text>
        ) : null}
      </View>
    </>
  )
}

function ListSkeleton() {
  return (
    <View accessible accessibilityLabel="Chargement des membres">
      <Card style={styles.skeleton}>
      {[0, 1, 2].map((i) => (
        <View key={i} style={styles.row}>
          <Skeleton width={44} height={44} radius={16} />
          <View style={styles.identity}>
            <Skeleton width="50%" height={16} />
            <Skeleton width="30%" height={14} />
          </View>
        </View>
      ))}
      </Card>
    </View>
  )
}

export default function GroupMembers() {
  const params = useLocalSearchParams<{ slug: string }>()
  const slug = first(params.slug)
  const router = useRouter()
  const toast = useToast()
  const client = useQueryClient()
  const { user } = useAuth()
  const viewerId = user?.id ?? ''
  const { showActionSheet } = useActionSheet()
  const report = useReportAction()
  const invalidate = useInvalidateCommunities()
  const communityQuery = useCommunity(slug)
  const community = communityQuery.data ?? null
  const isMember = community?.my_status === 'active'
  const manages = community ? canManageCommunity(community) : false
  const members = useMembers(community, 'active', isMember)
  const requests = useMembers(community, 'pending', manages)
  const [busy, setBusy] = useState<string | null>(null)
  const [pulling, setPulling] = useState(false)

  const memberList = useMemo(() => members.data?.pages.flatMap((p) => p.members) ?? [], [members.data])
  const requestList = useMemo(() => requests.data?.pages.flatMap((p) => p.members) ?? [], [requests.data])

  const refreshAll = () => {
    invalidate()
    void client.invalidateQueries({ queryKey: groupKeys.members(slug, 'active') })
    void client.invalidateQueries({ queryKey: groupKeys.members(slug, 'pending') })
  }

  const run = async (key: string, action: () => Promise<ActionResult>, success: string, failure: string) => {
    setBusy(key)
    try {
      const result = await action()
      if (!result.ok) {
        toast.show({ message: `${failure}. ${result.error}`, tone: 'danger' })
        return false
      }
      toast.show({ message: success, tone: 'success' })
      refreshAll()
      return true
    } catch (error) {
      toast.show({ message: `${failure}. ${humanizeError(error)}`, tone: 'danger' })
      return false
    } finally {
      setBusy(null)
    }
  }

  const approve = (member: CommunityMemberView) =>
    community && void run(`approve:${member.user_id}`, () => approveMember(community.id, member.user_id), `${memberName(member)} a rejoint le groupe`, 'La demande n’a pas été acceptée')

  const refuse = (member: CommunityMemberView) =>
    community && void run(`refuse:${member.user_id}`, () => removeMember(community.id, member.user_id, viewerId), 'Demande refusée', 'La demande n’a pas été refusée')

  const exclude = async (member: CommunityMemberView) => {
    if (!community) return
    const ok = await confirm({
      title: `Exclure ${memberName(member)} du groupe ?`,
      message: `Cette personne ne fera plus partie de « ${community.name} » et ne pourra plus y publier. Elle ne sera pas prévenue.`,
      confirmLabel: 'Exclure',
      destructive: true,
    })
    if (!ok) return
    await run(`remove:${member.user_id}`, () => removeMember(community.id, member.user_id, viewerId), `${memberName(member)} ne fait plus partie du groupe`, 'Cette personne n’a pas été exclue')
  }

  const changeRole = (member: CommunityMemberView, role: 'admin' | 'member') =>
    community &&
    void run(
      `role:${member.user_id}`,
      () => setMemberRole(community.id, member.user_id, role, viewerId),
      role === 'admin' ? `${memberName(member)} est maintenant admin` : `${memberName(member)} n’est plus admin`,
      'Le rôle n’a pas changé',
    )

  const openMenu = (member: CommunityMemberView) => {
    const rights = memberPermissions({ role: community?.my_role ?? null, userId: viewerId }, member)
    const profile = member.profile
    const actions: ActionSheetAction[] = []
    if (profile) actions.push({ label: 'Voir le profil', onPress: () => router.push({ pathname: '/u/[username]', params: { username: profile.username } }) })
    if (rights.promote) actions.push({ label: 'Nommer admin', onPress: () => changeRole(member, 'admin') })
    if (rights.demote) actions.push({ label: 'Retirer le rôle d’admin', onPress: () => changeRole(member, 'member') })
    if (profile && member.user_id !== viewerId) {
      actions.push({ label: `Signaler ${profile.display_name}`, onPress: () => report({ type: 'profile', id: member.user_id, label: profile.display_name }) })
    }
    if (rights.exclude) actions.push({ label: 'Exclure du groupe', destructive: true, onPress: () => void exclude(member) })
    if (actions.length === 0) return
    showActionSheet({ title: memberName(member), actions })
  }

  const onRefresh = async () => {
    setPulling(true)
    await Promise.all([communityQuery.refetch(), isMember ? members.refetch() : null, manages ? requests.refetch() : null])
    setPulling(false)
  }

  const title = <Stack.Screen options={{ title: community ? `Membres · ${community.name}` : 'Membres' }} />

  if (communityQuery.isPending) {
    return (
      <>
        {title}
        <Screen largeTitle={false}>
          <ListSkeleton />
        </Screen>
      </>
    )
  }
  if (communityQuery.isError || !community) {
    return (
      <>
        {title}
        <Screen largeTitle={false}>
          <EmptyState
            icon={UsersRound}
            title={communityQuery.isError ? 'Les membres n’ont pas pu s’afficher' : 'Ce groupe n’existe pas (ou plus)'}
            message={communityQuery.isError ? humanizeError(communityQuery.error) : 'Il a peut-être été supprimé, ou le lien est incomplet.'}
            action={communityQuery.isError ? { label: 'Réessayer', onPress: () => void communityQuery.refetch() } : undefined}
          />
        </Screen>
      </>
    )
  }
  if (!isMember) {
    return (
      <>
        {title}
        <Screen largeTitle={false}>
          <EmptyState
            icon={UsersRound}
            title="Rejoins le groupe pour voir ses membres"
            message="La liste des membres n’est visible que par les membres du groupe."
            action={{ label: 'Retour au groupe', variant: 'secondary', onPress: () => router.back() }}
          />
        </Screen>
      </>
    )
  }

  const requestsTitle = `Demandes en attente${requestList.length > 0 ? ` (${requestList.length}${requests.hasNextPage ? '+' : ''})` : ''}`

  return (
    <>
      {title}
      <Screen largeTitle={false} contentStyle={styles.content} refreshControl={<RefreshControl refreshing={pulling} onRefresh={() => void onRefresh()} />} testID="group-members">
        {manages ? (
          <View style={styles.section}>
            <Text variant="heading">{requestsTitle}</Text>
            {requests.isPending ? (
              <ListSkeleton />
            ) : requests.isError ? (
              <Text variant="meta" tone="danger">
                {humanizeError(requests.error)}
              </Text>
            ) : requestList.length === 0 ? (
              <Text variant="meta">Aucune demande en attente. Quand quelqu’un voudra rejoindre le groupe, ça s’affichera ici.</Text>
            ) : (
              <Card padded={false}>
                {requestList.map((member, index) => (
                  <View key={member.user_id}>
                    {index > 0 ? <Divider inset={space[4] + 44 + space[3]} /> : null}
                    <View style={styles.row}>
                      <MemberIdentity member={member} me={false} />
                      <IconButton
                        icon={Check}
                        accessibilityLabel={`Accepter la demande de ${memberName(member)}`}
                        onPress={() => approve(member)}
                        disabled={busy !== null}
                        testID={`approve-${member.user_id}`}
                      />
                      <IconButton
                        icon={X}
                        accessibilityLabel={`Refuser la demande de ${memberName(member)}`}
                        onPress={() => refuse(member)}
                        disabled={busy !== null}
                      />
                    </View>
                  </View>
                ))}
              </Card>
            )}
            {requests.hasNextPage ? (
              <Button label="Afficher plus de demandes" variant="ghost" size="sm" loading={requests.isFetchingNextPage} onPress={() => void requests.fetchNextPage()} />
            ) : null}
          </View>
        ) : null}

        <View style={styles.section}>
          <Text variant="heading">Membres</Text>
          {members.isPending ? (
            <ListSkeleton />
          ) : members.isError ? (
            <EmptyState
              icon={UsersRound}
              title="Les membres n’ont pas pu s’afficher"
              message={humanizeError(members.error)}
              action={{ label: 'Réessayer', onPress: () => void members.refetch() }}
            />
          ) : memberList.length === 0 ? (
            <EmptyState icon={UsersRound} title="Personne à afficher" message="Les membres du groupe apparaîtront ici." />
          ) : (
            <Card padded={false}>
              {memberList.map((member, index) => {
                const me = member.user_id === viewerId
                return (
                  <View key={member.user_id}>
                    {index > 0 ? <Divider inset={space[4] + 44 + space[3]} /> : null}
                    <View style={styles.row}>
                      <MemberIdentity member={member} me={me} />
                      {member.role !== 'member' ? <Badge label={ROLE_LABELS[member.role]} tone="accent" /> : null}
                      {!me ? (
                        <IconButton
                          icon={Ellipsis}
                          accessibilityLabel={`Options pour ${memberName(member)}`}
                          onPress={() => openMenu(member)}
                          disabled={busy !== null}
                          testID={`member-menu-${member.user_id}`}
                        />
                      ) : null}
                    </View>
                  </View>
                )
              })}
            </Card>
          )}
          {members.hasNextPage ? (
            <Button label="Afficher plus de membres" variant="ghost" size="sm" loading={members.isFetchingNextPage} onPress={() => void members.fetchNextPage()} />
          ) : null}
        </View>
      </Screen>
    </>
  )
}

const styles = StyleSheet.create({
  content: { gap: space[8], paddingBottom: space[10] },
  section: { gap: space[3] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3], paddingHorizontal: space[4], paddingVertical: space[2], minHeight: MIN_TOUCH + 16 },
  identity: { flex: 1, gap: 2 },
  skeleton: { gap: space[4] },
})
