/**
 * « Je suis intéressé·e » (bouton bascule) et nombre d'intéressé·es. Sur sa propre offre :
 * seulement le nombre.
 */
import Check from 'lucide-react-native/icons/check'
import Hand from 'lucide-react-native/icons/hand'
import { Pressable, StyleSheet, View } from 'react-native'
import type { OfferView } from '@/shared/offers/types'
import { MIN_TOUCH, radii, space, typography, useTheme } from '@/theme'
import { Text } from '@/ui'
import { interestLabel } from './format'
import { useToggleInterest } from './hooks'

export function InterestButton({ offer }: { offer: OfferView }) {
  const { colors } = useTheme()
  const toggle = useToggleInterest()
  const count = interestLabel(offer.interest_count)

  if (offer.is_mine) {
    return (
      <Text variant="meta" tone="muted" style={styles.count}>
        {count}
      </Text>
    )
  }

  const on = offer.interested_by_me
  const Icon = on ? Check : Hand
  const fg = on ? colors.accentInk : colors.accentText
  return (
    <View style={styles.row}>
      <Pressable
        onPress={() => toggle(offer)}
        accessibilityRole="togglebutton"
        accessibilityLabel="Je suis intéressé·e"
        accessibilityHint="La personne qui a publié l’offre verra ton intérêt."
        accessibilityState={{ checked: on }}
        testID={`offer-interest-${offer.id}`}
        style={({ pressed }) => [
          styles.button,
          { backgroundColor: on ? colors.accent : pressed ? colors.surface3 : colors.accentSoft, borderColor: on ? colors.accent : colors.line },
        ]}
      >
        <Icon color={fg} size={18} strokeWidth={2.25} aria-hidden />
        <Text style={[styles.label, { color: fg }]} maxFontSizeMultiplier={1.6}>
          {on ? 'Intéressé·e' : 'Je suis intéressé·e'}
        </Text>
      </Pressable>
      <Text variant="meta" tone="muted" style={styles.count}>
        {count}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space[2], flexShrink: 1 },
  button: {
    minHeight: MIN_TOUCH,
    paddingHorizontal: space[4],
    borderRadius: radii.pill,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
  },
  label: { ...typography.meta, fontFamily: typography.heading.fontFamily },
  count: { fontVariant: ['tabular-nums'] },
})
