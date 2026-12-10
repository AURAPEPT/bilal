import type { ReactNode } from 'react'
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import { radii, space, useTheme } from '@/theme'

export type CardProps = {
  children: ReactNode
  /** Rend la carte touchable (rôle bouton) ; donner alors `accessibilityLabel`. */
  onPress?: () => void
  accessibilityLabel?: string
  accessibilityHint?: string
  /** `default` (surface + ombre), `flat` (surface-2, sans ombre). */
  variant?: 'default' | 'flat'
  padded?: boolean
  style?: StyleProp<ViewStyle>
  testID?: string
}

/** Carte de contenu (posts, offres, groupes) : surface opaque, jamais de verre. */
export function Card({ children, onPress, accessibilityLabel, accessibilityHint, variant = 'default', padded = true, style, testID }: CardProps) {
  const { colors, shadows } = useTheme()
  const base = [
    styles.card,
    variant === 'default'
      ? { backgroundColor: colors.surface, borderColor: colors.line, boxShadow: shadows.card }
      : { backgroundColor: colors.surface2, borderColor: 'transparent' },
    padded ? styles.padded : null,
    style,
  ]
  if (!onPress) {
    return (
      <View style={base} testID={testID}>
        {children}
      </View>
    )
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [base, pressed && { backgroundColor: colors.surface2 }]}
    >
      {children}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  card: { borderRadius: radii.card, borderWidth: 1, overflow: 'hidden' },
  padded: { padding: space[4], gap: space[3] },
})
