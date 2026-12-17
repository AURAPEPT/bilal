import type { LucideIcon } from 'lucide-react-native'
import { Pressable, StyleSheet, View, type GestureResponderEvent, type StyleProp, type ViewStyle } from 'react-native'
import { MIN_TOUCH, brand, radii, typography, useTheme } from '@/theme'
import { countLabel } from './helpers'
import { Text } from './Text'

export type IconButtonProps = {
  icon: LucideIcon
  /** Obligatoire : le bouton n'a pas de texte visible. */
  accessibilityLabel: string
  onPress?: (event: GestureResponderEvent) => void
  /** `plain` (transparent), `filled` (surface), `accent` (corail). */
  variant?: 'plain' | 'filled' | 'accent'
  /** Pastille de compteur (rien à 0, « 99+ » au-delà). */
  badge?: number
  disabled?: boolean
  selected?: boolean
  testID?: string
  style?: StyleProp<ViewStyle>
}

/** Bouton icône rond, 44 × 44 points. */
export function IconButton({
  icon: Icon,
  accessibilityLabel,
  onPress,
  variant = 'plain',
  badge = 0,
  disabled = false,
  selected,
  testID,
  style,
}: IconButtonProps) {
  const { colors } = useTheme()
  const badgeText = countLabel(badge)
  const fg = variant === 'accent' ? colors.accentInk : colors.ink
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={badgeText ? `${accessibilityLabel}, ${badgeText} non lu${badge > 1 ? 's' : ''}` : accessibilityLabel}
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      hitSlop={4}
      style={({ pressed }) => [
        styles.base,
        variant === 'filled' && { backgroundColor: pressed ? colors.surface3 : colors.surface2 },
        variant === 'accent' && { backgroundColor: pressed ? colors.accentHover : colors.accent },
        variant === 'plain' && pressed && { backgroundColor: colors.surface2 },
        disabled && { opacity: 0.5 },
        style,
      ]}
    >
      <Icon color={fg} size={22} strokeWidth={2} aria-hidden />
      {badgeText ? (
        <View style={[styles.badge, { backgroundColor: brand.coral, borderColor: colors.bg }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          <Text style={[styles.badgeText, { color: brand.stickerInk }]} maxFontSizeMultiplier={1.2}>
            {badgeText}
          </Text>
        </View>
      ) : null}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  base: {
    width: MIN_TOUCH,
    height: MIN_TOUCH,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: 2,
    right: 0,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { ...typography.micro, fontSize: 10, lineHeight: 12 },
})
