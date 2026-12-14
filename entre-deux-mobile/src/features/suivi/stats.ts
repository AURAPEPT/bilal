/**
 * « Mon parcours » : statistiques calculées à partir de Mon suivi, sur le téléphone. Fonctions
 * pures, testées (src/features/suivi/__tests__/stats.test.ts).
 *
 * Aucun chiffre venu d'ailleurs, aucune moyenne nationale : seulement ce que la personne a noté.
 * Ton bienveillant (docs/FONCTIONNALITES.md §1) : une semaine à zéro n'est pas un échec, on ne
 * compte jamais ce qui « manque ».
 *
 * - Envoyées : candidatures au-delà de « À envoyer ».
 * - Entretiens obtenus : candidatures passées par « Entretien » (statut actuel, historique noté
 *   ou entretien noté), même si elles ont fini en refus ou en embauche.
 * - Réponses reçues : candidatures passées par « Entretien », « Refus » ou « Embauché·e ! ».
 * - Séries : semaines (lundi → dimanche, heure locale) où le nombre d'envois atteint l'objectif
 *   ACTUEL. La semaine en cours ne casse pas la série tant qu'elle n'est pas finie.
 */
import { addDays, weekBounds, type LocalDate } from './dates'
import { hasReached, type Application, type SuiviData } from './store'
import { countSentThisWeek } from './week'

export type ParcoursStats = {
  sent: number
  interviews: number
  responses: number
  hired: number
  /** Semaines d'affilée à l'objectif, jusqu'à cette semaine (ou la précédente si celle-ci n'est pas finie). */
  currentStreak: number
  bestStreak: number
}

const RESPONSE_STATUSES = ['entretien', 'refus', 'embauche'] as const

function isSent(app: Pick<Application, 'status'>): boolean {
  return app.status !== 'a_envoyer'
}

/** Lundi de la semaine qui contient ce jour. */
export function weekStartOf(day: LocalDate): LocalDate {
  const [year, month, date] = day.split('-').map(Number)
  return weekBounds(new Date(year ?? 1970, (month ?? 1) - 1, date ?? 1)).start
}

/** Envois par semaine (clé : lundi de la semaine). Seules les candidatures avec une date d'envoi comptent. */
export function sentPerWeek(applications: readonly Pick<Application, 'status' | 'sentOn'>[]): Map<LocalDate, number> {
  const counts = new Map<LocalDate, number>()
  for (const app of applications) {
    if (!isSent(app) || !app.sentOn) continue
    const week = weekStartOf(app.sentOn)
    counts.set(week, (counts.get(week) ?? 0) + 1)
  }
  return counts
}

/** Série actuelle et meilleure série de semaines où l'objectif est atteint. */
export function goalStreaks(applications: readonly Pick<Application, 'status' | 'sentOn'>[], goal: number, now: Date): { current: number; best: number } {
  const counts = sentPerWeek(applications)
  const thisWeek = weekBounds(now).start
  const weeks = [...counts.keys()].filter((week) => week <= thisWeek).sort()
  const first = weeks[0]
  if (!first || goal <= 0) return { current: 0, best: 0 }

  const met = (week: LocalDate) => (counts.get(week) ?? 0) >= goal
  let best = 0
  let run = 0
  for (let week = first; week <= thisWeek; week = addDays(week, 7)) {
    run = met(week) ? run + 1 : 0
    best = Math.max(best, run)
  }

  // Série actuelle : à partir de cette semaine si elle est atteinte, sinon de la précédente.
  let current = 0
  let week = met(thisWeek) ? thisWeek : addDays(thisWeek, -7)
  while (week >= first && met(week)) {
    current += 1
    week = addDays(week, -7)
  }
  return { current, best }
}

export function parcoursStats(data: Pick<SuiviData, 'applications' | 'weeklyGoal'>, now: Date): ParcoursStats {
  const sent = data.applications.filter(isSent)
  const streaks = goalStreaks(data.applications, data.weeklyGoal, now)
  return {
    sent: sent.length,
    interviews: sent.filter((app) => hasReached(app, ['entretien']) || app.interview !== null).length,
    responses: sent.filter((app) => hasReached(app, RESPONSE_STATUSES)).length,
    hired: sent.filter((app) => hasReached(app, ['embauche'])).length,
    currentStreak: streaks.current,
    bestStreak: streaks.best,
  }
}

/** « 3 semaines », « 1 semaine », « 0 semaine ». */
export function weeksLabel(count: number): string {
  return `${count} ${count > 1 ? 'semaines' : 'semaine'}`
}

/** Message principal : encourage, ne reproche jamais. */
export function parcoursMessage(stats: ParcoursStats): string {
  if (stats.sent === 0) return 'Ton parcours commence ici : chaque candidature notée viendra s’ajouter.'
  if (stats.hired > 0) return 'Tu as décroché un poste : bravo ! Tout ce chemin compte.'
  if (stats.currentStreak >= 2) return `${weeksLabel(stats.currentStreak)} d’affilée à ton objectif : belle régularité. Garde aussi du temps pour toi.`
  if (stats.currentStreak === 1) return 'Objectif tenu, bien joué. Avance à ton rythme.'
  if (stats.bestStreak > 0) return 'Une semaine plus calme, ce n’est pas un échec. Tu repars quand tu le sens.'
  return 'Chaque candidature compte, même une seule. Une semaine à zéro n’est pas un échec.'
}

/** Message sur les réponses : les silences ne disent rien de toi. */
export function responsesMessage(stats: ParcoursStats): string | null {
  if (stats.sent === 0) return null
  if (stats.responses === 0) return 'Pas encore de réponse ? Ça ne dit rien de ta valeur. Une relance polie peut aider.'
  if (stats.interviews > 0) return 'Des recruteurs ont voulu te rencontrer : ton profil intéresse.'
  return 'Chaque réponse, même un refus, t’aide à ajuster pour la suite.'
}

/** Objectif de la semaine tout juste atteint (pour le saluer une seule fois par semaine). */
export function goalJustMet(before: Pick<SuiviData, 'applications' | 'weeklyGoal'>, after: Pick<SuiviData, 'applications' | 'weeklyGoal' | 'goalMetWeek'>, now: Date): boolean {
  const week = weekBounds(now).start
  if (after.goalMetWeek === week) return false
  return countSentThisWeek(before.applications, now) < before.weeklyGoal && countSentThisWeek(after.applications, now) >= after.weeklyGoal
}
