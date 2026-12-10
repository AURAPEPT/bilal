import type { LucideIcon } from 'lucide-react-native'
import { ActivityIndicator, Pressable, StyleSheet, View, type GestureResponderEvent, type StyleProp, type ViewStyle } from 'react-native'
import { MIN_TOUCH, radii, space, typography, useTheme, type ColorTokens } from '@/theme'
import { Text } from './Text'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'
export type ButtonSize = 'sm' | 'md' | 'lg'

export type ButtonProps = {
  /** Texte du bouton (aussi lu par VoiceOver). */
  label: string
  onPress?: (event: GestureResponderEvent) => void
  /** `primary` (corail, action principale), `secondary`, `ghost`, `danger`. */
  variant?: ButtonVariant
  size?: ButtonSize
  /** Affiche un indicateur et bloque le bouton. */
  loading?: boolean
  /** Texte pendant le chargement (défaut : `label`). */
  loadingLabel?: string
  disabled?: boolean
  icon?: LucideIcon
  iconRight?: LucideIcon
  /** Pleine largeur. */
  block?: boolean
  accessibilityHint?: string
  testID?: string
  style?: StyleProp<ViewStyle>
}

const HEIGHT: Record<ButtonSize, number> = { sm: MIN_TOUCH, md: 48, lg: 56 }
const PADDING: Record<ButtonSize, number> = { sm: space[4], md: space[5], lg: space[6] }

function palette(colors: ColorTokens, variant: ButtonVariant, pressed: boolean) {
  switch (variant) {
    case 'primary':
      return { bg: pressed ? colors.accentHover : colors.accent, fg: colors.accentInk, border: 'transparent' }
    case 'secondary':
      return { bg: pressed ? colors.surface3 : colors.surface2, fg: colors.ink, border: colors.line }
    case 'ghost':
      return { bg: pressed ? colors.surface2 : 'transparent', fg: colors.ink, border: 'transparent' }
    case 'danger':
      return { bg: pressed ? colors.dangerHover : colors.danger, fg: colors.dangerInk, border: 'transparent' }
  }
}

/** Bouton pilule de la marque. Cible tactile ≥ 44 points dans toutes les tailles. */
export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  loading = false,
  loadingLabel,
  disabled = false,
  icon: Icon,
  iconRight: IconRight,
  block = false,
  accessibilityHint,
  testID,
  style,
}: ButtonProps) {
  const { colors, shadows } = useTheme()
  const inactive = disabled || loading
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={loading ? (loadingLabel ?? label) : label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => {
        const tone = palette(colors, variant, pressed)
        return [
          styles.base,
          {
            minHeight: HEIGHT[size],
            paddingHorizontal: PADDING[size],
            backgroundColor: tone.bg,
            borderColor: tone.border,
            opacity: disabled && !loading ? 0.5 : 1,
          },
          variant === 'primary' && !inactive ? { boxShadow: shadows.glow } : null,
          block ? styles.block : styles.inline,
          style,
        ]
      }}
    >
      {({ pressed }) => {
        const tone = palette(colors, variant, pressed)
        const iconSize = size === 'sm' ? 16 : 20
        return (
          <View style={styles.content}>
            {loading ? (
              <ActivityIndicator color={tone.fg} size="small" />
            ) : Icon ? (
              <Icon color={tone.fg} size={iconSize} strokeWidth={2.25} aria-hidden />
            ) : null}
            <Text
              style={[size === 'sm' ? styles.labelSm : styles.label, { color: tone.fg }]}
              numberOfLines={2}
              maxFontSizeMultiplier={1.6}
            >
              {loading ? (loadingLabel ?? label) : label}
            </Text>
            {IconRight && !loading ? <IconRight color={tone.fg} size={iconSize} strokeWidth={2.25} aria-hidden /> : null}
          </View>
        )
      }}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  base: {
    borderRadius: radii.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: space[2],
  },
  block: { alignSelf: 'stretch' },
  inline: { alignSelf: 'flex-start' },
  content: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space[2] },
  label: { ...typography.bodyStrong, fontFamily: typography.heading.fontFamily, textAlign: 'center' },
  labelSm: { ...typography.meta, fontFamily: typography.heading.fontFamily, textAlign: 'center' },
})
