/**
 * « Premiers pas » : 5 étapes pour bien démarrer, logique pure (progression, textes, état de la
 * carte). Données : ./useFirstSteps.ts ; affichage : ./FirstStepsCard.tsx. Propriétaire : CROISSANCE.
 *
 * Ton : tutoiement, encourageant, jamais culpabilisant (docs/handoff/V1_1.md § 3).
 */
import type { Href } from 'expo-router'

export type FirstStepId = 'photo' | 'post' | 'group' | 'friend' | 'candidature'

export type FirstStep = {
  id: FirstStepId
  label: string
  /** Lu par VoiceOver : ce qui se passe quand on touche l'étape. */
  hint: string
  href: Href
  /** Onglet (`navigate`) ou écran poussé par-dessus (`push`). */
  tab: boolean
}

export const FIRST_STEPS: readonly FirstStep[] = [
  { id: 'photo', label: 'Mettre une photo de profil', hint: 'Ouvre ton profil.', href: '/parametres/profil', tab: false },
  { id: 'post', label: 'Publier ton premier post', hint: 'Ouvre l’écran pour poster.', href: '/poster', tab: true },
  { id: 'group', label: 'Rejoindre un groupe', hint: 'Ouvre la liste des groupes.', href: '/groupes', tab: true },
  { id: 'friend', label: 'Ajouter un pote', hint: 'Ouvre tes amis.', href: '/amis', tab: false },
  {
    id: 'candidature',
    label: 'Noter une candidature dans Mon suivi',
    hint: 'Ouvre une nouvelle candidature. Elle reste sur ton téléphone.',
    href: '/taff/candidature',
    tab: false,
  },
]

/** Ce qu'on sait du compte : seulement « au moins un », jamais le détail. */
export type FirstStepsFacts = {
  hasAvatar: boolean
  posts: number
  groups: number
  friends: number
  applications: number
}

export type FirstStepsProgress = {
  steps: (FirstStep & { done: boolean })[]
  done: number
  total: number
  complete: boolean
}

export function firstStepsProgress(facts: FirstStepsFacts): FirstStepsProgress {
  const doneById: Record<FirstStepId, boolean> = {
    photo: facts.hasAvatar,
    post: facts.posts > 0,
    group: facts.groups > 0,
    friend: facts.friends > 0,
    candidature: facts.applications > 0,
  }
  const steps = FIRST_STEPS.map((step) => ({ ...step, done: doneById[step.id] }))
  const done = steps.filter((step) => step.done).length
  return { steps, done, total: steps.length, complete: done === steps.length }
}

/** « 3 étapes sur 5 faites » (singulier à 0 et 1, comme en français). */
export function progressLabel(done: number, total: number): string {
  return done > 1 ? `${done} étapes sur ${total} faites` : `${done} étape sur ${total} faite`
}

/** Petit mot sous le titre, selon l'avancée. Jamais de reproche. */
export function encouragement(done: number, total: number): string {
  if (done === 0) return 'Quelques gestes pour te sentir chez toi. À ton rythme.'
  if (done >= total - 1) return 'Plus qu’une, et c’est tout bon.'
  return 'Bien joué, tu avances. Le reste quand tu veux.'
}

/* ---------- Préférences de la carte, par compte (AsyncStorage) ---------- */

export type FirstStepsPrefs = {
  /** « Masquer » touché : la carte ne revient pas. */
  hidden: boolean
  /** La carte a déjà été vue incomplète sur cet appareil (sinon pas de « bravo » : compte ancien). */
  sawIncomplete: boolean
  /** Le « bravo » a été montré une fois. */
  celebrated: boolean
}

export const DEFAULT_PREFS: FirstStepsPrefs = { hidden: false, sawIncomplete: false, celebrated: false }

export const FIRST_STEPS_KEY_PREFIX = 'entre-deux:croissance:premiers-pas:v1:'

export function firstStepsKey(userId: string): string {
  return `${FIRST_STEPS_KEY_PREFIX}${userId}`
}

export function parsePrefs(raw: string | null | undefined): FirstStepsPrefs {
  if (!raw) return DEFAULT_PREFS
  try {
    const value: unknown = JSON.parse(raw)
    if (!value || typeof value !== 'object') return DEFAULT_PREFS
    const fields = value as Record<string, unknown>
    return {
      hidden: fields.hidden === true,
      sawIncomplete: fields.sawIncomplete === true,
      celebrated: fields.celebrated === true,
    }
  } catch {
    return DEFAULT_PREFS
  }
}

export type CardMode = 'none' | 'steps' | 'bravo'

/**
 * Ce que la carte affiche : rien (masquée, ou tout fait sans transition vue ici), les étapes,
 * ou le « bravo » (une seule fois, quand on a vu la carte incomplète puis tout est fait).
 */
export function cardMode(progress: Pick<FirstStepsProgress, 'complete'>, prefs: FirstStepsPrefs): CardMode {
  if (prefs.hidden) return 'none'
  if (!progress.complete) return 'steps'
  return prefs.sawIncomplete && !prefs.celebrated ? 'bravo' : 'none'
}
