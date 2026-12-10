/**
 * Activité du jour (POST /api/v1/activity, docs/API_V1.md §4 du site) : mesure d'audience DSA
 * et suivi des comptes inactifs. Sans cet appel, un membre qui n'utilise que l'appli serait
 * compté comme inactif et son compte supprimé au bout de 2 ans.
 *
 * Appelé par AuthProvider au démarrage et à chaque retour au premier plan, pour un membre
 * inscrit, au plus une fois par jour (heure de Paris, comme le site) et par compte.
 * Best effort : un échec ne gêne jamais la personne (on réessaiera au prochain retour).
 */
import AsyncStorage from '@react-native-async-storage/async-storage'

export const ACTIVITY_STORAGE_KEY = 'entre-deux.activity'

const parisDayFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Paris',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

/** Jour en cours à Paris, au format AAAA-MM-JJ. */
export function parisDay(date: Date = new Date()): string {
  return parisDayFormat.format(date)
}

export type ActivityDeps = {
  record: () => Promise<unknown>
  now?: () => Date
}

const inFlight = new Map<string, Promise<boolean>>()

/** Enregistre l'activité si ce n'est pas déjà fait aujourd'hui. Renvoie vrai si un appel a réussi. */
export function recordActivityOncePerDay(userId: string, deps: ActivityDeps): Promise<boolean> {
  const day = parisDay(deps.now?.() ?? new Date())
  const marker = `${userId}:${day}`
  const pending = inFlight.get(marker)
  if (pending) return pending

  const task = (async () => {
    try {
      if ((await AsyncStorage.getItem(ACTIVITY_STORAGE_KEY)) === marker) return false
      await deps.record()
      await AsyncStorage.setItem(ACTIVITY_STORAGE_KEY, marker)
      return true
    } catch {
      return false
    } finally {
      inFlight.delete(marker)
    }
  })()
  inFlight.set(marker, task)
  return task
}
