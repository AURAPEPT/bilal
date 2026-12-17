// Propriétaire : MOBILE-SOCIAL
/**
 * Infos d'un groupe de discussion (feuille), comme GroupInfoSheet du site : membres (admin,
 * toi), profil et signalement d'un membre, ajout de membres, quitter le groupe.
 * Paramètre : `id` (conversation).
 */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import LogOut from 'lucide-react-native/icons/log-out'
import UserPlus from 'lucide-react-native/icons/user-plus'
import UsersRound from 'lucide-react-native/icons/users-round'
import { StyleSheet, View } from 'react-native'
import { fetchConversation, leaveConversation } from '@/features/messages/api'
import { messageKeys } from '@/features/messages/keys'
import { isUuid } from '@/features/messages/realtime'
import { useReportAction } from '@/features/signalement/actions'
import { useAuth } from '@/lib/auth'
import { membersLabel } from '@/shared/communities/types'
import { humanizeError } from '@/shared/errors'
import { GROUP_CHAT_MAX_MEMBERS, personName, type ConversationMemberView } from '@/shared/messages/types'
import { space } from '@/theme'
import { Avatar, Badge, Card, Divider, EmptyState, ListItem, Screen, Skeleton, Text, confirm, useActionSheet, useToast } from '@/ui'

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? ''
}

export default function GroupChatInfo() {
  const params = useLocalSearchParams<{ id?: string }>()
  const conversationId = first(params.id)
  const router = useRouter()
  const toast = useToast()
  const queryClient = useQueryClient()
  const report = useReportAction()
  const { showActionSheet } = useActionSheet()
  const { user, isSuspended } = useAuth()
  const viewerId = user?.id ?? ''

  const query = useQuery({
    queryKey: messageKeys.detail(conversationId),
    queryFn: () => fetchConversation(conversationId, viewerId),
    enabled: isUuid(conversationId) && Boolean(viewerId),
  })
  const conversation = query.data

  if (query.isPending && isUuid(conversationId)) {
    return (
      <Screen>
        <Skeleton height={28} width="60%" />
        <Skeleton height={56} />
        <Skeleton height={56} />
      </Screen>
    )
  }
  if (!conversation || !conversation.is_group) {
    return (
      <Screen>
        <EmptyState
          icon={UsersRound}
          title={query.isError ? 'Les infos n’ont pas pu s’afficher' : 'Groupe introuvable'}
          message={query.isError ? humanizeError(query.error) : 'Ce groupe n’existe pas (ou plus), ou tu n’en fais plus partie.'}
          action={query.isError ? { label: 'Réessayer', onPress: () => void query.refetch() } : undefined}
        />
      </Screen>
    )
  }

  const count = conversation.members.length
  const full = count >= GROUP_CHAT_MAX_MEMBERS

  function openMember(member: ConversationMemberView) {
    const profile = member.profile
    if (!profile || member.user_id === viewerId) return
    showActionSheet({
      title: profile.display_name,
      actions: [
        { label: 'Voir le profil', onPress: () => router.push({ pathname: '/u/[username]', params: { username: profile.username } }) },
        { label: `Signaler ${profile.display_name}`, onPress: () => report({ type: 'profile', id: member.user_id, label: `le profil de ${profile.display_name}` }) },
      ],
    })
  }

  async function leave() {
    if (!conversation) return
    const ok = await confirm({
      title: `Quitter « ${conversation.title} » ?`,
      message: 'Tu ne verras plus les messages du groupe.',
      confirmLabel: 'Quitter le groupe',
      destructive: true,
    })
    if (!ok) return
    const result = await leaveConversation(conversation.id)
    if (!result.ok) {
      toast.show({ message: result.error, tone: 'danger' })
      return
    }
    toast.show({ message: 'Tu as quitté le groupe', tone: 'success' })
    void queryClient.invalidateQueries({ queryKey: messageKeys.all })
    router.dismissTo('/messages')
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Infos du groupe' }} />
      <View style={styles.head}>
        <Text variant="title">{conversation.title}</Text>
        <Text variant="meta">
          Groupe de discussion · {membersLabel(count)}
          {full ? ' (complet)' : ''}
        </Text>
      </View>

      <Card padded={false}>
        {!full && !isSuspended ? (
          <>
            <ListItem
              title="Ajouter des membres"
              icon={UserPlus}
              onPress={() => router.push({ pathname: '/messages/nouveau', params: { mode: 'ajout', id: conversation.id } })}
            />
            <Divider />
          </>
        ) : null}
        <ListItem title="Quitter le groupe" icon={LogOut} destructive onPress={() => void leave()} />
      </Card>

      <Text variant="heading">Membres</Text>
      <Card padded={false}>
        {conversation.members.map((member, index) => {
          const me = member.user_id === viewerId
          const name = me ? `${personName(member.profile)} (toi)` : personName(member.profile)
          return (
            <View key={member.user_id}>
              {index > 0 ? <Divider inset={space[4] + 44 + space[3]} /> : null}
              <ListItem
                title={name}
                subtitle={member.profile ? `@${member.profile.username}` : undefined}
                leading={<Avatar uri={member.profile?.avatar_url} name={personName(member.profile)} seed={member.profile?.username} size={44} />}
                trailing={member.role === 'admin' ? <Badge label="Admin" tone="lilac" /> : undefined}
                onPress={me || !member.profile ? undefined : () => openMember(member)}
                accessibilityHint={me || !member.profile ? undefined : 'Voir le profil ou signaler.'}
              />
            </View>
          )
        })}
      </Card>
    </Screen>
  )
}

const styles = StyleSheet.create({
  head: { gap: space[1] },
})
