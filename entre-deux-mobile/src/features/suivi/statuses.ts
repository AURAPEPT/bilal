/**
 * Statuts d'une candidature (docs/FONCTIONNALITES.md §4.1) : À envoyer, Envoyée, Relancée,
 * Entretien, Refus, Embauché·e !
 */
import type { BadgeTone } from '@/ui'

export const APPLICATION_STATUSES = ['a_envoyer', 'envoyee', 'relancee', 'entretien', 'refus', 'embauche'] as const
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number]

export const STATUS_LABELS: Record<ApplicationStatus, string> = {
  a_envoyer: 'À envoyer',
  envoyee: 'Envoyée',
  relancee: 'Relancée',
  entretien: 'Entretien',
  refus: 'Refus',
  embauche: 'Embauché·e !',
}

/** Couleur du badge de statut (un refus reste neutre : pas de rouge, pas de reproche). */
export const STATUS_TONES: Record<ApplicationStatus, BadgeTone> = {
  a_envoyer: 'neutral',
  envoyee: 'sky',
  relancee: 'lilac',
  entretien: 'sun',
  refus: 'neutral',
  embauche: 'mint',
}

/** Statuts « en cours » (le reste est terminé : refus, embauche). */
export const ACTIVE_STATUSES: readonly ApplicationStatus[] = ['a_envoyer', 'envoyee', 'relancee', 'entretien']

/** Statuts pour lesquels une relance a du sens (et donc un rappel). */
export const FOLLOW_UP_STATUSES: readonly ApplicationStatus[] = ['envoyee', 'relancee']
