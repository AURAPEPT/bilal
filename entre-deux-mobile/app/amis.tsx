// Propriétaire : MOBILE-SOCIAL
/**
 * Amis : mes ami·es (envoyer un message, retirer), demandes reçues (accepter, refuser) et
 * envoyées (annuler), comme la page /amis du site. Paramètre facultatif `onglet`
 * (`amis` | `recues` | `envoyees`).
 * v1.1 (CROISSANCE) : « Inviter des potes » dans l'état vide de la liste d'amis.
 */
import { useQueryClient } from '@tanstack/react-query'
import * as Haptics from 'expo-haptics'
import { useLocalSearchParams, useRouter } from 'expo-router'
import Ellipsis from 'lucide-react-native/icons/ellipsis'
import Inbox from 'lucide-react-native/icons/inbox'
import Send from 'lucide-react-native/icons/send'
import UsersRound from 'lucide-react-native/icons/users-round'
import { useCallback, useMemo, useState } from 'react'
import { FlatList, Pressable, RefreshControl, StyleSheet, View, type ListRenderItem } from 'react-native'
import { cancelFriendRequest, removeFriend, respondFriendRequest, useFriendRequests, useFriends } from '@/features/amis/api'
import { InviteFriendsButton } from '@/features/croissance/InviteFriendsButton'
import { formatRelative } from '@/features/messages/format'
import { useStartConversation } from '@/features/messages/startConversation'
import { useNow } from '@/features/messages/useNow'
import { useAuth } from '@/lib/auth'
import { queryKeys } from '@/lib/query'
import { humanizeError } from '@/shared/errors'
import type { FriendRequestView, ProfileSummary } from '@/shared/profiles/types'
import { space, useTheme } from '@/theme'
import { Avatar, Button, Divider, EmptyState, IconButton, SegmentedControl, Skeleton, Text, confirm, useActionSheet, useToast } from '@/ui'

type Tab = 'amis' | 'recues' | 'envoyees'

type Row = { kind: 'friend'; friend: ProfileSummary } | { kind: 'request'; request: FriendRequestView; incoming: boolean }

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value
}

function Person({ profile, detail }: { profile: ProfileSummary; detail?: string }) {
  const line = [`@${profile.username}`, profile.job_search, profile.city].filter(Boolean).join(' · ')
  return (
    <View style={styles.person}>
      <Avatar uri={profile.avatar_url} name={profile.display_name} seed={profile.username} size={48} />
      <View style={styles.texts}>
        <Text variant="bodyStrong" numberOfLines={1}>
          {profile.display_name}
        </Text>
        <Text variant="meta" numberOfLines={2}>
          {line}
        </Text>
        {detail ? <Text variant="micro" tone="muted">{detail}</Text> : null}
      </View>
    </View>
  )
}

