/**
 * Écran d'une sortie : « Qui vient ? » (avatar, nom, @pseudo, lien vers le profil), dans l'ordre
 * d'arrivée, comme ParticipantList du site (src/components/post/participant-list.tsx). La RLS
 * masque les membres bloqués : la liste peut être plus courte que le compteur.
 * Propriétaire : COMMU (v1.1).
 */
import { useQuery } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native'
import { PARTICIPANTS_LIST_MAX, participantCountLabel } from '@/shared/posts/types'
import { MIN_TOUCH, radii, space, useTheme } from '@/theme'
import { Avatar, Button, Card, Text } from '@/ui'
import { fetchParticipants } from './api'
import { describeError } from './errors'
import { postKeys } from './keys'

export type ParticipantListProps = { postId: string; total: number; isMine: boolean }

export function ParticipantList({ postId, total, isMine }: ParticipantListProps) {
  const router = useRouter()
  const { colors } = useTheme()
  const query = useQuery({ queryKey: postKeys.participants(postId), queryFn: () => fetchParticipants(postId), staleTime: 15_000 })
  const people = query.data ?? []
  const hidden = Math.max(0, total - people.length)

  let body
  if (query.isPending) body = <ActivityIndicator color={colors.muted} accessibilityLabel="Chargement des participants…" style={styles.pad} />
  else if (query.isError && !query.data) {
    body = (
      <View style={styles.pad}>
        <Text tone="danger" accessibilityRole="alert">
          {describeError(query.error)}
        </Text>
        <Button label="Réessayer" variant="secondary" size="sm" style={styles.start} onPress={() => void query.refetch()} />
      </View>
    )
  } else if (people.length === 0) {
    body = (
      <Text tone="muted">
        {isMine ? 'Partage ta sortie : les premiers qui disent « Je viens » s’afficheront ici.' : 'Lance-toi : dis « Je viens » !'}
      </Text>
    )
  } else {
    body = (
      <View>
        {people.map((person) => (
          <Pressable
            key={person.id}
            accessibilityRole="link"
            accessibilityLabel={`${person.display_name}, @${person.username}`}
            accessibilityHint="Ouvre son profil"
            onPress={() => router.push({ pathname: '/u/[username]', params: { username: person.username } })}
            style={({ pressed }) => [styles.row, pressed ? { backgroundColor: colors.surface2 } : null]}
            testID={`participant-${person.username}`}
          >
            <Avatar uri={person.avatar_url} name={person.display_name} seed={person.username} size={40} />
            <View style={styles.rowText}>
              <Text variant="bodyStrong" numberOfLines={1}>
                {person.display_name}
              </Text>
              <Text variant="meta" numberOfLines={1}>
                @{person.username}
              </Text>
            </View>
          </Pressable>
        ))}
        {hidden > 0 && people.length >= PARTICIPANTS_LIST_MAX ? <Text variant="meta">Et {hidden} de plus.</Text> : null}
      </View>
    )
  }

  return (
    <Card testID="participant-list">
      <Text variant="heading" accessibilityRole="header">
        Qui vient ?
      </Text>
      <Text variant="meta" style={styles.subtitle}>
        {participantCountLabel(total)}
      </Text>
      {body}
    </Card>
  )
}

const styles = StyleSheet.create({
  subtitle: { marginBottom: space[2] },
  pad: { paddingVertical: space[3], gap: space[2] },
  start: { alignSelf: 'flex-start' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3], minHeight: MIN_TOUCH + 8, paddingVertical: space[1], borderRadius: radii.field },
  rowText: { flex: 1, minWidth: 0 },
})
