import { isToComplete, site } from '@/config/site'
import { getSiteUrl } from '@/lib/supabase/env'
import { formatDateTimeFr } from './dates'
import { NOTICE_REASON_LABELS, shortReference, type NoticeReason } from './labels'
import { ARCOM_COMPLAINT_URL, PHAROS_URL } from './statement'

/*
 * Textes des e-mails envoyés à l'auteur d'une notice (art. 16 §4 et §5 DSA), en texte brut
 * (src/lib/email/send.ts). Aucune information sur la personne visée ni sur le modérateur.
 */

/** Adresse du point de contact DSA, ou null tant qu'elle vaut « À_COMPLÉTER ». */
export function dsaContactEmail(): string | null {
  const email = site.dsaContact.email
  return isToComplete(email) || !email.includes('@') ? null : email
}

type NoticeSummary = {
  id: string
  reporterName: string | null
  targetUrl: string
  reason: NoticeReason
  createdAt: string
}

/*
 * Le nom saisi dans le formulaire n'est jamais repris dans l'e-mail : n'importe qui peut
 * envoyer une notice avec l'adresse d'un tiers, et un texte libre dans le message ferait du
 * formulaire un relais de spam. L'adresse du contenu, elle, est toujours une URL du site
 * (normalisée par parseSiteContentUrl).
 */
function greeting(): string {
  return 'Bonjour,'
}

function signature(): string {
  return `— L’équipe de modération d’${site.name}\n${getSiteUrl()}`
}

/** Accusé de réception, envoyé sans retard après l'envoi du formulaire /signaler. */
export function noticeAcknowledgementEmail(notice: NoticeSummary): { subject: string; text: string } {
  const ref = shortReference(notice.id)
  const date = formatDateTimeFr(notice.createdAt) ?? ''
  return {
    subject: `${site.name} : signalement reçu (référence ${ref})`,
    text: [
      greeting(),
      '',
      `Nous avons bien reçu ton signalement du ${date} (référence ${ref}).`,
      '',
      `Contenu signalé : ${notice.targetUrl}`,
      `Motif : ${NOTICE_REASON_LABELS[notice.reason]}`,
      '',
      'Il sera examiné par une personne de l’équipe de modération, sans outil automatisé. Tu recevras un e-mail avec la décision prise et les recours possibles.',
      '',
      'Si une personne est en danger immédiat, appelle le 17 ou le 112 (SMS : 114).',
      '',
      signature(),
      '',
      `Tu reçois cet e-mail parce que ton adresse a été indiquée dans le formulaire de signalement d’${site.name}. Elle sert uniquement au suivi de ce signalement.`,
    ].join('\n'),
  }
}

/** Notification de la décision avec les voies de recours (art. 16 §5 DSA). */
export function noticeDecisionEmail(
  notice: NoticeSummary & { decisionNote: string; actioned: boolean },
): { subject: string; text: string } {
  const ref = shortReference(notice.id)
  const date = formatDateTimeFr(notice.createdAt) ?? ''
  const contact = dsaContactEmail()
  return {
    subject: `${site.name} : décision sur ton signalement (référence ${ref})`,
    text: [
      greeting(),
      '',
      `Voici la décision concernant ton signalement du ${date} (référence ${ref}).`,
      '',
      `Contenu signalé : ${notice.targetUrl}`,
      `Motif : ${NOTICE_REASON_LABELS[notice.reason]}`,
      `Décision : ${notice.actioned ? 'une mesure a été prise.' : 'aucune mesure n’a été prise.'}`,
      '',
      notice.decisionNote.trim(),
      '',
      'Cette décision a été prise par une personne de l’équipe de modération, sans outil automatisé.',
      '',
      'Tes recours :',
      contact
        ? `- si tu n’es pas d’accord, écris-nous à ${contact} en indiquant la référence ${ref} ;`
        : `- si tu n’es pas d’accord, écris-nous à l’adresse de contact indiquée dans les mentions légales d’${site.name}, en indiquant la référence ${ref} ;`,
      `- tu peux signaler un contenu illicite sur PHAROS : ${PHAROS_URL} ;`,
      '- tu peux saisir le tribunal compétent ;',
      `- si tu estimes qu’${site.name} ne respecte pas le règlement sur les services numériques, tu peux déposer une plainte auprès de l’Arcom : ${ARCOM_COMPLAINT_URL}`,
      '',
      signature(),
    ].join('\n'),
  }
}
