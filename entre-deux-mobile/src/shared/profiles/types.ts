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
