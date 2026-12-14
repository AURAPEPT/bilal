/**
 * Bloc « Ton entretien » du formulaire de candidature (statut « Entretien ») : date, heure, lieu
 * ou « En visio », rappel la veille à 18 h, et « Prépare ton entretien » (fiche, liste de
 * contrôle et questions d'entraînement des Outils). Tout reste sur le téléphone.
 */
import CalendarPlus from 'lucide-react-native/icons/calendar-plus'
import Sparkles from 'lucide-react-native/icons/sparkles'
import { Platform, StyleSheet, View } from 'react-native'
import { space } from '@/theme'
import { Button, Card, Chip, Switch, Text, TextField } from '@/ui'
import { addDays, type LocalDate } from './dates'
import { INTERVIEW_REMINDER_HOUR } from './reminders'
import { DayStepper, TimeStepper } from './Steppers'
import { SUIVI_LIMITS, type InterviewInput } from './store'

/** Lieux proposés en un geste. */
export const PLACE_SHORTCUTS = ['En visio', 'Par téléphone'] as const

/** Entretien proposé quand on commence à le noter : demain, heure à préciser, rappel activé. */
export function newInterview(today: LocalDate): InterviewInput {
  return { on: addDays(today, 1), time: null, place: '', remind: true }
}

type Props = {
  value: InterviewInput | null
  today: LocalDate
  onChange: (value: InterviewInput | null) => void
  onPrepare: () => void
  error?: string
}

export function InterviewFields({ value, today, onChange, onPrepare, error }: Props) {
  const set = <K extends keyof InterviewInput>(key: K, next: InterviewInput[K]) => {
    if (value) onChange({ ...value, [key]: next })
  }

  return (
    <Card variant="flat" testID="interview-fields">
      <Text variant="heading">Ton entretien</Text>
      {value === null ? (
        <>
          <Text variant="meta">Tu as la date ? Note-la pour la garder sous les yeux et recevoir un rappel la veille.</Text>
          <Button label="Noter la date de l’entretien" icon={CalendarPlus} variant="secondary" onPress={() => onChange(newInterview(today))} testID="interview-add" />
        </>
      ) : (
        <>
          <DayStepper label="Le" value={value.on} today={today} onChange={(on) => set('on', on)} testID="interview-day" />
          <TimeStepper label="À" value={value.time} onChange={(time) => set('time', time)} testID="interview-time" />
          <TextField
            label="Où ?"
            value={value.place}
            onChangeText={(place) => set('place', place)}
            maxLength={SUIVI_LIMITS.place}
            error={error}
            optional
            hint="Adresse, ou en visio. Rien ne quitte ton téléphone."
            testID="interview-place"
          />
          <View style={styles.chips}>
            {PLACE_SHORTCUTS.map((place) => (
              <Chip key={place} label={place} selected={value.place === place} onPress={() => set('place', place)} testID={`interview-place-${place === 'En visio' ? 'visio' : 'telephone'}`} />
            ))}
          </View>
          <View style={styles.remindRow}>
            <View style={styles.flex}>
              <Text variant="bodyStrong">Me le rappeler la veille</Text>
              <Text variant="meta">
                {Platform.OS === 'web'
                  ? 'Les rappels fonctionnent sur l’appli iPhone.'
                  : `Une notification la veille vers ${INTERVIEW_REMINDER_HOUR} h. Elle reste sur ton téléphone.`}
              </Text>
            </View>
            <Switch accessibilityLabel="Me rappeler l’entretien la veille" value={value.remind} onValueChange={(remind) => set('remind', remind)} testID="interview-remind" />
          </View>
          <Button label="Retirer la date" variant="ghost" size="sm" onPress={() => onChange(null)} testID="interview-remove" />
        </>
      )}
      <Button label="Prépare ton entretien" icon={Sparkles} onPress={onPrepare} block testID="interview-prepare" accessibilityHint="Ouvre la fiche entretien, la liste de contrôle et les questions pour t’entraîner." />
    </Card>
  )
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  remindRow: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  flex: { flex: 1 },
})
