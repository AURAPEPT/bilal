import type { LucideIcon } from 'lucide-react-native'
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import { CATEGORY_LABELS, CONTRACT_LABELS, type ContractType, type PostCategory } from '@/shared/labels'
import {
  CATEGORY_COLOR,
  CONTRACT_COLOR,
  MIN_TOUCH,
  brand,
  radii,
  space,
  stickerTones,
  typography,
  useTheme,
  type ColorTokens,
  type StickerColor,
} from '@/theme'
import { Text } from './Text'

export type BadgeTone = 'neutral' | 'accent' | 'success' | 'danger' | 'warning' | StickerColor

function toneColors(colors: ColorTokens, tone: BadgeTone, variant: 'soft' | 'solid'): { bg: string; fg: string } {
  switch (tone) {
    case 'neutral':
      return variant === 'solid' ? { bg: colors.ink, fg: colors.bg } : { bg: colors.surface2, fg: colors.ink }
    case 'accent':
      return variant === 'solid' ? { bg: colors.accent, fg: colors.accentInk } : { bg: colors.accentSoft, fg: colors.accentText }
    case 'success':
      return { bg: colors.successSoft, fg: colors.success }
    case 'danger':
      return variant === 'solid' ? { bg: colors.danger, fg: colors.dangerInk } : { bg: colors.dangerSoft, fg: colors.danger }
    case 'warning':
      return { bg: colors.warningSoft, fg: colors.warning }
    default: {
      const tones = stickerTones(colors, tone)
      return variant === 'solid' ? { bg: tones.vivid, fg: brand.stickerInk } : { bg: tones.soft, fg: tones.ink }
    }
  }
}

export type BadgeProps = {
  label: string
  tone?: BadgeTone
  /** `soft` (fond doux, défaut) ou `solid` (couleur vive). */
  variant?: 'soft' | 'solid'
  icon?: LucideIcon
  style?: StyleProp<ViewStyle>
}

/** Étiquette non interactive (catégorie, contrat, statut). */
export function Badge({ label, tone = 'neutral', variant = 'soft', icon: Icon, style }: BadgeProps) {
  const { colors } = useTheme()
  const { bg, fg } = toneColors(colors, tone, variant)
  return (
    <View style={[styles.badge, { backgroundColor: bg }, style]} accessible accessibilityLabel={label}>
      {Icon ? <Icon color={fg} size={14} strokeWidth={2.5} aria-hidden /> : null}
      <Text style={[styles.badgeText, { color: fg }]} maxFontSizeMultiplier={1.6}>
        {label}
      </Text>
    </View>
  )
}

/** Catégorie de post avec son libellé officiel (Astuce, Discut', Sortie, Moral). */
export function CategoryBadge({ category, variant = 'soft' }: { category: PostCategory; variant?: 'soft' | 'solid' }) {
  return <Badge label={CATEGORY_LABELS[category]} tone={CATEGORY_COLOR[category]} variant={variant} />
}

/** Type de contrat avec son libellé officiel (Intérim, CDD, CDI, Alternance, Saisonnier). */
export function ContractBadge({ contract, variant = 'soft' }: { contract: ContractType; variant?: 'soft' | 'solid' }) {
  return <Badge label={CONTRACT_LABELS[contract]} tone={CONTRACT_COLOR[contract]} variant={variant} />
}

export type ChipProps = {
  label: string
  selected?: boolean
  onPress?: () => void
  tone?: BadgeTone
  icon?: LucideIcon
  accessibilityHint?: string
  /**
   * `button` (défaut, filtres : état « sélectionné ») ou `radio` (choix unique dans un groupe
   * `accessibilityRole="radiogroup"` : état « coché »).
   */
  role?: 'button' | 'radio'
  testID?: string
}

/** Pastille touchable (filtres, choix). Cible de 44 points en hauteur. */
export function Chip({ label, selected = false, onPress, tone = 'neutral', icon: Icon, accessibilityHint, role = 'button', testID }: ChipProps) {
  const { colors } = useTheme()
  const active = selected ? toneColors(colors, tone === 'neutral' ? 'neutral' : tone, 'solid') : { bg: colors.surface, fg: colors.ink }
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={role === 'radio' ? { checked: selected } : { selected }}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [
        styles.chip,
        { backgroundColor: pressed && !selected ? colors.surface2 : active.bg, borderColor: selected ? active.bg : colors.line },
      ]}
    >
      {Icon ? <Icon color={active.fg} size={16} strokeWidth={2.25} aria-hidden /> : null}
      <Text variant="bodyStrong" style={[styles.chipText, { color: active.fg }]} maxFontSizeMultiplier={1.6}>
        {label}
      </Text>
    </Pressable>
  )
}

export type StickerProps = {
  label: string
  color?: StickerColor
  /** Inclinaison en degrés (défaut -3). */
  tilt?: number
  style?: StyleProp<ViewStyle>
}

/** Sticker de la marque : couleur vive, ombre dure, légère inclinaison, encre indigo (≥ 8:1). */
export function Sticker({ label, color = 'sun', tilt = -3, style }: StickerProps) {
  const { shadows } = useTheme()
  return (
    <View
      accessible
      accessibilityLabel={label}
      style={[styles.sticker, { backgroundColor: brand[color], boxShadow: shadows.stickerSm, transform: [{ rotate: `${tilt}deg` }] }, style]}
    >
      <Text style={[styles.badgeText, { color: brand.stickerInk }]} maxFontSizeMultiplier={1.4}>
        {label}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: space[1],
    paddingHorizontal: space[2] + 2,
    paddingVertical: 3,
    borderRadius: radii.pill,
  },
  badgeText: { ...typography.micro },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    minHeight: MIN_TOUCH,
    paddingHorizontal: space[4],
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  chipText: { ...typography.meta, fontFamily: typography.heading.fontFamily },
  sticker: {
    alignSelf: 'flex-start',
    paddingHorizontal: space[3],
    paddingVertical: space[1],
    borderRadius: radii.sticker,
  },
})
