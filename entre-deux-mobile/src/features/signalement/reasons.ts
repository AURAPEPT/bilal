/**
 * Motifs de signalement et désignations des contenus, repris du site
 * (src/components/report/report-dialog.tsx : `REPORT_REASONS`, `TARGET_NOUNS`). Ce fichier du site
 * est un composant client, pas un module isomorphe : on recopie la donnée ici.
 * L'ordre des motifs suit l'enum `report_reason` (ordre du formulaire du site).
 * Propriétaire : MOBILE-FIL.
 */
import { MIN_SIGNUP_AGE } from '@/shared/config/policy'
import { Constants, type Enums } from '@/shared/database.types'

export type ReportReason = Enums<'report_reason'>
export type ReportTargetType = Enums<'report_target'>

export const REPORT_REASON_ORDER: readonly ReportReason[] = Constants.public.Enums.report_reason
export const REPORT_TARGET_TYPES: readonly ReportTargetType[] = Constants.public.Enums.report_target

export const REPORT_REASONS: Record<ReportReason, { label: string; hint: string }> = {
  spam: { label: 'Spam ou pub', hint: 'Messages répétés, pub non sollicitée, liens douteux' },
  arnaque: { label: 'Arnaque ou fausse offre', hint: 'Demande d’argent, de codes bancaires, offre trop belle pour être vraie' },
  harcelement: { label: 'Harcèlement ou intimidation', hint: 'Insultes, menaces, acharnement contre une personne' },
  haine: { label: 'Haine ou discrimination', hint: 'Propos racistes, sexistes, homophobes, validistes…' },
  contenu_choquant: { label: 'Contenu choquant', hint: 'Violence, contenu sexuel, contenu dangereux' },
  moins_de_15_ans: {
    label: `Personne de moins de ${MIN_SIGNUP_AGE} ans`,
    hint: `Ce compte semble appartenir à quelqu’un de moins de ${MIN_SIGNUP_AGE} ans`,
  },
  terrorisme: {
    label: 'Terrorisme ou apologie du terrorisme',
    hint: 'Appel à la violence, propagande ou soutien à un attentat',
  },
  abus_sexuel_mineur: {
    label: 'Abus sexuel sur mineur',
    hint: 'Contenu sexuel impliquant un·e mineur·e. Ne le partage pas et n’en fais pas de capture',
  },
  vie_privee: {
    label: 'Atteinte à la vie privée',
    hint: 'Photo intime, adresse, numéro ou infos perso publiées sans accord',
  },
  usurpation: { label: 'Usurpation d’identité', hint: 'Quelqu’un se fait passer pour une autre personne' },
  autre: { label: 'Autre chose', hint: 'Explique-nous en quelques mots ci-dessous' },
}

/** Ce qui est signalé, pour les titres (« Signaler ce post »). */
export const TARGET_NOUNS: Record<ReportTargetType, string> = {
  post: 'ce post',
  comment: 'ce commentaire',
  message: 'ce message',
  profile: 'ce profil',
  offer: 'cette offre',
  community: 'ce groupe',
}

export function isReportTargetType(value: unknown): value is ReportTargetType {
  return typeof value === 'string' && (REPORT_TARGET_TYPES as readonly string[]).includes(value)
}

export function isReportReason(value: unknown): value is ReportReason {
  return typeof value === 'string' && (REPORT_REASON_ORDER as readonly string[]).includes(value)
}
