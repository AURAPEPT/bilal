/**
 * Sorties : compteur de participants et bouton « Je viens » / « J’y vais ✓ » (migration 9),
 * comme l'OutingBar du site (src/components/post/outing-bar.tsx). Optimiste avec un retour
 * haptique léger (useToggleParticipation). L'auteur voit le compteur, sans bouton
 * (« Tu organises »).
 * Propriétaire : COMMU (v1.1).
 */
import PartyPopper from 'lucide-react-native/icons/party-popper'
import UsersRound from 'lucide-react-native/icons/users-round'
import { Pressable, StyleSheet, View } from 'react-native'
import { canJoinOuting, participantCountLabel, participationButtonLabel, type PostView } from '@/shared/posts/types'
import { MIN_TOUCH, radii, space, useTheme } from '@/theme'
import { Text } from '@/ui'
import { useToggleParticipation } from './useParticipation'

export type OutingBarProps = {
  post: Pick<PostView, 'id' | 'category' | 'is_mine' | 'is_participating' | 'participant_count'>
}

export function OutingBar({ post }: OutingBarProps) {
  const { colors } = useTheme()
  const toggle = useToggleParticipation()
  const canJoin = canJoinOuting(post)
  const going = post.is_participating

  return (
    <View style={[styles.bar, { backgroundColor: colors.surface2 }]} testID={`outing-${post.id}`}>
      <View style={styles.count}>
        <UsersRound color={colors.muted} size={20} strokeWidth={2} aria-hidden />
        <Text variant="bodyStrong" style={styles.shrink} testID={`outing-count-${post.id}`}>
          {participantCountLabel(post.participant_count)}
        </Text>
      </View>
      {canJoin ? (
        <Pressable
          onPress={() => toggle(post)}
          accessibilityRole="button"
          accessibilityLabel={participationButtonLabel(going, post.participant_count)}
          accessibilityState={{ selected: going }}
          accessibilityHint={going ? 'Touche pour ne plus venir.' : undefined}
          style={({ pressed }) => [
            styles.button,
            going
              ? { backgroundColor: pressed ? colors.surface3 : colors.accentSoft }
              : { backgroundColor: pressed ? colors.accentHover : colors.accent },
          ]}
          testID={`outing-toggle-${post.id}`}
        >
          <Text variant="bodyStrong" style={{ color: going ? colors.accentText : colors.accentInk }} maxFontSizeMultiplier={1.6}>
            {going ? 'J’y vais ✓' : 'Je viens'}
          </Text>
        </Pressable>
      ) : post.is_mine ? (
        <View style={styles.count}>
          <PartyPopper color={colors.muted} size={16} strokeWidth={2} aria-hidden />
          <Text variant="meta">Tu organises</Text>
        </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space[2],
    marginHorizontal: space[4],
    marginTop: space[3],
    paddingHorizontal: space[3],
    paddingVertical: space[2],
    borderRadius: radii.field,
  },
  count: { flexDirection: 'row', alignItems: 'center', gap: space[2], flexShrink: 1 },
  shrink: { flexShrink: 1 },
  button: { minHeight: MIN_TOUCH, minWidth: MIN_TOUCH, paddingHorizontal: space[4], borderRadius: radii.pill, alignItems: 'center', justifyContent: 'center' },
})
