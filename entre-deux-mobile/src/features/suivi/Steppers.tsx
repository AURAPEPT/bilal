/**
 * Réglages d'une date (jour par jour) et d'une heure (par quart d'heure) pour Mon suivi.
 *
 * Pas de sélecteur de date installé : −/+ et raccourcis, et VoiceOver règle la valeur avec un
 * balayage vertical (rôle « adjustable »).
 */
import Minus from 'lucide-react-native/icons/minus'
import Plus from 'lucide-react-native/icons/plus'
import { StyleSheet, View } from 'react-native'
import { hapticSelection } from '@/features/taff/haptics'
import { radii, space, useTheme } from '@/theme'
import { Chip, IconButton, Text } from '@/ui'
import { addDays, formatDayRelative, formatTime, stepTime, type LocalDate, type LocalTime } from './dates'

type StepperProps = {
  label: string
  value: LocalDate
  today: LocalDate
  onChange: (value: LocalDate) => void
  min?: LocalDate
  max?: LocalDate
  /** Raccourci « +N j » (à partir de la date d'envoi ou d'aujourd'hui). */
  quickDays?: number
  error?: string
  testID?: string
}

/** Réglage d'une date jour par jour. */
export function DayStepper({ label, value, today, onChange, min, max, quickDays, error, testID }: StepperProps) {
  const { colors } = useTheme()
  const clamp = (next: LocalDate) => (min && next < min ? min : max && next > max ? max : next)
  const step = (days: number) => {
    const next = clamp(addDays(value, days))
    if (next !== value) {
      hapticSelection()
      onChange(next)
    }
  }
  const text = formatDayRelative(value)
  const canDecrease = !min || value > min
  const canIncrease = !max || value < max

  return (
    <View style={styles.group} testID={testID}>
      <Text variant="bodyStrong">{label}</Text>
      <View style={[styles.stepper, { borderColor: error ? colors.danger : colors.line, backgroundColor: colors.surface }]}>
        <IconButton icon={Minus} accessibilityLabel={`${label} : un jour plus tôt`} onPress={() => step(-1)} disabled={!canDecrease} testID={testID ? `${testID}-minus` : undefined} />
        <View
          style={styles.stepperValue}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={label}
          accessibilityValue={{ text }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(event) => step(event.nativeEvent.actionName === 'increment' ? 1 : -1)}
        >
          <Text variant="bodyStrong" align="center" testID={testID ? `${testID}-value` : undefined}>
            {text}
          </Text>
        </View>
        <IconButton icon={Plus} accessibilityLabel={`${label} : un jour plus tard`} onPress={() => step(1)} disabled={!canIncrease} testID={testID ? `${testID}-plus` : undefined} />
      </View>
      <View style={styles.chips}>
        {value !== clamp(today) ? <Chip label="Aujourd’hui" onPress={() => onChange(clamp(today))} /> : null}
        {quickDays ? <Chip label={`+${quickDays} j`} onPress={() => onChange(clamp(addDays(min ?? today, quickDays)))} /> : null}
      </View>
      {error ? (
        <Text variant="meta" tone="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  )
}

/** Heure proposée quand on commence à régler une heure encore inconnue. */
export const DEFAULT_INTERVIEW_TIME: LocalTime = '09:00'
const TIME_STEP_MINUTES = 15

type TimeStepperProps = {
  label: string
  /** Heure « HH:MM », ou null si elle n'est pas encore connue. */
  value: LocalTime | null
  onChange: (value: LocalTime | null) => void
  testID?: string
}

/** Réglage d'une heure par quart d'heure ; « Heure à préciser » la remet à null. */
export function TimeStepper({ label, value, onChange, testID }: TimeStepperProps) {
  const { colors } = useTheme()
  const step = (minutes: number) => {
    const next = value === null ? DEFAULT_INTERVIEW_TIME : stepTime(value, minutes)
    if (next !== value) {
      hapticSelection()
      onChange(next)
    }
  }
  const text = value === null ? 'à préciser' : formatTime(value)

  return (
    <View style={styles.group} testID={testID}>
      <Text variant="bodyStrong">{label}</Text>
      <View style={[styles.stepper, { borderColor: colors.line, backgroundColor: colors.surface }]}>
        <IconButton icon={Minus} accessibilityLabel={`${label} : un quart d’heure plus tôt`} onPress={() => step(-TIME_STEP_MINUTES)} testID={testID ? `${testID}-minus` : undefined} />
        <View
          style={styles.stepperValue}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={label}
          accessibilityValue={{ text }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(event) => step(event.nativeEvent.actionName === 'increment' ? TIME_STEP_MINUTES : -TIME_STEP_MINUTES)}
        >
          <Text variant="bodyStrong" align="center" testID={testID ? `${testID}-value` : undefined}>
            {text}
          </Text>
        </View>
        <IconButton icon={Plus} accessibilityLabel={`${label} : un quart d’heure plus tard`} onPress={() => step(TIME_STEP_MINUTES)} testID={testID ? `${testID}-plus` : undefined} />
      </View>
      {value !== null ? (
        <View style={styles.chips}>
          <Chip label="Heure à préciser" onPress={() => onChange(null)} />
        </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  group: { gap: space[2] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  stepper: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: radii.field, paddingHorizontal: space[1] },
  stepperValue: { flex: 1, minHeight: 44, justifyContent: 'center' },
})
