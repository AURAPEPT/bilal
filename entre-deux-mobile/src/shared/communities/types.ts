/*
 * Généré par scripts/sync-shared.mjs depuis entre-deux-app/src/lib/communities/types.ts.
 * Ne pas modifier à la main : corriger le site, puis relancer `npm run sync:shared`.
 */
/*
 * Types et utilitaires des groupes (communautés) — propriétaire : agent MESSAGES.
 * Isomorphe : importable côté serveur comme client.
 */
import type { Enums } from '../database.types'

export type CommunityRole = Enums<'community_role'>
export type CommunityVisibility = Enums<'community_visibility'>
export type MembershipStatus = Enums<'membership_status'>

/** Groupe tel qu'affiché (carte, en-tête), avec ma situation. */
export type CommunitySummary = {
  id: string
  slug: string
  name: string
  description: string
  visibility: CommunityVisibility
  member_count: number
  created_at: string
  /** Mon adhésion : null (pas membre), 'pending' (demande envoyée) ou 'active'. */
  my_status: MembershipStatus | null
  /** Mon rôle quand mon adhésion est active. */
  my_role: CommunityRole | null
}

export type CommunityPerson = {
  id: string
  username: string
  display_name: string
  avatar_url: string | null
}

/** Membre (ou demande) d'un groupe. `profile` null : compte supprimé ou masqué. */
export type CommunityMemberView = {
  user_id: string
  role: CommunityRole
  status: MembershipStatus
  created_at: string
  profile: CommunityPerson | null
}

export type CommunityMembersPage = { members: CommunityMemberView[]; hasMore: boolean }

/** Adresse d'un groupe : 3 à 40 caractères, minuscules, chiffres ou tirets (contrainte SQL). */
export const COMMUNITY_SLUG_PATTERN = /^[a-z0-9-]{3,40}$/
export const COMMUNITY_SLUG_MIN = 3
export const COMMUNITY_SLUG_MAX = 40

export const MEMBERS_PAGE_SIZE = 30
export const MEMBERS_PAGE_MAX = 60
export const DISCOVER_PAGE_SIZE = 24
export const MY_COMMUNITIES_MAX = 100

export const VISIBILITY_LABELS: Record<CommunityVisibility, string> = {
  public: 'Public',
  private: 'Privé',
}

export const VISIBILITY_HINTS: Record<CommunityVisibility, string> = {
  public: 'Tout le monde peut voir les posts et rejoindre le groupe.',
  private: 'Seuls les membres voient les posts. Les admins acceptent chaque demande.',
}

export const ROLE_LABELS: Record<CommunityRole, string> = {
  owner: 'Propriétaire',
  admin: 'Admin',
  member: 'Membre',
}

/** « Prépa entretiens Lyon ! » → « prepa-entretiens-lyon ». */
export function slugify(name: string): string {
  return name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, COMMUNITY_SLUG_MAX)
    .replace(/-+$/g, '')
}

export function membersLabel(count: number): string {
  return `${count.toLocaleString('fr-FR')} membre${count > 1 ? 's' : ''}`
}

/** Peut voir le contenu (posts, membres) : groupe public ou membre actif. */
export function canViewCommunity(community: Pick<CommunitySummary, 'visibility' | 'my_status'>): boolean {
  return community.visibility === 'public' || community.my_status === 'active'
}

/** Owner ou admin actif. */
export function canManageCommunity(community: Pick<CommunitySummary, 'my_status' | 'my_role'>): boolean {
  return community.my_status === 'active' && (community.my_role === 'owner' || community.my_role === 'admin')
}
