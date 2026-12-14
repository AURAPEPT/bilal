/**
 * « Besoin de parler ? » : lignes d'écoute et numéros d'urgence GRATUITS, pour une personne jeune
 * en France. Uniquement des numéros lus sur le site officiel du service, avec l'adresse et la
 * date de lecture. Si une ligne change, ouvrir la page, vérifier, puis mettre à jour
 * `verifiedAt` (le test src/features/soutien/__tests__/lines.test.ts contrôle la forme).
 *
 * Sources lues le 11 décembre 2026 :
 * - https://3114.fr/ : « Le 3114 est accessible 24h/24 et 7j/7, gratuitement, en France
 *   entière. » ; « Un professionnel du soin, spécifiquement formé à la prévention du suicide,
 *   sera à votre écoute. » ; la page s'adresse aussi à qui veut aider une personne en souffrance.
 * - https://www.filsantejeunes.com/ : « Appelle nous au 0800 235 236 » ; « Service anonyme et
 *   gratuit pour les 12-25 ans tous les jours de 9h à 23h ». Rubriques du site : « Ça va pas »
 *   (mal-être, émotions, violences), « Amour », « Ta santé », « Toi et les autres » (école,
 *   famille, amis), « Sexe ».
 * - https://www.filsantejeunes.com/tchat-individuel : tchat « confidentiel et anonyme »,
 *   « gratuitement ». Ses horaires diffèrent selon l'endroit de la page (9 h-22 h ou 9 h-23 h) :
 *   on n'en affiche aucun pour le tchat.
 * - https://www.service-public.gouv.fr/particuliers/vosdroits/F33954 (fiche « Vérifié le
 *   03 décembre 2026 ») : « Urgence médicale : le 15 (Samu) » ; « Dans tous les cas, vous pouvez
 *   aussi composer le 112 » ; « Tous les appels vers ces numéros sont gratuits et géolocalisés. » ;
 *   31 14 : « Ce numéro est gratuit, accessible 7 jours sur 7 et 24 heures sur 24 » ; 114 :
 *   « Si vous êtes sourd ou malentendant, vous pouvez contacter gratuitement le 114 », par
 *   visio, tchat, SMS ou l'appli « urgence 114 », 24h/24 et 7j/7.
 */

export const SUPPORT_VERIFIED_ON = '2026-12-11'

export type SupportChannel = 'tel' | 'sms'

export type SupportLine = {
  id: string
  /** Nom du service. */
  name: string
  /** Numéro à composer, chiffres seulement. */
  number: string
  /** Numéro tel qu'on l'écrit (« 31 14 », « 0 800 235 236 »). */
  display: string
  /** Pour qui, pour quoi (constaté sur le site officiel). */
  description: string
  /** Horaires, seulement s'ils sont écrits sur la page officielle. */
  hours?: string
  /** Gratuité et anonymat, tels qu'écrits par le service. */
  cost: string
  /** Appel (`tel`) ou SMS (`sms`). */
  channel: SupportChannel
  /** Page officielle lue. */
  source: string
  /** Jour de lecture (AAAA-MM-JJ). */
  verifiedAt: string
}

/** Lignes d'écoute (les plus utiles d'abord). */
export const LISTENING_LINES: readonly SupportLine[] = [
  {
    id: 'fil-sante-jeunes',
    name: 'Fil Santé Jeunes',
    number: '0800235236',
    display: '0 800 235 236',
    description: 'Pour les 12-25 ans : mal-être, émotions, amour, santé, famille, amis…',
    hours: 'Tous les jours, de 9 h à 23 h',
    cost: 'Anonyme et gratuit',
    channel: 'tel',
    source: 'https://www.filsantejeunes.com/',
    verifiedAt: SUPPORT_VERIFIED_ON,
  },
  {
    id: '3114',
    name: '3114, prévention du suicide',
    number: '3114',
    display: '31 14',
    description: 'Si ça va vraiment mal, si tu as des idées noires, ou si tu t’inquiètes pour quelqu’un. Des professionnels formés t’écoutent.',
    hours: '24 h/24, 7 j/7',
    cost: 'Gratuit',
    channel: 'tel',
    source: 'https://3114.fr/',
    verifiedAt: SUPPORT_VERIFIED_ON,
  },
]

/** Numéros d'urgence (danger immédiat). */
export const EMERGENCY_LINES: readonly SupportLine[] = [
  {
    id: 'samu',
    name: 'Samu',
    number: '15',
    display: '15',
    description: 'Urgence médicale.',
    cost: 'Gratuit',
    channel: 'tel',
    source: 'https://www.service-public.gouv.fr/particuliers/vosdroits/F33954',
    verifiedAt: SUPPORT_VERIFIED_ON,
  },
  {
    id: '112',
    name: 'Numéro d’urgence européen',
    number: '112',
    display: '112',
    description: 'Dans tous les cas, tu es orienté·e vers le bon service.',
    cost: 'Gratuit',
    channel: 'tel',
    source: 'https://www.service-public.gouv.fr/particuliers/vosdroits/F33954',
    verifiedAt: SUPPORT_VERIFIED_ON,
  },
  {
    id: '114',
    name: 'Urgence 114',
    number: '114',
    display: '114',
    description: 'Si tu es sourd·e ou malentendant·e : par SMS (aussi en visio, tchat ou avec l’appli « urgence 114 »).',
    hours: '24 h/24, 7 j/7',
    cost: 'Gratuit',
    channel: 'sms',
    source: 'https://www.service-public.gouv.fr/particuliers/vosdroits/F33954',
    verifiedAt: SUPPORT_VERIFIED_ON,
  },
]

/** Tchat de Fil Santé Jeunes (page officielle, ouverte dans le navigateur intégré). */
export const FIL_SANTE_JEUNES_CHAT = {
  url: 'https://www.filsantejeunes.com/tchat-individuel',
  source: 'Fil Santé Jeunes',
  verifiedAt: SUPPORT_VERIFIED_ON,
} as const

export const SUPPORT_LINES: readonly SupportLine[] = [...LISTENING_LINES, ...EMERGENCY_LINES]

const ALLOWED = new Map(SUPPORT_LINES.map((line) => [`${line.channel}:${line.number}`, line]))

/**
 * Adresse `tel:` ou `sms:` d'un numéro de la liste, ou `null` pour tout autre numéro : l'appli
 * ne compose jamais un numéro qui n'a pas été vérifié ici.
 */
export function supportUri(number: string, channel: SupportChannel = 'tel'): string | null {
  const line = ALLOWED.get(`${channel}:${number}`)
  return line ? `${line.channel}:${line.number}` : null
}

/** Ligne de la liste par son identifiant. */
export function supportLineById(id: string): SupportLine | undefined {
  return SUPPORT_LINES.find((line) => line.id === id)
}
