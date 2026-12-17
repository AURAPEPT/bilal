/** Liens vers les CGU et la politique de confidentialité du site (navigateur intégré). */
import ExternalLink from 'lucide-react-native/icons/external-link'
import { Pressable, StyleSheet, View } from 'react-native'
import { openSitePage, type SitePage } from '@/lib/links'
import { MIN_TOUCH, space, useTheme } from '@/theme'
import { Text } from '@/ui'

const LINKS: { page: SitePage; label: string }[] = [
  { page: 'cgu', label: 'Conditions d’utilisation' },
  { page: 'confidentialite', label: 'Politique de confidentialité' },
]

export function LegalLinks() {
  const { colors } = useTheme()
  return (
    <View style={styles.row}>
      {LINKS.map(({ page, label }) => (
        <Pressable
          key={page}
          onPress={() => void openSitePage(page)}
          accessibilityRole="link"
          accessibilityLabel={label}
          accessibilityHint="S’ouvre dans le navigateur intégré."
          style={({ pressed }) => [styles.link, pressed ? styles.pressed : null]}
        >
          <Text variant="meta" tone="accent" style={styles.underline}>
            {label}
          </Text>
          <ExternalLink color={colors.accentText} size={14} aria-hidden />
        </Pressable>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space[4] },
  link: { minHeight: MIN_TOUCH, flexDirection: 'row', alignItems: 'center', gap: space[1] },
  underline: { textDecorationLine: 'underline' },
  pressed: { opacity: 0.6 },
})
