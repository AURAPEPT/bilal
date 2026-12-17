// Propriétaire : MOBILE-SOCIAL
/**
 * Comptes bloqués : liste (`my_blocked_members`) et déblocage (`unblock_user`), avec
 * confirmation. Pas de lien vers le profil : il reste masqué tant que le blocage dure.
 */
import { useQueryClient } from '@tanstack/react-query'
import UserX from 'lucide-react-native/icons/user-x'
import { useState } from 'react'
import { RefreshControl, StyleSheet, View } from 'react-native'
import { blockedSince, unblockMember, useBlockedMembers, type BlockedMember } from '@/features/parametres/blocked'
import { BLOCK_INVALIDATED_ROOTS } from '@/features/signalement/actions'
import { queryKeys } from '@/lib/query'
import { humanizeError } from '@/shared/errors'
import { MIN_TOUCH, space } from '@/theme'
import { Avatar, Button, Card, Divider, EmptyState, Screen, Skeleton, Text, confirm, useToast } from '@/ui'

export default function BlockedAccounts() {
  const toast = useToast()
  const client = useQueryClient()
  const query = useBlockedMembers()
  const [busy, setBusy] = useState<string | null>(null)
  const [pulling, setPulling] = useState(false)
  const members = query.data ?? []

  const unblock = async (member: BlockedMember) => {
    const ok = await confirm({
      title: `Débloquer ${member.display_name} ?`,
      message: 'Une fois débloqué, le membre pourra de nouveau voir ton profil et tes posts publics. Il ne sera pas prévenu.',
      confirmLabel: 'Débloquer',
    })
    if (!ok) return
    setBusy(member.id)
    const result = await unblockMember(member.id)
    setBusy(null)
    if (!result.ok) return toast.show({ message: `Le membre n’a pas été débloqué. ${result.error}`, tone: 'danger' })
    client.setQueryData<BlockedMember[]>(queryKeys.moderation.blocked(), (list) => list?.filter((m) => m.id !== member.id))
    for (const root of BLOCK_INVALIDATED_ROOTS) void client.invalidateQueries({ queryKey: root })
    toast.show({ message: 'Membre débloqué', tone: 'success' })
  }

  const onRefresh = async () => {
    setPulling(true)
    const result = await query.refetch()
    setPulling(false)
    if (result.isError) toast.show({ message: humanizeError(result.error), tone: 'danger' })
  }

  let content
  if (query.isPending) {
    content = (
      <View accessible accessibilityLabel="Chargement des comptes bloqués" style={styles.skeleton}>
        {[0, 1, 2].map((i) => (
          <View key={i} style={styles.row}>
            <Skeleton width={44} height={44} radius={16} />
            <View style={styles.texts}>
              <Skeleton width="50%" height={16} />
              <Skeleton width="70%" height={14} />
            </View>
          </View>
        ))}
      </View>
    )
  } else if (query.isError) {
    content = (
      <EmptyState
        icon={UserX}
        title="La liste n’a pas pu s’afficher"
        message={humanizeError(query.error)}
        action={{ label: 'Réessayer', onPress: () => void query.refetch() }}
      />
    )
  } else if (members.length === 0) {
    content = (
      <EmptyState
        icon={UserX}
        title="Tu n’as bloqué personne"
        message="Si quelqu’un te met mal à l’aise, tu peux le bloquer depuis son profil, ses posts ou une conversation."
      />
    )
  } else {
    content = (
      <>
        <Text variant="meta">Une fois débloqué, le membre pourra de nouveau voir ton profil et tes posts publics. Il ne sera pas prévenu.</Text>
        <Card padded={false}>
          {members.map((member, index) => (
            <View key={member.id}>
              {index > 0 ? <Divider inset={space[4] + 44 + space[3]} /> : null}
              <View style={styles.row} testID={`blocked-${member.username}`}>
                <Avatar path={member.avatar_path} name={member.display_name} seed={member.username} size={44} />
                <View style={styles.texts}>
                  <Text variant="bodyStrong" numberOfLines={1}>
                    {member.display_name}
                  </Text>
                  <Text variant="meta" numberOfLines={2}>
                    @{member.username} · {blockedSince(member.blocked_at)}
                  </Text>
                </View>
                <Button
                  label="Débloquer"
                  variant="secondary"
                  size="sm"
                  loading={busy === member.id}
                  disabled={busy !== null && busy !== member.id}
                  accessibilityHint={`Débloque ${member.display_name} (@${member.username}).`}
                  onPress={() => void unblock(member)}
                  testID={`unblock-${member.username}`}
                />
              </View>
            </View>
          ))}
        </Card>
      </>
    )
  }

  return (
    <Screen largeTitle={false} contentStyle={styles.content} refreshControl={<RefreshControl refreshing={pulling} onRefresh={() => void onRefresh()} />} testID="blocked-accounts">
      {content}
    </Screen>
  )
}

const styles = StyleSheet.create({
  content: { gap: space[4], paddingBottom: space[10] },
  skeleton: { gap: space[4] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3], paddingHorizontal: space[4], paddingVertical: space[2], minHeight: MIN_TOUCH + 16 },
  texts: { flex: 1, gap: 2 },
})
