/**
 * Filtre du fil par catégorie (Tout, Astuce, Discut', Sortie, Moral) : puces à choix unique,
 * plus la puce « Astuce du jour » quand une astuce des dernières 24 h a été aimée.
 * Propriétaire : MOBILE-FIL.
 */
import Sparkles from 'lucide-react-native/icons/sparkles'
import { Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { CATEGORY_LABELS } from '@/shared/labels'
import type { PostCategory } from '@/shared/posts/types'
import { CATEGORY_COLOR, MIN_TOUCH, brand, radii, space, typography, useTheme } from '@/theme'
import { Chip, Text } from '@/ui'
import { CATEGORY_ICONS, POST_CATEGORIES } from '../posts/categories'

export type CategoryFilterProps = {
  value: PostCategory | undefined
  onChange: (category: PostCategory | undefined) => void
  /** Post mis en avant (« Astuce du jour »), ou null. */
  tipOfTheDayId?: string | null
  onOpenTip?: (postId: string) => void
}

function TipChip({ onPress }: { onPress: () => void }) {
  const { shadows } = useTheme()
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel="Astuce du jour"
      accessibilityHint="Ouvre l’astuce la plus aimée des dernières 24 heures, parmi les posts chargés."
      onPress={onPress}
      testID="tip-of-the-day"
      style={({ pressed }) => [styles.tip, { backgroundColor: brand.sun, boxShadow: shadows.stickerSm }, pressed ? styles.pressed : null]}
    >
      <Sparkles color={brand.stickerInk} size={16} strokeWidth={2.5} aria-hidden />
      <Text style={[styles.tipText, { color: brand.stickerInk }]} maxFontSizeMultiplier={1.6}>
        Astuce du jour
      </Text>
    </Pressable>
  )
}

export function CategoryFilter({ value, onChange, tipOfTheDayId, onOpenTip }: CategoryFilterProps) {
  const { colors } = useTheme()
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
      style={styles.scroller}
      keyboardShouldPersistTaps="handled"
    >
      {tipOfTheDayId && onOpenTip ? (
        <>
          <TipChip onPress={() => onOpenTip(tipOfTheDayId)} />
          <View style={[styles.divider, { backgroundColor: colors.line }]} />
        </>
      ) : null}
      <View style={styles.group} accessibilityRole="radiogroup" accessibilityLabel="Filtrer par catégorie">
        <Chip label="Tout" role="radio" selected={value === undefined} onPress={() => onChange(undefined)} testID="filter-all" />
        {POST_CATEGORIES.map((category) => (
          <Chip
            key={category}
            label={CATEGORY_LABELS[category]}
            role="radio"
            tone={CATEGORY_COLOR[category]}
            icon={CATEGORY_ICONS[category]}
            selected={value === category}
            onPress={() => onChange(value === category ? undefined : category)}
            testID={`filter-${category}`}
          />
        ))}
      </View>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  // Déborde des marges de la liste pour défiler bord à bord.
  scroller: { marginHorizontal: -space[4] },
  row: { paddingHorizontal: space[4], gap: space[2], alignItems: 'center' },
  group: { flexDirection: 'row', gap: space[2] },
  divider: { width: StyleSheet.hairlineWidth * 2, height: 28, marginHorizontal: space[1] },
  tip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    minHeight: MIN_TOUCH,
    paddingHorizontal: space[4],
    borderRadius: radii.pill,
  },
  tipText: { ...typography.meta, fontFamily: typography.heading.fontFamily },
  pressed: { opacity: 0.8 },
})
