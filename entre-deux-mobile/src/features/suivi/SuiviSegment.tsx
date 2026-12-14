/**
 * Segment « Mon suivi » de l'onglet Taff (docs/FONCTIONNALITES.md §4.1) : Ma semaine,
 * Mon parcours (statistiques), candidatures (en cours, terminées), changement de statut,
 * relances, entretiens, Mon récap (texte et CSV), modèles de messages, « Tout effacer ».
 * Tout reste sur le téléphone.
 */
import { useRouter } from 'expo-router'
import ClipboardList from 'lucide-react-native/icons/clipboard-list'
import Lock from 'lucide-react-native/icons/lock'
import Plus from 'lucide-react-native/icons/plus'
import { useMemo, useState, type ReactElement } from 'react'
import { AccessibilityInfo, StyleSheet, View } from 'react-native'
import { openInSafari } from '@/lib/links'
import { useNow } from '@/features/posts/useNow'
import { hapticSelection } from '@/features/taff/haptics'
import { space, useTheme } from '@/theme'
import { Button, EmptyState, Screen, Skeleton, Text, confirm, useActionSheet, useToast } from '@/ui'
import { ApplicationCard } from './ApplicationCard'
import { CelebrationModal } from './Celebration'
import { toLocalDate } from './dates'
import { ACTIVE_STATUSES, APPLICATION_STATUSES, STATUS_LABELS, sortApplications, type Application } from './store'
import { fillTemplate, templateById } from './templates'
import { TemplatesSection, useCopyMessage } from './Templates'
import { reminderMessage, useSuivi } from './useSuivi'
import { countSentThisWeek } from './week'
import { ParcoursCard } from './ParcoursCard'
import { RecapCard } from './RecapCard'
import { WeekCard } from './WeekCard'

/** Message après un changement de statut depuis la liste (null : simple annonce VoiceOver). */
export function statusChangeMessage(
  status: Application['status'],
  result: { outcome: Parameters<typeof reminderMessage>[0]; application: Application; goalMet: boolean },
): string | null {
  const parts = [`Statut : ${STATUS_LABELS[status]}.`]
  if (result.outcome !== 'none') parts.push(reminderMessage(result.outcome, result.application))
  else if (status === 'entretien' && !result.application.interview) parts.push('Touche la candidature pour noter la date et recevoir un rappel la veille.')
  if (result.goalMet) parts.push('Objectif de la semaine atteint, bravo !')
  return parts.length > 1 ? parts.join(' ') : null
}

