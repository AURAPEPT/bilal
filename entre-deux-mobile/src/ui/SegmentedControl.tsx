import { Pressable, StyleSheet, View } from 'react-native'
import { MIN_TOUCH, radii, space, useTheme } from '@/theme'
import { Text } from './Text'

export type SegmentedOption<T extends string> = { value: T; label: string; accessibilityLabel?: string }

export type SegmentedControlProps<T extends string> = {
  options: readonly SegmentedOption<T>[]
  value: T
  onChange: (value: T) => void
  /** Nom du groupe, lu par VoiceOver (ex. « Thème »). */
  accessibilityLabel: string
  testID?: string
}

/** Choix unique parmi 2 à 4 options (ex. thème Auto / Sombre / Clair). */
export function SegmentedControl<T extends string>({ options, value, onChange, accessibilityLabel, testID }: SegmentedControlProps<T>) {
  const { colors } = useTheme()
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={accessibilityLabel}
      testID={testID}
      style={[styles.track, { backgroundColor: colors.surface2, borderColor: colors.line }]}
    >
      {options.map((option) => {
        const selected = option.value === value
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityLabel={option.accessibilityLabel ?? option.label}
            accessibilityState={{ checked: selected, selected }}
            onPress={() => onChange(option.value)}
            style={[styles.segment, selected && { backgroundColor: colors.ink }]}
          >
            <Text variant="bodyStrong" style={{ color: selected ? colors.bg : colors.ink }} numberOfLines={1} maxFontSizeMultiplier={1.5}>
              {option.label}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  track: { flexDirection: 'row', borderRadius: radii.pill, borderWidth: 1, padding: 3, gap: 3 },
  segment: {
    flex: 1,
    minHeight: MIN_TOUCH - 4,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space[3],
  },
})
