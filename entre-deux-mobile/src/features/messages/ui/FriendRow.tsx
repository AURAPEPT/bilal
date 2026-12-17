// Propriétaire : MOBILE-SOCIAL
/**
 * Ligne d'un·e ami·e dans un sélecteur : choix simple (bouton, nouveau message) ou multiple
 * (case à cocher, groupe de discussion).
 */
import Check from 'lucide-react-native/icons/check'
import { memo } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native'
import type { ProfileSummary } from '@/shared/profiles/types'
import { MIN_TOUCH, space, useTheme } from '@/theme'
import { Avatar, Text } from '@/ui'

export type FriendRowProps = {
  friend: ProfileSummary
  onPress: (friend: ProfileSummary) => void
  /** Choix multiple : case cochée ou non. Absent : simple bouton. */
  checked?: boolean
  disabled?: boolean
  busy?: boolean
  hint?: string
}

export const FriendRow = memo(function FriendRow({ friend, onPress, checked, disabled = false, busy = false, hint }: FriendRowProps) {
  const { colors } = useTheme()
  const multiple = checked !== undefined
  const details = [`@${friend.username}`, friend.job_search, friend.city].filter(Boolean).join(' · ')
  return (
    <Pressable
      onPress={() => onPress(friend)}
      disabled={disabled || busy}
      accessibilityRole={multiple ? 'checkbox' : 'button'}
      accessibilityLabel={`${friend.display_name}, @${friend.username}`}
      accessibilityHint={hint}
      accessibilityState={multiple ? { checked, disabled } : { disabled, busy }}
      testID={`friend-${friend.username}`}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surface2 }, disabled && styles.disabled]}
    >
      <Avatar uri={friend.avatar_url} name={friend.display_name} seed={friend.username} size={44} />
      <View style={styles.texts}>
        <Text variant="bodyStrong" numberOfLines={1}>
          {friend.display_name}
        </Text>
        <Text variant="meta" numberOfLines={1}>
          {details}
        </Text>
      </View>
      {busy ? <ActivityIndicator accessibilityLabel="Ouverture de la conversation" /> : null}
      {multiple ? (
        <View
          style={[
            styles.check,
            checked ? { backgroundColor: colors.accent, borderColor: colors.accent } : { borderColor: colors.lineStrong },
          ]}
        >
          {checked ? <Check color={colors.accentInk} size={16} strokeWidth={3} aria-hidden /> : null}
        </View>
      ) : null}
    </Pressable>
  )
})

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3], paddingHorizontal: space[4], paddingVertical: space[2], minHeight: MIN_TOUCH + 12 },
  texts: { flex: 1, gap: 2 },
  check: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.5 },
})
