/*
 * Généré par scripts/sync-shared.mjs depuis entre-deux-app/src/lib/profiles/types.ts.
 * Ne pas modifier à la main : corriger le site, puis relancer `npm run sync:shared`.
 */
/*
 * Types et libellés des profils (propriétaire : agent COMPTES). Isomorphe : importable
 * côté serveur comme client (aucun accès réseau ici).
 * Contrat : docs/handoff/CONTRATS.md (« Agent COMPTES — profils et amis »).
 */
import type { Enums } from '../database.types'

export type ProfileStatus = Enums<'profile_status'>

/** Résumé d'un membre (listes d'amis, sélecteurs, recherche). `avatar_url` : URL publique ou null. */
export type ProfileSummary = {
  id: string
  username: string
  display_name: string
  avatar_url: string | null
  job_search: string | null
  city: string | null
}

/** Profil complet affiché sur /u/[username]. */
export type ProfileView = ProfileSummary & {
  bio: string | null
  status: ProfileStatus
  /** « Coups de pouce » : sujets sur lesquels le membre peut aider (ordre de HELP_TOPICS). */
  help_topics: HelpTopic[]
  /** Date d'arrivée sur Entre-Deux (fin de l'onboarding, sinon création du compte). */
  joined_at: string
  /** Vrai si c'est le profil de la personne connectée. */
  is_me: boolean
}

/** Relation entre la personne connectée et un autre membre. */
export type FriendshipState = 'self' | 'none' | 'pending_sent' | 'pending_received' | 'friends' | 'blocked'

/** Relation + identifiant de la demande ou de l'amitié (null si aucune ligne). */
export type FriendshipDetails = { state: FriendshipState; friendshipId: string | null }

/** Format des pseudos (identique à la contrainte CHECK de la base). */
export const USERNAME_PATTERN = /^[a-z0-9_]{3,20}$/

/** Statuts proposés à l'onboarding et dans les paramètres. */
export const PROFILE_STATUS_LABELS: Record<ProfileStatus, string> = {
  en_recherche: 'En recherche d’emploi',
  en_formation: 'En formation',
  en_poste: 'En poste',
  autre: 'Autre situation',
}

export const PROFILE_STATUS_OPTIONS = (Object.keys(PROFILE_STATUS_LABELS) as ProfileStatus[]).map((value) => ({
  value,
  label: PROFILE_STATUS_LABELS[value],
}))

/** Demande d'ami en attente (reçue ou envoyée), avec l'autre personne. */
export type FriendRequestView = {
  id: string
  created_at: string
  profile: ProfileSummary
}

/** Résultat de « Trouver des gens », avec la relation actuelle. */
export type MemberSearchResult = ProfileSummary & {
  state: Exclude<FriendshipState, 'self' | 'blocked'>
  friendshipId: string | null
}

/**
 * Membre bloqué. La RLS masque le profil d'un membre bloqué, y compris à celui qui bloque :
 * seuls l'identifiant et la date sont lisibles.
 */
export type BlockedMember = {
  id: string
  blocked_at: string
  username: string
  display_name: string
  avatar_url: string | null
}

/** Nombre maximal de résultats de recherche de membres. */
export const MEMBER_SEARCH_LIMIT = 20

/*
 * « Coups de pouce » (migration 9) : ce en quoi un membre peut aider les autres.
 * Liste fermée, identique à la contrainte CHECK profiles_help_topics_valid de la base
 * (supabase/migrations/20261211000900_communaute.sql). Ajouter un sujet : migration d'abord.
 */
export const HELP_TOPICS = ['cv', 'lettre', 'entretien', 'demarches', 'informatique', 'permis', 'langues', 'orientation'] as const

export type HelpTopic = (typeof HELP_TOPICS)[number]

/** Nombre maximal de sujets par profil (contrainte CHECK de la base). */
export const HELP_TOPICS_MAX = 5

/** Libellés affichés (pastilles du profil, recherche « Qui peut m'aider ? »). */
export const HELP_TOPIC_LABELS: Record<HelpTopic, string> = {
  cv: 'CV',
  lettre: 'Lettre de motivation',
  entretien: 'Entretien',
  demarches: 'Démarches administratives',
  informatique: 'Informatique',
  permis: 'Permis de conduire',
  langues: 'Langues',
  orientation: 'Orientation',
}

export function isHelpTopic(value: unknown): value is HelpTopic {
  return typeof value === 'string' && (HELP_TOPICS as readonly string[]).includes(value)
}

/** Sujets connus, sans doublon, dans l'ordre de HELP_TOPICS (valeurs inconnues ignorées). */
export function sortHelpTopics(values: readonly unknown[] | null | undefined): HelpTopic[] {
  const wanted = new Set(values ?? [])
  return HELP_TOPICS.filter((topic) => wanted.has(topic))
}

/** « CV, Entretien » (libellés, dans l'ordre de HELP_TOPICS). */
export function formatHelpTopics(values: readonly unknown[] | null | undefined): string {
  return sortHelpTopics(values)
    .map((topic) => HELP_TOPIC_LABELS[topic])
    .join(', ')
}

/** Résultat de « Qui peut m'aider ? » : un membre et les sujets sur lesquels il peut aider. */
export type HelperResult = ProfileSummary & { help_topics: HelpTopic[] }

/** Nombre maximal de résultats de « Qui peut m'aider ? ». */
export const HELPER_SEARCH_LIMIT = 30
