/**
 * Mon suivi pour les écrans : données du compte connecté + actions qui enregistrent sur le
 * téléphone et tiennent les rappels à jour (relance et entretien).
 *
 *   const suivi = useSuivi()
 *   const result = await suivi.save(input)            // création
 *   await suivi.save(input, application.id)           // modification
 *   await suivi.setStatus(id, 'entretien')
 *
 * Changement de statut : noté dans l'historique (relances, réponses), rappels resynchronisés
 * (un rappel qui ne correspond plus au statut est annulé). Objectif de la semaine tout juste
 * atteint : `goalMet` est vrai (une fois par semaine) et la demande d'avis App Store est tentée
 * (`maybeAskForReview('goal_met')`, contrat CROISSANCE : ne lève jamais, décide seule).
 */
import { randomUUID } from 'expo-crypto'
import { useMemo } from 'react'
import { maybeAskForReview } from '@/features/croissance/review'
import { useAuth } from '@/lib/auth'
import { confirm } from '@/ui'
import { addDays, formatDay, toLocalDate, weekBounds } from './dates'
import { usePersisted } from './persisted'
import { INTERVIEW_REMINDER_HOUR, REMINDER_HOUR, cancelReminder, syncInterviewReminder, syncReminder, type ReminderOutcome, type SyncReminderOptions } from './reminders'
import { goalJustMet } from './stats'
import {
  EMPTY_SUIVI,
  addApplication,
  applyStatusDefaults,
  clearSuivi,
  removeApplication,
  setWeeklyGoal,
  suiviStore,
  updateApplication,
  validateApplicationInput,
  withStatusEvent,
  type Application,
  type ApplicationFieldErrors,
  type ApplicationInput,
  type ApplicationStatus,
  type SuiviData,
} from './store'

/** La personne a répondu « Pas maintenant » à l'explication : on ne redemande pas pendant cette session. */
let declinedThisSession = false

/** Explication affichée avant la toute première demande d'autorisation d'iOS. */
async function explainReminders(): Promise<boolean> {
  if (declinedThisSession) return false
  const accepted = await confirm({
    title: 'Activer les rappels ?',
    message:
      'Pour te rappeler de relancer ou de préparer un entretien le bon jour, Entre-Deux a besoin d’envoyer des notifications. Le rappel est programmé sur ton téléphone : rien ne part sur internet.',
    confirmLabel: 'Continuer',
    cancelLabel: 'Pas maintenant',
  })
  if (!accepted) declinedThisSession = true
  return accepted
}

/** Message à afficher après l'enregistrement, selon le rappel (relance ou entretien). */
export function reminderMessage(outcome: ReminderOutcome, app: Pick<Application, 'followUpOn'> & Partial<Pick<Application, 'status' | 'interview'>>): string {
  switch (outcome) {
    case 'scheduled':
      if (app.status === 'entretien' && app.interview) {
        return `Rappel programmé la veille de l’entretien, ${formatDay(addDays(app.interview.on, -1))} à ${INTERVIEW_REMINDER_HOUR} h.`
      }
      return app.followUpOn ? `Rappel programmé le ${formatDay(app.followUpOn)} à ${REMINDER_HOUR} h.` : 'Rappel programmé.'
    case 'denied':
      return 'Enregistré. Pour recevoir le rappel, autorise les notifications d’Entre-Deux dans les Réglages de l’iPhone.'
    case 'declined':
      return 'Enregistré, sans rappel. Tu pourras l’activer plus tard.'
    case 'unavailable':
      return 'Enregistré. Les rappels fonctionnent sur l’appli iPhone.'
    case 'none':
      return 'Enregistré.'
  }
}

/**
 * Met les deux rappels d'une candidature en accord avec ses données. Les statuts sont exclusifs
 * (relance : Envoyée, Relancée ; entretien : Entretien) : le résultat rendu est celui du rappel
 * qui s'applique au statut.
 */
export async function syncApplicationReminders(draft: Application, options: SyncReminderOptions): Promise<{ application: Application; outcome: ReminderOutcome }> {
  const relance = await syncReminder(draft, options)
  const interview = await syncInterviewReminder(draft, options)
  const application: Application = {
    ...draft,
    reminderId: relance.reminderId,
    interview: draft.interview ? { ...draft.interview, reminderId: interview.reminderId } : null,
  }
  return { application, outcome: draft.status === 'entretien' ? interview.outcome : relance.outcome }
}

