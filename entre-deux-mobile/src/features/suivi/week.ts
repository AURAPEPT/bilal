/**
 * « Ma semaine » : candidatures envoyées du lundi au dimanche (heure locale) et objectif réglable.
 * Ton neutre et encourageant, jamais culpabilisant (docs/FONCTIONNALITES.md §1 et §4.1) : on
 * ne compte pas ce qui manque, on salue ce qui est fait.
 */
import { isInWeek } from './dates'
import type { Application } from './store'

/** Candidatures envoyées cette semaine (date d'envoi dans la semaine, statut au-delà de « À envoyer »). */
export function countSentThisWeek(applications: readonly Pick<Application, 'sentOn' | 'status'>[], now: Date): number {
  return applications.filter((app) => app.status !== 'a_envoyer' && app.sentOn !== null && isInWeek(app.sentOn, now)).length
}

/** Progression de 0 à 1 (plafonnée). */
export function weekProgress(count: number, goal: number): number {
  if (goal <= 0) return 0
  return Math.min(1, Math.max(0, count / goal))
}

export function sentLabel(count: number): string {
  if (count === 0) return 'Aucune candidature envoyée cette semaine'
  return count === 1 ? '1 candidature envoyée cette semaine' : `${count} candidatures envoyées cette semaine`
}

export function goalLabel(goal: number): string {
  return goal === 1 ? 'Objectif : 1 par semaine' : `Objectif : ${goal} par semaine`
}

/** Message de la semaine : encourage, sans jamais reprocher. */
export function weekMessage(count: number, goal: number): string {
  if (count === 0) return 'Ta semaine commence quand tu veux. Une seule candidature, c’est déjà un vrai pas.'
  if (count < goal) return 'Chaque envoi compte. Continue à ton rythme, tu avances.'
  if (count === goal) return 'Objectif atteint, bravo ! Pense aussi à souffler, tu l’as bien mérité.'
  return 'Au-delà de ton objectif, chapeau ! Garde aussi du temps pour toi.'
}