export default function FriendsScreen() {
  const params = useLocalSearchParams<{ onglet?: string }>()
  const initialTab = first(params.onglet)
  const router = useRouter()
  const toast = useToast()
  const queryClient = useQueryClient()
  const { colors } = useTheme()
  const { user } = useAuth()
  const userId = user?.id ?? ''
  const { showActionSheet } = useActionSheet()
  const startConversation = useStartConversation()
  const now = useNow()
  const friends = useFriends()
  const requests = useFriendRequests()
  const [tab, setTab] = useState<Tab>(initialTab === 'recues' || initialTab === 'envoyees' ? initialTab : 'amis')
  const [busy, setBusy] = useState<string | null>(null)
  const [pulling, setPulling] = useState(false)

  const received = requests.data?.received.length ?? 0
  const sent = requests.data?.sent.length ?? 0

  const rows = useMemo<Row[]>(() => {
    if (tab === 'amis') return (friends.data ?? []).map((friend) => ({ kind: 'friend', friend }))
    const list = (tab === 'recues' ? requests.data?.received : requests.data?.sent) ?? []
    return list.map((request) => ({ kind: 'request', request, incoming: tab === 'recues' }))
  }, [friends.data, requests.data, tab])

  const invalidate = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.friends.all })
    void queryClient.invalidateQueries({ queryKey: queryKeys.profiles.all })
    void queryClient.invalidateQueries({ queryKey: queryKeys.feed.all })
  }, [queryClient])

  const run = useCallback(
    async (key: string, action: () => Promise<{ ok: boolean; error?: string }>, success: string) => {
      if (busy) return
      setBusy(key)
      try {
        const result = await action()
        if (!result.ok) {
          toast.show({ message: result.error ?? humanizeError(null), tone: 'danger' })
          return
        }
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined)
        toast.show({ message: success, tone: 'success' })
        invalidate()
      } finally {
        setBusy(null)
      }
    },
    [busy, invalidate, toast],
  )

  const friendMenu = useCallback(
    (friend: ProfileSummary) => {
      showActionSheet({
        title: friend.display_name,
        actions: [
          { label: 'Envoyer un message', onPress: () => void startConversation(friend.id) },
          { label: 'Voir le profil', onPress: () => router.push({ pathname: '/u/[username]', params: { username: friend.username } }) },
          {
            label: 'Retirer de mes amis',
            destructive: true,
            onPress: async () => {
              const ok = await confirm({
                title: `Retirer ${friend.display_name} de tes amis ?`,
                message: 'Vous ne verrez plus vos posts réservés aux amis. Cette personne ne sera pas prévenue.',
                confirmLabel: 'Retirer',
                destructive: true,
              })
              if (ok) void run(friend.id, () => removeFriend(userId, friend.id), `${friend.display_name} ne fait plus partie de tes amis`)
            },
          },
        ],
      })
    },
    [router, run, showActionSheet, startConversation, userId],
  )

  const renderItem = useCallback<ListRenderItem<Row>>(
    ({ item }) => {
      if (item.kind === 'friend') {
        const friend = item.friend
        return (
          <View style={styles.row}>
            <Pressable
              style={styles.flex}
              onPress={() => router.push({ pathname: '/u/[username]', params: { username: friend.username } })}
              onLongPress={() => friendMenu(friend)}
              accessibilityRole="button"
              accessibilityLabel={`${friend.display_name}, @${friend.username}`}
              accessibilityHint="Ouvre son profil. Appui long : autres actions."
              accessibilityActions={[{ name: 'longpress', label: 'Autres actions' }]}
              onAccessibilityAction={() => friendMenu(friend)}
            >
              <Person profile={friend} />
            </Pressable>
            <Button
              label="Message"
              size="sm"
              variant="secondary"
              onPress={() => void startConversation(friend.id)}
              loading={startConversation.pending}
              accessibilityHint={`Écrire à ${friend.display_name}`}
            />
            <IconButton icon={Ellipsis} accessibilityLabel={`Autres actions pour ${friend.display_name}`} onPress={() => friendMenu(friend)} />
          </View>
        )
      }
      const { request, incoming } = item
      const profile = request.profile
      const since = formatRelative(request.created_at, now)
      return (
        <View style={styles.requestRow}>
          <Pressable
            onPress={() => router.push({ pathname: '/u/[username]', params: { username: profile.username } })}
            accessibilityRole="button"
            accessibilityLabel={`${profile.display_name}, @${profile.username}, ${incoming ? 'demande reçue' : 'demande envoyée'} ${since}`}
            accessibilityHint="Ouvre son profil."
          >
            <Person profile={profile} detail={incoming ? `Demande reçue ${since}` : `Demande envoyée ${since}`} />
          </Pressable>
          <View style={styles.actions}>
            {incoming ? (
              <>
                <Button
                  label="Accepter"
                  size="sm"
                  loading={busy === request.id}
                  disabled={busy !== null && busy !== request.id}
                  onPress={() =>
                    void run(request.id, () => respondFriendRequest(request.id, true), `Toi et ${profile.display_name}, vous êtes ami·es`)
                  }
                  accessibilityHint={`Accepter la demande de ${profile.display_name}`}
                />
                <Button
                  label="Refuser"
                  size="sm"
                  variant="ghost"
                  disabled={busy !== null}
                  onPress={() => void run(request.id, () => respondFriendRequest(request.id, false), 'Demande refusée')}
                  accessibilityHint={`Refuser la demande de ${profile.display_name}. Cette personne ne sera pas prévenue.`}
                />
              </>
            ) : (
              <Button
                label="Annuler la demande"
                size="sm"
                variant="secondary"
                loading={busy === request.id}
                disabled={busy !== null && busy !== request.id}
                onPress={() => void run(request.id, () => cancelFriendRequest(userId, profile.id), 'Demande annulée')}
              />
            )}
          </View>
        </View>
      )
    },
    [busy, friendMenu, now, router, run, startConversation, userId],
  )

  const active = tab === 'amis' ? friends : requests
  const onRefresh = useCallback(async () => {
    setPulling(true)
    await Promise.all([friends.refetch(), requests.refetch()])
    setPulling(false)
  }, [friends, requests])

  const empty = active.isPending ? (
    <View style={styles.skeleton} accessible accessibilityLabel="Chargement">
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} height={56} />
      ))}
    </View>
  ) : active.isError ? (
    <EmptyState title="Cette liste n’a pas pu s’afficher" message={humanizeError(active.error)} action={{ label: 'Réessayer', onPress: () => void active.refetch() }} />
  ) : tab === 'amis' ? (
    <View style={styles.emptyWithInvite}>
      <EmptyState
        icon={UsersRound}
        title="Pas encore d’amis ici"
        message="Ajoute des gens depuis leur profil : sur un post, touche leur nom. Ou fais venir tes potes."
        action={{ label: 'Voir le fil', variant: 'secondary', onPress: () => router.push('/fil') }}
      />
      <InviteFriendsButton variant="ghost" />
    </View>
  ) : tab === 'recues' ? (
    <EmptyState icon={Inbox} title="Aucune demande en attente" message="Les demandes d’ami que tu reçois s’affichent ici." />
  ) : (
    <EmptyState icon={Send} title="Aucune demande envoyée" message="Tes demandes en attente de réponse s’affichent ici." />
  )

  return (
    <FlatList
      testID="amis-list"
      style={{ backgroundColor: colors.bg }}
      contentInsetAdjustmentBehavior="automatic"
      data={active.isPending || active.isError ? [] : rows}
      keyExtractor={(item) => (item.kind === 'friend' ? item.friend.id : item.request.id)}
      renderItem={renderItem}
      ItemSeparatorComponent={Divider}
      ListHeaderComponent={
        <View style={styles.header}>
          <SegmentedControl
            accessibilityLabel="Afficher"
            value={tab}
            onChange={setTab}
            options={[
              { value: 'amis', label: friends.data ? `Amis (${friends.data.length})` : 'Amis' },
              { value: 'recues', label: received > 0 ? `Reçues (${received})` : 'Reçues' },
              { value: 'envoyees', label: sent > 0 ? `Envoyées (${sent})` : 'Envoyées' },
            ]}
          />
        </View>
      }
      ListEmptyComponent={empty}
      refreshControl={<RefreshControl refreshing={pulling} onRefresh={onRefresh} />}
    />
  )
}

const styles = StyleSheet.create({
  header: { padding: space[4] },
  emptyWithInvite: { alignItems: 'center', paddingBottom: space[6] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[2], paddingLeft: space[4], paddingRight: space[2], paddingVertical: space[3] },
  flex: { flex: 1 },
  requestRow: { paddingHorizontal: space[4], paddingVertical: space[3], gap: space[3] },
  person: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  texts: { flex: 1, gap: 2 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2], paddingLeft: 48 + space[3] },
  skeleton: { padding: space[4], gap: space[3] },
})
