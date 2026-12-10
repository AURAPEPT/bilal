/*
 * Généré par scripts/sync-shared.mjs depuis entre-deux-app/src/lib/moderation/labels.ts.
 * Ne pas modifier à la main : corriger le site, puis relancer `npm run sync:shared`.
 */
import { MIN_SIGNUP_AGE } from '../config/policy'
import type { Enums } from '../database.types'

/*
 * Libellés de la modération (propriétaire : agent MODÉRATION). Isomorphe (serveur et client).
 * Les libellés des motifs de signalement in-app restent ceux de FIL (REPORT_REASONS, composant
 * client) : côté serveur, passer par <ReasonText> (src/components/admin/reason-text.tsx).
 */

export type NoticeReason = Enums<'notice_reason'>
export type ReportReason = Enums<'report_reason'>
export type ReportTarget = Enums<'report_target'>
export type ModerationActionType = Enums<'moderation_action_type'>
export type GroundType = Enums<'moderation_ground_type'>
export type ReportStatus = Enums<'report_status'>

/** Motifs du formulaire /signaler, textes de docs/CONFORMITE.md D3 (ordre du formulaire = ordre de l'enum). */
export const NOTICE_REASON_LABELS: Record<NoticeReason, string> = {
  terrorisme: 'Terrorisme ou apologie du terrorisme',
  abus_sexuel_mineur: 'Abus sexuel sur mineur',
  haine: 'Haine, discrimination',
  harcelement: 'Harcèlement, menaces',
  arnaque: 'Arnaque, fausse offre d’emploi',
  vie_privee: 'Atteinte à la vie privée, photo intime ou diffusée sans accord',
  usurpation: 'Usurpation d’identité',
  produits_illicites: 'Vente de produits illicites',
  droit_auteur: 'Atteinte au droit d’auteur',
  moins_de_15_ans: `Personne de moins de ${MIN_SIGNUP_AGE} ans`,
  autre: 'Autre contenu illégal',
}

/** Nom du champ « pot de miel » du formulaire /signaler (invisible ; un humain le laisse vide). */
export const NOTICE_HONEYPOT_FIELD = 'complement_adresse'

/** Seul motif qui dispense de nom et d'e-mail (art. 16 §2 c DSA ; contrainte public_notices_contact_required). */
export const ANONYMOUS_NOTICE_REASON: NoticeReason = 'abus_sexuel_mineur'

/**
 * Motifs graves, traités en tête de file (rang : plus petit = plus urgent).
 * Communs aux signalements des membres (report_reason) et aux notices (notice_reason).
 */
const GRAVE_RANK: Partial<Record<ReportReason | NoticeReason, number>> = {
  terrorisme: 0,
  abus_sexuel_mineur: 1,
  moins_de_15_ans: 2,
}

/** Rang de priorité d'un motif (0 = le plus urgent ; 99 = ordinaire). */
export function reasonPriority(reason: ReportReason | NoticeReason): number {
  return GRAVE_RANK[reason] ?? 99
}

export function isGraveReason(reason: ReportReason | NoticeReason): boolean {
  return reason in GRAVE_RANK
}

/** Motifs qui imposent d'informer promptement les autorités (LCEN art. 6, DSA art. 18) : rappel affiché. */
export const AUTHORITIES_REMINDER_REASONS: ReadonlySet<ReportReason | NoticeReason> = new Set([
  'terrorisme',
  'abus_sexuel_mineur',
  'haine',
  'harcelement',
])

/** Catégorie de décision (report_reason) correspondant au motif d'une notice. */
export function noticeReasonToCategory(reason: NoticeReason): ReportReason {
  switch (reason) {
    case 'produits_illicites':
    case 'droit_auteur':
      return 'autre'
    default:
      return reason
  }
}

/** Libellés courts des décisions (back-office). */
export const ACTION_LABELS: Record<ModerationActionType, string> = {
  content_removed: 'Contenu retiré',
  account_suspended: 'Compte suspendu',
  warning: 'Avertissement',
  report_dismissed: 'Classé sans suite',
  suspension_lifted: 'Suspension levée',
}

/** Libellés des décisions vues par la personne concernée (/moderation). */
export const MEMBER_ACTION_LABELS: Record<ModerationActionType, string> = {
  content_removed: 'Retrait d’un contenu',
  account_suspended: 'Suspension du compte',
  warning: 'Avertissement',
  report_dismissed: 'Signalement classé sans suite',
  suspension_lifted: 'Levée de la suspension',
}

/** Type de contenu (badges). */
export const TARGET_LABELS: Record<ReportTarget, string> = {
  post: 'Post',
  comment: 'Commentaire',
  message: 'Message privé',
  profile: 'Profil',
  offer: 'Offre d’emploi',
  community: 'Groupe',
}

/** Nom commun (dans une phrase) : « post publié le… ». */
export const TARGET_NOUNS: Record<ReportTarget, string> = {
  post: 'post',
  comment: 'commentaire',
  message: 'message',
  profile: 'profil',
  offer: 'offre d’emploi',
  community: 'groupe',
}

export const GROUND_LABELS: Record<GroundType, string> = {
  illegal: 'Contenu illicite',
  terms: 'Règles d’Entre-Deux',
}

/** Statut d'un signalement vu par la personne qui l'a envoyé. */
export const REPORT_STATUS_LABELS: Record<ReportStatus, string> = {
  open: 'En cours d’examen',
  actioned: 'Mesure prise',
  dismissed: 'Classé sans suite',
}

/** Statut d'une notice publique (back-office). */
export const NOTICE_STATUS_LABELS: Record<ReportStatus, string> = {
  open: 'À traiter',
  actioned: 'Suite donnée',
  dismissed: 'Sans suite',
}

/** Référence courte affichée aux personnes (8 premiers caractères de l'identifiant, « 1A2B-3C4D »). */
export function shortReference(id: string): string {
  const hex = id.replace(/-/g, '').slice(0, 8).toUpperCase()
  return `${hex.slice(0, 4)}-${hex.slice(4, 8)}`
}

/** Valide une référence courte saisie ou reçue dans une URL (« 1A2B-3C4D » ou « 1a2b3c4d »). */
export function parseShortReference(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const hex = value.trim().replace(/-/g, '').toUpperCase()
  return /^[0-9A-F]{8}$/.test(hex) ? `${hex.slice(0, 4)}-${hex.slice(4, 8)}` : null
}
