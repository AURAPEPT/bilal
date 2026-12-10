/**
 * Choix unique parmi 2 à 5 options courtes (segments de l'onglet Taff, thème…).
 *
 * - iOS : contrôle NATIF `UISegmentedControl` (@react-native-segmented-control/segmented-control,
 *   module du SDK Expo) : apparence du système (Liquid Glass sur iOS 26+), VoiceOver natif
 *   (« Offres, bouton, 1 sur 3, sélectionné »), Dynamic Type géré par iOS. Couleurs laissées au
 *   système ; seule l'apparence claire/sombre suit le thème choisi dans l'appli.
 * - Web et Android : repli dessiné en React Native, rôle `radiogroup` / `radio`.
 *
 *   <SegmentedControl
 *     accessibilityLabel="Rubrique"
 *     options={[{ value: 'offres', label: 'Offres' }, { value: 'suivi', label: 'Mon suivi' }]}
 *     value={segment}
 *     onChange={setSegment}
 *   />
 */
import NativeSegmentedControlImpl, { type SegmentedControlProps as NativeSegmentedControlProps } from '@react-native-segmented-control/segmented-control'
import type { ComponentType } from 'react'
import { Platform, Pressable, StyleSheet, View } from 'react-native'
import { MIN_TOUCH, radii, space, useTheme } from '@/theme'
import { Text } from './Text'

// Les types fournis par le paquet décrivent une classe de l'ancienne API de React Native : on
// les ramène à un composant fonctionnel équivalent (mêmes props).
const NativeSegmentedControl = NativeSegmentedControlImpl as unknown as ComponentType<NativeSegmentedControlProps>

export type SegmentedOption<T extends string> = { value: T; label: string; accessibilityLabel?: string }

export type SegmentedControlProps<T extends string> = {
  options: readonly SegmentedOption<T>[]
  value: T
  onChange: (value: T) => void
  /** Nom du groupe, lu par VoiceOver (ex. « Thème »). */
  accessibilityLabel: string
  /** Force le repli dessiné (tests, ou besoin d'un style de marque). Défaut : natif sur iOS. */
  native?: boolean
  testID?: string
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  accessibilityLabel,
  native = Platform.OS === 'ios',
  testID,
}: SegmentedControlProps<T>) {
  const { colors, isDark } = useTheme()

  if (native) {
    const selectedIndex = Math.max(
      0,
      options.findIndex((option) => option.value === value),
    )
    return (
      <NativeSegmentedControl
        values={options.map((option) => option.label)}
        selectedIndex={selectedIndex}
        onChange={(event) => {
          const next = options[event.nativeEvent.selectedSegmentIndex]
          if (next && next.value !== value) onChange(next.value)
        }}
        appearance={isDark ? 'dark' : 'light'}
        accessibilityLabel={accessibilityLabel}
        testID={testID}
        style={styles.native}
      />
    )
  }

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
  // Cible tactile de 44 points, comme le reste du kit (le contrôle système en fait 32 par défaut).
  native: { height: MIN_TOUCH, alignSelf: 'stretch' },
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
