/**
 * « Prépare ton entretien » (feuille ouverte depuis une candidature au statut « Entretien ») :
 * rappel de l'entretien noté, fiche « Préparer un entretien » ouverte, liste de contrôle et
 * « Entraîne-toi ». Le contenu est celui du segment Outils.
 */
import CalendarClock from 'lucide-react-native/icons/calendar-clock'
import { StyleSheet, View } from 'react-native'
import { formatDayLong, formatTime } from '@/features/suivi/dates'
import { useSuivi } from '@/features/suivi/useSuivi'
import { space, useTheme } from '@/theme'
import { Card, Screen, Text } from '@/ui'
import { TOOL_SHEETS } from './content'
import { InterviewChecklist, SheetCard } from './OutilsSegment'
import { Practice } from './Practice'

/** « lundi 15 décembre à 14 h 30 · En visio ». */
export function interviewSummary(interview: { on: string; time: string | null; place: string }): string {
  const time = interview.time ? ` à ${formatTime(interview.time)}` : ''
  return [`${formatDayLong(interview.on)}${time}`, interview.place || null].filter(Boolean).join(' · ')
}

export function PrepareInterview({ applicationId }: { applicationId?: string }) {
  const { colors } = useTheme()
  const suivi = useSuivi()
  const app = applicationId ? suivi.data.applications.find((item) => item.id === applicationId) : undefined
  const sheet = TOOL_SHEETS.find((item) => item.id === 'entretien')

  return (
    <Screen title="Prépare ton entretien" largeTitle={false} testID="prepare-interview">
      {app ? (
        <Card variant="flat" testID="prepare-interview-target">
          <Text variant="heading">
            {app.company} · {app.title}
          </Text>
          {app.interview ? (
            <View style={styles.line}>
              <CalendarClock color={colors.muted} size={16} aria-hidden />
              <Text variant="body" style={styles.flex}>
                {interviewSummary(app.interview)}
              </Text>
            </View>
          ) : (
            <Text variant="meta">Note la date dans la candidature pour recevoir un rappel la veille.</Text>
          )}
        </Card>
      ) : null}
      <Text variant="body" tone="muted">
        Ce qui se prépare se passe mieux. Prends ce qui t’aide, à ton rythme.
      </Text>
      {sheet ? <SheetCard sheet={sheet} initiallyOpen /> : null}
      <InterviewChecklist />
      <Practice />
    </Screen>
  )
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  flex: { flex: 1 },
})
