import Check from 'lucide-react-native/icons/check'
import CircleAlert from 'lucide-react-native/icons/circle-alert'
import type { ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { MIN_TOUCH, space, useTheme } from '@/theme'
import { Text } from './Text'

export type CheckboxProps = {
  checked: boolean
  onChange: (checked: boolean) => void
  /** Libellé (texte, ou éléments `Text` avec liens). */
  label: ReactNode
  /** Texte lu par VoiceOver quand `label` n'est pas une simple chaîne. */
  accessibilityLabel?: string
  description?: string
  error?: string | null
  disabled?: boolean
  testID?: string
}

/**
 * Case à cocher accessible (rôle `checkbox`, état coché lu par VoiceOver). Jamais pré-cochée
 * pour un consentement (CONFORMITE.md D1 du site) : c'est à l'écran de partir de `false`.
 */
export function Checkbox({ checked, onChange, label, accessibilityLabel, description, error, disabled = false, testID }: CheckboxProps) {
  const { colors } = useTheme()
  const spoken = accessibilityLabel ?? (typeof label === 'string' ? label : undefined)
  return (
    <View style={styles.wrapper}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityLabel={spoken}
        accessibilityHint={[error, description].filter(Boolean).join('. ') || undefined}
        accessibilityState={{ checked, disabled }}
        disabled={disabled}
        onPress={() => onChange(!checked)}
        testID={testID}
        style={styles.row}
      >
        <View
          style={[
            styles.box,
            {
              borderColor: error ? colors.danger : checked ? colors.accent : colors.lineStrong,
              backgroundColor: checked ? colors.accent : colors.surface,
            },
          ]}
        >
          {checked ? <Check color={colors.accentInk} size={18} strokeWidth={3} aria-hidden /> : null}
        </View>
        <View style={styles.texts}>
          {typeof label === 'string' ? <Text variant="bodyStrong">{label}</Text> : label}
          {description ? <Text variant="meta">{description}</Text> : null}
        </View>
      </Pressable>
      {error ? (
        <View style={styles.error} accessibilityLiveRegion="polite">
          <CircleAlert color={colors.danger} size={16} aria-hidden />
          <Text variant="meta" tone="danger" style={styles.texts}>
            {error}
          </Text>
        </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  wrapper: { gap: space[1] },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space[3], minHeight: MIN_TOUCH, paddingVertical: space[1] },
  box: {
    width: 26,
    height: 26,
    marginTop: 1,
    borderRadius: 8,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  texts: { flex: 1, gap: space[1] },
  error: { flexDirection: 'row', alignItems: 'flex-start', gap: space[1], paddingLeft: 26 + space[3] },
})
