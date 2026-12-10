/**
 * Mon suivi pour les écrans : données du compte connecté + actions qui enregistrent sur le
 * téléphone et tiennent les rappels à jour.
 *
 *   const suivi = useSuivi()
 *   const result = await suivi.save(input)            // création
 *   await suivi.save(input, application.id)           // modification
 *   await suivi.setStatus(id, 'entretien')
 */
import { randomUUID } from 'expo-crypto'
import { useMemo } from 'react'
import { useAuth } from '@/lib/auth'
import { confirm } from '@/ui'
import { formatDay, toLocalDate } from './dates'
import { usePersisted } from './persisted'
import { cancelReminder, syncReminder, type ReminderOutcome } from './reminders'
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
      'Pour te rappeler de relancer le bon jour, Entre-Deux a besoin d’envoyer des notifications. Le rappel est programmé sur ton téléphone : rien ne part sur internet.',
    confirmLabel: 'Continuer',
    cancelLabel: 'Pas maintenant',
  })
  if (!accepted) declinedThisSession = true
  return accepted
}

/** Message à afficher après l'enregistrement, selon le rappel. */
export function reminderMessage(outcome: ReminderOutcome, app: Pick<Application, 'followUpOn'>): string {
  switch (outcome) {
    case 'scheduled':
      return app.followUpOn ? `Rappel programmé le ${formatDay(app.followUpOn)} à 10 h.` : 'Rappel programmé.'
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

export type SaveResult =
  | { ok: true; application: Application; outcome: ReminderOutcome; hired: boolean }
  | { ok: false; errors: ApplicationFieldErrors }

export type SuiviApi = {
  ready: boolean
  data: SuiviData
  save: (input: ApplicationInput, id?: string) => Promise<SaveResult>
  setStatus: (id: string, status: ApplicationStatus) => Promise<{ application: Application; outcome: ReminderOutcome; hired: boolean } | null>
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

    async function save(input: ApplicationInput, id?: string): Promise<SaveResult> {
      const checked = validateApplicationInput(input)
      if (!checked.ok) return checked
      const now = new Date()
      const today = toLocalDate(now)
      const previous = id ? await findById(id) : undefined
      const base = applyStatusDefaults(checked.value, today)
      const draft: Application = previous
        ? { ...previous, ...base, updatedAt: now.toISOString() }
        : { ...base, id: randomUUID(), reminderId: null, createdAt: now.toISOString(), updatedAt: now.toISOString() }
      const reminder = await syncReminder(draft, { userId, now, explain: explainReminders })
      const application: Application = { ...draft, reminderId: reminder.reminderId }
      await store.update((data) => (previous ? updateApplication(data, application.id, application, now) : addApplication(data, application)))
      const hired = application.status === 'embauche' && previous?.status !== 'embauche'
      return { ok: true, application, outcome: reminder.outcome, hired }
    }

    async function setStatus(id: string, status: ApplicationStatus) {
      const previous = await findById(id)
      if (!previous) return null
      const now = new Date()
      const draft: Application = { ...applyStatusDefaults({ ...previous, status }, toLocalDate(now)), updatedAt: now.toISOString() }
      const reminder = await syncReminder(draft, { userId, now, explain: explainReminders })
      const application: Application = { ...draft, reminderId: reminder.reminderId }
      await store.update((data) => updateApplication(data, id, application, now))
      return { application, outcome: reminder.outcome, hired: status === 'embauche' && previous.status !== 'embauche' }
    }

    async function remove(id: string) {
      const previous = await findById(id)
      if (previous?.reminderId) await cancelReminder(previous.reminderId)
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