export type SaveResult =
  | { ok: true; application: Application; outcome: ReminderOutcome; hired: boolean; goalMet: boolean }
  | { ok: false; errors: ApplicationFieldErrors }

export type StatusResult = { application: Application; outcome: ReminderOutcome; hired: boolean; goalMet: boolean }

export type SuiviApi = {
  ready: boolean
  data: SuiviData
  save: (input: ApplicationInput, id?: string) => Promise<SaveResult>
  setStatus: (id: string, status: ApplicationStatus) => Promise<StatusResult | null>
  remove: (id: string) => Promise<void>
  setGoal: (goal: number) => Promise<void>
  clearAll: () => Promise<void>
}

const NO_USER = 'anonyme'

export function useSuivi(): SuiviApi {
  const { user } = useAuth()
  const userId = user?.id ?? NO_USER
  const store = useMemo(() => suiviStore(userId), [userId])
  const { ready, value } = usePersisted(store)

  return useMemo<SuiviApi>(() => {
    const findById = async (id: string) => (await store.load()).applications.find((app) => app.id === id)

    /** Enregistre et dit si l'objectif de la semaine vient d'être atteint (une fois par semaine). */
    async function commit(change: (data: SuiviData) => SuiviData, now: Date): Promise<boolean> {
      const goal = { met: false }
      await store.update((data) => {
        const next = change(data)
        goal.met = goalJustMet(data, next, now)
        return goal.met ? { ...next, goalMetWeek: weekBounds(now).start } : next
      })
      if (goal.met) void maybeAskForReview('goal_met')
      return goal.met
    }

    async function save(input: ApplicationInput, id?: string): Promise<SaveResult> {
      const checked = validateApplicationInput(input)
      if (!checked.ok) return checked
      const now = new Date()
      const today = toLocalDate(now)
      const previous = id ? await findById(id) : undefined
      const { interview: interviewInput, ...fields } = applyStatusDefaults(checked.value, today)

      // Entretien : absent → on garde celui qui est noté ; null → retiré (son rappel aussi).
      const previousInterview = previous?.interview ?? null
      if (interviewInput === null && previousInterview?.reminderId) await cancelReminder(previousInterview.reminderId)
      const interview =
        interviewInput === undefined ? previousInterview : interviewInput === null ? null : { ...interviewInput, reminderId: previousInterview?.reminderId ?? null }

      const history = !previous || previous.status !== fields.status ? withStatusEvent(previous?.history ?? [], fields.status, today) : previous.history
      const draft: Application = previous
        ? { ...previous, ...fields, interview, history, updatedAt: now.toISOString() }
        : { ...fields, interview, history, id: randomUUID(), reminderId: null, createdAt: now.toISOString(), updatedAt: now.toISOString() }
      const { application, outcome } = await syncApplicationReminders(draft, { userId, now, explain: explainReminders })
      const goalMet = await commit((data) => (previous ? updateApplication(data, application.id, application, now) : addApplication(data, application)), now)
      const hired = application.status === 'embauche' && previous?.status !== 'embauche'
      return { ok: true, application, outcome, hired, goalMet }
    }

    async function setStatus(id: string, status: ApplicationStatus): Promise<StatusResult | null> {
      const previous = await findById(id)
      if (!previous) return null
      const now = new Date()
      const today = toLocalDate(now)
      const draft: Application = {
        ...applyStatusDefaults({ ...previous, status }, today),
        history: previous.status !== status ? withStatusEvent(previous.history, status, today) : previous.history,
        updatedAt: now.toISOString(),
      }
      const { application, outcome } = await syncApplicationReminders(draft, { userId, now, explain: explainReminders })
      const goalMet = await commit((data) => updateApplication(data, id, application, now), now)
      return { application, outcome, hired: status === 'embauche' && previous.status !== 'embauche', goalMet }
    }

    async function remove(id: string) {
      const previous = await findById(id)
      if (previous?.reminderId) await cancelReminder(previous.reminderId)
      if (previous?.interview?.reminderId) await cancelReminder(previous.interview.reminderId)
      await store.update((data) => removeApplication(data, id))
    }

    async function setGoal(goal: number) {
      await store.update((data) => setWeeklyGoal(data, goal))
    }

    async function clearAll() {
      await clearSuivi(userId)
    }

    return { ready, data: ready ? value : EMPTY_SUIVI, save, setStatus, remove, setGoal, clearAll }
  }, [ready, value, store, userId])
}
