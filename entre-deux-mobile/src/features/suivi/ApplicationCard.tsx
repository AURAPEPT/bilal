/**
 * Carte d'une candidature : entreprise, poste, statut, contrat, dates d'envoi et de relance,
 * entretien (date, heure, lieu), rappel programmé. Toucher : modifier. Appui long ou « … » : menu.
 */
import Bell from 'lucide-react-native/icons/bell'
import BellOff from 'lucide-react-native/icons/bell-off'
import CalendarClock from 'lucide-react-native/icons/calendar-clock'
import Ellipsis from 'lucide-react-native/icons/ellipsis'
import Send from 'lucide-react-native/icons/send'
import { memo } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { radii, space, useTheme } from '@/theme'
import { Badge, Card, ContractBadge, IconButton, Text } from '@/ui'
import { formatDay, formatDayRelative, formatTime, type LocalDate } from './dates'
import { STATUS_LABELS, STATUS_TONES, isFollowUpDue, type Application } from './store'

export type ApplicationCardProps = {
  application: Application
  today: LocalDate
  now: Date
  onOpen: (application: Application) => void
  onMenu: (application: Application) => void
  onChangeStatus: (application: Application) => void
}

/** Ligne de relance : « Relance prévue demain · rappel à 10 h ». */
export function followUpText(app: Pick<Application, 'followUpOn' | 'status' | 'reminderId'>, today: LocalDate, now: Date): string | null {
  if (!app.followUpOn || (app.status !== 'envoyee' && app.status !== 'relancee')) return null
  if (app.followUpOn <= today) return app.followUpOn === today ? 'À relancer aujourd’hui' : `À relancer (prévu ${formatDayRelative(app.followUpOn, now)})`
  const base = `Relance prévue ${formatDayRelative(app.followUpOn, now)}`
  return app.reminderId ? `${base} · rappel à 10 h` : base
}

/** Ligne d'entretien : « Entretien demain à 14 h 30 · En visio · rappel la veille ». */
export function interviewLine(app: Pick<Application, 'status' | 'interview'>, now: Date): string | null {
  if (app.status !== 'entretien' || !app.interview) return null
  const time = app.interview.time ? ` à ${formatTime(app.interview.time)}` : ''
  return [`Entretien ${formatDayRelative(app.interview.on, now)}${time}`, app.interview.place || null, app.interview.reminderId ? 'rappel la veille' : null]
    .filter(Boolean)
    .join(' · ')
}

function ApplicationCardBase({ application: app, today, now, onOpen, onMenu, onChangeStatus }: ApplicationCardProps) {
  const { colors } = useTheme()
  const due = isFollowUpDue(app, today)
  const followUp = followUpText(app, today, now)
  const interview = interviewLine(app, now)
  const FollowIcon = app.reminderId ? Bell : BellOff
  const label = [app.company, app.title, STATUS_LABELS[app.status], followUp, interview].filter(Boolean).join(', ')

  return (
    <Card padded={false} testID={`application-${app.id}`}>
      <Pressable
        onPress={() => onOpen(app)}
        onLongPress={() => onMenu(app)}
        delayLongPress={350}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint="Modifie la candidature. Appui long : options."
        style={({ pressed }) => [styles.main, pressed ? { backgroundColor: colors.surface2 } : null]}
      >
        <View style={styles.badges}>
          <Badge label={STATUS_LABELS[app.status]} tone={STATUS_TONES[app.status]} variant={app.status === 'embauche' ? 'solid' : 'soft'} />
          {app.contract ? <ContractBadge contract={app.contract} /> : null}
        </View>
        <Text variant="heading" accessibilityRole="none">
          {app.company}
        </Text>
        <Text variant="body" tone="muted">
          {app.title}
        </Text>
        {app.sentOn && app.status !== 'a_envoyer' ? (
          <View style={styles.line}>
            <Send color={colors.muted} size={14} aria-hidden />
            <Text variant="meta">Envoyée le {formatDay(app.sentOn, now)}</Text>
          </View>
        ) : null}
        {followUp ? (
          <View style={[styles.line, due ? [styles.due, { backgroundColor: colors.warningSoft }] : null]}>
            <FollowIcon color={due ? colors.warning : colors.muted} size={14} aria-hidden />
            <Text variant="meta" tone={due ? 'ink' : 'muted'}>
              {followUp}
            </Text>
          </View>
        ) : null}
        {interview ? (
          <View style={styles.line}>
            <CalendarClock color={colors.muted} size={14} aria-hidden />
            <Text variant="meta" tone="ink" style={styles.flex}>
              {interview}
            </Text>
          </View>
        ) : null}
      </Pressable>
      <View style={[styles.footer, { borderTopColor: colors.line }]}>
        <Pressable
          onPress={() => onChangeStatus(app)}
          accessibilityRole="button"
          accessibilityLabel={`Statut : ${STATUS_LABELS[app.status]}`}
          accessibilityHint="Change le statut de la candidature"
          style={({ pressed }) => [styles.statusButton, { backgroundColor: pressed ? colors.surface3 : colors.surface2 }]}
          testID={`application-status-${app.id}`}
        >
          <Text variant="meta" tone="ink">
            Changer le statut
          </Text>
        </Pressable>
        <IconButton icon={Ellipsis} accessibilityLabel={`Options de la candidature chez ${app.company}`} onPress={() => onMenu(app)} />
      </View>
    </Card>
  )
}

export const ApplicationCard = memo(ApplicationCardBase)

const styles = StyleSheet.create({
  main: { padding: space[4], gap: space[1] },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2], marginBottom: space[1] },
  line: { flexDirection: 'row', alignItems: 'center', gap: space[2], marginTop: space[1] },
  flex: { flex: 1 },
  due: { alignSelf: 'flex-start', borderRadius: radii.pill, paddingHorizontal: space[2], paddingVertical: 2 },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space[3],
    paddingVertical: space[2],
  },
  statusButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: space[4], borderRadius: radii.pill },
})
