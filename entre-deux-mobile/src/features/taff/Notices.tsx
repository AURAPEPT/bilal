/**
 * Encarts des offres, textes du site (src/lib/offers/rules.ts, partagés) :
 * sécurité anti-arnaque (liste, détail) et règles de publication (formulaire).
 */
import Scale from 'lucide-react-native/icons/scale'
import ShieldAlert from 'lucide-react-native/icons/shield-alert'
import { Pressable, StyleSheet, View } from 'react-native'
import { openExternal, siteUrl } from '@/lib/links'
import { OFFER_RULES_LINK, OFFER_RULES_NOTICE, OFFER_SAFETY_NOTICE } from '@/shared/offers/rules'
import { MIN_TOUCH, radii, space, useTheme } from '@/theme'
import { Text } from '@/ui'

export function SafetyNotice({ onReport }: { onReport?: () => void }) {
  const { colors } = useTheme()
  return (
    <View
      accessibilityRole="summary"
      accessibilityLabel="Conseils de sécurité"
      style={[styles.box, { backgroundColor: colors.warningSoft, borderColor: colors.line }]}
    >
      <ShieldAlert color={colors.warning} size={20} aria-hidden />
      <View style={styles.texts}>
        <Text variant="bodyStrong">{OFFER_SAFETY_NOTICE.title}</Text>
        <Text variant="meta" tone="ink">
          {OFFER_SAFETY_NOTICE.text}
        </Text>
        {onReport ? (
          <Pressable onPress={onReport} accessibilityRole="button" accessibilityLabel="Signaler l’offre" style={styles.link} hitSlop={4}>
            <Text variant="bodyStrong" tone="accent">
              Signaler l’offre
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  )
}

export function RulesNotice() {
  const { colors } = useTheme()
  const cgu = siteUrl('cgu')
  return (
    <View accessibilityLabel="Règles des offres" style={[styles.box, { backgroundColor: colors.surface2, borderColor: colors.line }]}>
      <Scale color={colors.accentText} size={20} aria-hidden />
      <View style={styles.texts}>
        <Text variant="meta" tone="ink">
          {OFFER_RULES_NOTICE}
        </Text>
        {cgu ? (
          <Pressable
            onPress={() => void openExternal(`${cgu}#offres`)}
            accessibilityRole="link"
            accessibilityHint="Ouvre les CGU dans le navigateur"
            style={styles.link}
            hitSlop={4}
          >
            <Text variant="bodyStrong" tone="accent">
              {OFFER_RULES_LINK.label}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', gap: space[3], borderRadius: radii.card, borderWidth: 1, paddingHorizontal: space[4], paddingVertical: space[3] },
  texts: { flex: 1, gap: space[1] },
  link: { minHeight: MIN_TOUCH, justifyContent: 'center', alignSelf: 'flex-start' },
})