export function SuiviSegment({ header }: { header: ReactElement }) {
  const router = useRouter()
  const { colors } = useTheme()
  const toast = useToast()
  const { showActionSheet } = useActionSheet()
  const suivi = useSuivi()
  const copy = useCopyMessage()
  const nowMs = useNow()
  const now = useMemo(() => new Date(nowMs), [nowMs])
  const today = toLocalDate(now)
  const [celebrating, setCelebrating] = useState<Application | null>(null)

  const sorted = useMemo(() => sortApplications(suivi.data.applications, today), [suivi.data.applications, today])
  const active = sorted.filter((app) => ACTIVE_STATUSES.includes(app.status))
  const done = sorted.filter((app) => !ACTIVE_STATUSES.includes(app.status))
  const sentThisWeek = countSentThisWeek(suivi.data.applications, now)

  const openEditor = (app?: Application) => {
    router.push(app ? { pathname: '/taff/candidature', params: { id: app.id } } : '/taff/candidature')
  }

  const changeStatus = (app: Application) => {
    showActionSheet({
      title: `Statut de ta candidature chez ${app.company}`,
      actions: APPLICATION_STATUSES.filter((status) => status !== app.status).map((status) => ({
        label: STATUS_LABELS[status],
        onPress: () => {
          void (async () => {
            try {
              const result = await suivi.setStatus(app.id, status)
              if (!result) return
              hapticSelection()
              if (result.hired) {
                setCelebrating(result.application)
                return
              }
              const message = statusChangeMessage(status, result)
              if (message === null) {
                AccessibilityInfo.announceForAccessibility(`Statut : ${STATUS_LABELS[status]}.`)
              } else {
                toast.show({ message, tone: result.outcome === 'scheduled' || result.goalMet ? 'success' : 'info' })
              }
            } catch (error) {
              toast.show({ message: error instanceof Error ? error.message : 'Enregistrement impossible.', tone: 'danger' })
            }
          })()
        },
      })),
    })
  }

  const removeApplication = async (app: Application) => {
    const ok = await confirm({
      title: 'Supprimer cette candidature ?',
      message: `Ta candidature chez ${app.company} sera retirée de ton suivi, avec son rappel.`,
      confirmLabel: 'Supprimer',
      destructive: true,
    })
    if (!ok) return
    await suivi.remove(app.id).catch(() => undefined)
    toast.show({ message: 'Candidature supprimée', tone: 'success' })
  }

  const openMenu = (app: Application) => {
    const values = { company: app.company, title: app.title, sentOn: app.sentOn }
    const actions = [
      { label: 'Changer le statut', onPress: () => changeStatus(app) },
      { label: 'Modifier', onPress: () => openEditor(app) },
      ...(app.status === 'entretien'
        ? [{ label: 'Prépare ton entretien', onPress: () => router.push({ pathname: '/taff/preparer', params: { id: app.id } }) }]
        : []),
      { label: 'Copier un message de relance', onPress: () => void copy(fillTemplate(templateById('relance').body, values)) },
      ...(app.status === 'entretien' || app.status === 'embauche' || app.status === 'refus'
        ? [{ label: 'Copier un message de remerciement', onPress: () => void copy(fillTemplate(templateById('remerciement').body, values)) }]
        : []),
      ...(app.offerId
        ? [{ label: 'Voir l’offre', onPress: () => router.push({ pathname: '/taff/[id]', params: { id: app.offerId ?? '' } }) }]
        : app.url
          ? [{ label: 'Ouvrir le lien de l’offre', onPress: () => void openInSafari(app.url ?? '') }]
          : []),
      { label: 'Supprimer', destructive: true, onPress: () => void removeApplication(app) },
    ]
    showActionSheet({ title: `${app.company} · ${app.title}`, actions })
  }

  const clearAll = async () => {
    const ok = await confirm({
      title: 'Effacer tout ton suivi ?',
      message: 'Toutes tes candidatures, tes entretiens, ton objectif et tes rappels seront effacés de ce téléphone. Impossible de revenir en arrière.',
      confirmLabel: 'Tout effacer',
      destructive: true,
    })
    if (!ok) return
    await suivi.clearAll().catch(() => undefined)
    toast.show({ message: 'Ton suivi est effacé.', tone: 'success' })
  }

  const renderList = (items: Application[]) =>
    items.map((app) => (
      <ApplicationCard key={app.id} application={app} today={today} now={now} onOpen={openEditor} onMenu={openMenu} onChangeStatus={changeStatus} />
    ))

  return (
    <Screen testID="suivi-segment">
      {header}
      {!suivi.ready ? (
        <View style={styles.list} accessible accessibilityLabel="Chargement de ton suivi">
          <Skeleton height={160} radius={24} />
          <Skeleton height={120} radius={24} />
        </View>
      ) : (
        <>
          <WeekCard count={sentThisWeek} goal={suivi.data.weeklyGoal} now={now} onChangeGoal={(goal) => void suivi.setGoal(goal)} />
          <Button label="Ajouter une candidature" icon={Plus} onPress={() => openEditor()} block testID="suivi-add" />
          {sorted.length > 0 ? <ParcoursCard data={suivi.data} now={now} /> : null}

          {sorted.length === 0 ? (
            <EmptyState
              icon={ClipboardList}
              title="Ton suivi est vide"
              message="Note tes candidatures pour savoir où tu en es et ne rater aucune relance. Depuis une offre, « Je postule, je le suis » la remplit pour toi."
              testID="suivi-empty"
            />
          ) : null}

          {active.length > 0 ? (
            <View style={styles.list}>
              <Text variant="heading">En cours ({active.length})</Text>
              {renderList(active)}
            </View>
          ) : null}
          {done.length > 0 ? (
            <View style={styles.list}>
              <Text variant="heading">Terminées ({done.length})</Text>
              {renderList(done)}
            </View>
          ) : null}

          {sorted.length > 0 ? <RecapCard applications={suivi.data.applications} now={now} /> : null}

          <TemplatesSection />

          <View style={[styles.privacy, { borderColor: colors.line }]}>
            <View style={styles.privacyRow}>
              <Lock color={colors.muted} size={16} aria-hidden />
              <Text variant="meta" style={styles.flex}>
                Ton suivi reste sur ce téléphone : personne d’autre ne le voit, pas même l’équipe d’Entre-Deux.
              </Text>
            </View>
            {sorted.length > 0 ? (
              <Button label="Tout effacer" variant="ghost" size="sm" onPress={() => void clearAll()} testID="suivi-clear" />
            ) : null}
          </View>
        </>
      )}
      <CelebrationModal visible={celebrating !== null} jobTitle={celebrating?.title ?? ''} onClose={() => setCelebrating(null)} />
    </Screen>
  )
}

const styles = StyleSheet.create({
  list: { gap: space[3] },
  privacy: { gap: space[2], borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space[4] },
  privacyRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space[2] },
  flex: { flex: 1 },
})
