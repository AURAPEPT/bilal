/**
 * Modèles de messages copiables (Mon suivi) : relance après une candidature, remerciement après
 * un entretien. Les crochets sont à remplacer ; quand une candidature est connue, l'entreprise,
 * le poste et la date d'envoi sont déjà remplis.
 */
import { formatDayLong, type LocalDate } from './dates'

export type MessageTemplateId = 'relance' | 'remerciement'

export type MessageTemplate = {
  id: MessageTemplateId
  title: string
  /** Quand l'utiliser. */
  when: string
  body: string
}

export const MESSAGE_TEMPLATES: readonly MessageTemplate[] = [
  {
    id: 'relance',
    title: 'Relance après une candidature',
    when: 'Une semaine environ après l’envoi, sans réponse.',
    body: [
      'Objet : Ma candidature au poste de [poste]',
      '',
      'Bonjour,',
      '',
      'Je me permets de revenir vers vous au sujet de ma candidature au poste de [poste], envoyée le [date d’envoi].',
      'Ce poste m’intéresse toujours beaucoup et je serais ravi·e d’échanger avec vous, au moment qui vous conviendra.',
      '',
      'Pourriez-vous me dire où en est le recrutement ?',
      '',
      'Je vous remercie par avance pour votre retour.',
      '',
      'Bien cordialement,',
      '[Prénom Nom]',
      '[Téléphone]',
    ].join('\n'),
  },
  {
    id: 'remerciement',
    title: 'Remerciement après un entretien',
    when: 'Le jour même ou le lendemain de l’entretien.',
    body: [
      'Objet : Merci pour notre entretien',
      '',
      'Bonjour [Madame / Monsieur Nom],',
      '',
      'Je vous remercie pour le temps que vous m’avez accordé lors de notre entretien pour le poste de [poste].',
      'Nos échanges m’ont permis de mieux comprendre les missions et l’équipe, et ils ont renforcé mon envie de rejoindre [entreprise].',
      '',
      'Je reste à votre disposition pour toute information complémentaire.',
      '',
      'Bien cordialement,',
      '[Prénom Nom]',
    ].join('\n'),
  },
]

export type TemplateValues = { company?: string | null; title?: string | null; sentOn?: LocalDate | null }

/** Remplit les crochets connus (entreprise, poste, date d'envoi) ; les autres restent à compléter. */
export function fillTemplate(body: string, values: TemplateValues = {}): string {
  let text = body
  if (values.title?.trim()) text = text.replaceAll('[poste]', values.title.trim())
  if (values.company?.trim()) text = text.replaceAll('[entreprise]', values.company.trim())
  if (values.sentOn) text = text.replaceAll('[date d’envoi]', formatDayLong(values.sentOn))
  return text
}

export function templateById(id: MessageTemplateId): MessageTemplate {
  const template = MESSAGE_TEMPLATES.find((item) => item.id === id)
  if (!template) throw new Error(`Modèle inconnu : ${id}`)
  return template
}
