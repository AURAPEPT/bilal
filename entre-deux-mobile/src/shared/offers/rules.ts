/*
 * Généré par scripts/sync-shared.mjs depuis entre-deux-app/src/lib/offers/rules.ts.
 * Ne pas modifier à la main : corriger le site, puis relancer `npm run sync:shared`.
 */
/**
 * Règles et textes des bons plans taff — ENDROIT UNIQUE (propriétaire : agent FIL).
 *
 * Textes repris de docs/CONFORMITE.md §0 D2 (validés par le coordinateur). Pour les faire
 * évoluer, modifier ce fichier : le formulaire (/taff/nouveau), la Server Action
 * createOffer, la liste /taff et le détail /taff/[id] l'utilisent.
 *
 * Bases : code du travail L5331-1 à L5331-6 (offres datées, exactes, en français, sans
 * limite d'âge), L5332-1 à L5332-5 (identité de l'employeur, intérim), L5321-3 (gratuité),
 * L1142-1 (sexe) ; code pénal 225-1 à 225-4 (discriminations).
 *
 * Aucun blocage automatique sur le contenu (un filtrage automatique serait un outil de
 * modération à déclarer dans les CGU, art. 14 DSA) : seulement des avertissements non
 * bloquants pendant la saisie. Isomorphe (serveur et navigateur), sans dépendance.
 */

/** Case à cocher obligatoire (non pré-cochée, validée côté serveur, non stockée). */
export const OFFER_CERTIFICATION_LABEL =
  'Je certifie que cette offre est réelle et exacte, qu’elle est gratuite pour les candidat·es et qu’elle ne contient aucun critère discriminatoire (âge, sexe, origine, situation de famille, handicap…).'

export const OFFER_CERTIFICATION_ERROR = 'Coche la case pour certifier ton offre avant de la publier.'

/** Encart permanent au-dessus du formulaire (+ lien vers les CGU). */
export const OFFER_RULES_NOTICE =
  'Une offre doit être réelle et à jour, indiquer l’employeur, être en français, ne fixer ni limite d’âge ni critère discriminatoire, et rester gratuite pour les candidats (aucun frais, kit, formation payante). Les offres qui ne respectent pas ces règles sont retirées.'

export const OFFER_RULES_LINK = { href: '/cgu#offres', label: 'Lire les règles des offres dans les CGU' } as const

/** Encart sécurité sur /taff et le détail d'une offre (+ bouton Signaler, motif arnaque). */
export const OFFER_SAFETY_NOTICE = {
  title: 'Arnaques : une vraie offre ne demande jamais d’argent ni tes codes bancaires',
  text: 'Un vrai employeur ne te demandera jamais d’argent. Ne donne ni copie de pièce d’identité ni coordonnées bancaires avant d’avoir rencontré l’employeur ou signé un contrat. Un doute ? Signale l’offre.',
} as const

/** Libellés et aides des champs (D2). */
export const OFFER_FIELD_TEXT = {
  contract: { label: 'Type de contrat', placeholder: 'Choisis un contrat' },
  title: { label: 'Intitulé du poste', hint: 'En français. Ex. : Préparateur·rice de commandes' },
  company: {
    label: 'Employeur',
    interimLabel: 'Agence d’intérim',
    hint: 'Le nom de l’entreprise qui recrute (ou de l’agence d’intérim).',
  },
  city: { label: 'Ville du poste', placeholder: 'Ex. Lyon' },
  salary: { label: 'Salaire', hint: 'Exact s’il est indiqué.', placeholder: 'Ex. 11,88 €/h brut' },
  description: { label: 'Description', placeholder: 'Missions, horaires, conditions…', hint: 'En français, sans critère d’âge, de sexe ou d’origine.' },
  url: { label: 'Lien vers l’offre d’origine', hint: 'Adresse sécurisée en https://, recommandé si tu relaies une offre.' },
  contact: {
    label: 'Comment postuler',
    hint: 'Lien ou e-mail de l’employeur. Jamais de numéro de téléphone d’une autre personne.',
  },
  duration: { label: 'Durée de publication' },
} as const

/** Affichage de l'employeur (intérim : mention « entreprise de travail temporaire », L5332-3). */
export function offerEmployerLabel(company: string | null, contract: string): string | null {
  if (!company) return null
  return contract === 'interim' ? `${company} · entreprise de travail temporaire` : company
}

/** « L'offre disparaît automatiquement le {date}. » */
export function offerExpiryText(formattedDate: string): string {
  return `L’offre disparaît automatiquement le ${formattedDate}.`
}

/** Durées de publication proposées (jours) ; la base accepte jusqu'à 90 jours. */
export const OFFER_DURATION_OPTIONS = [7, 14, 30, 60, 90] as const
export type OfferDuration = (typeof OFFER_DURATION_OPTIONS)[number]
export const OFFER_DEFAULT_DURATION: OfferDuration = 30

/** Motif « mot entier » compatible avec les lettres accentuées (\\b ne les gère pas). */
function words(source: string): RegExp {
  return new RegExp(`(?<![\\p{L}\\p{N}_])(?:${source})(?![\\p{L}\\p{N}_])`, 'iu')
}

/** Formulations qui méritent une relecture (avertissement, ne bloquent pas). */
const WARNING_PATTERNS: ReadonlyArray<{ pattern: RegExp; message: string }> = [
  {
    pattern: words(
      'western\\s*union|money\\s*gram|mandats?\\s*cash|transcash|(?:coupons?|recharges?|tickets?)\\s*pcs|neosurf|paysafe\\s*card|cartes?\\s*cadeaux?',
    ),
    message:
      'Ton offre mentionne un moyen de paiement très utilisé dans les arnaques (mandat cash, coupons PCS, cartes cadeaux…). Une vraie offre ne demande jamais d’argent.',
  },
  {
    pattern: words(
      'frais(?:\\s+(?:de\\s+)?(?:dossier|d[’\']?inscription|formation))?|caution|kit|payer|paiement|virement|versement',
    ),
    message:
      'Ton offre parle d’argent à verser : une offre ne peut rien faire payer aux candidat·es. Vérifie ta formulation.',
  },
  {
    pattern: words(
      '(?:moins|plus)\\s+de\\s+\\d{2}\\s*ans|\\d{2}\\s*ans\\s*(?:max|maximum|minimum|mini)|[âa]g[ée]e?s?\\s+de\\s+\\d{2}\\s*(?:à|a|-)\\s*\\d{2}\\s*ans',
    ),
    message:
      'Ton offre mentionne une limite d’âge : c’est interdit, sauf si la loi l’impose (apprentissage, par exemple). Dans ce cas, précise-le.',
  },
  {
    pattern: words(
      '(?:hommes?|femmes?|filles?|garçons?)\\s+(?:uniquement|seulement|exclusivement)|jeunes?\\s+(?:hommes?|femmes?|filles?)',
    ),
    message: 'Ton offre semble viser un sexe en particulier : une offre doit être ouverte à toutes et tous.',
  },
  {
    pattern: words(
      'nationalit[ée]|origines?\\s+(?:fran[cç]aise|europ[ée]enne|[ée]trang[èe]re|ethnique)|religion|sans\\s+handicap|bonne\\s+pr[ée]sentation|physique\\s+agr[ée]able',
    ),
    message:
      'Ton offre mentionne un critère qui peut être discriminatoire (origine, religion, handicap, apparence…). Retire-le si le poste ne l’exige pas légalement.',
  },
  {
    pattern: words(
      'rib|iban|num[ée]ro\\s+de\\s+s[ée]cu(?:rit[ée]\\s+sociale)?|code\\s+(?:confidentiel|bancaire|de\\s+la\\s+carte)|cvv|cryptogramme',
    ),
    message:
      'Ton offre demande des données sensibles (RIB, sécurité sociale, codes…) : ne les demande jamais avant un entretien.',
  },
]

export type OfferTextFields = {
  title?: string | null
  company?: string | null
  description?: string | null
  contact?: string | null
  salary?: string | null
}

function joinFields(fields: OfferTextFields): string {
  return [fields.title, fields.company, fields.description, fields.contact, fields.salary]
    .filter((v): v is string => typeof v === 'string' && v.length > 0)
    .join('\n')
}

/** Avertissements non bloquants (affichés pendant la saisie). */
export function findOfferWarnings(fields: OfferTextFields): string[] {
  const text = joinFields(fields)
  if (!text) return []
  return WARNING_PATTERNS.filter(({ pattern }) => pattern.test(text)).map(({ message }) => message)
}

/** URL https stricte (même règle que la contrainte job_offers_url_https), ou null. */
export function normalizeOfferUrl(raw: string): string | null {
  const value = raw.trim()
  if (!value) return null
  if (!/^https:\/\/[^\s/?#@]+\.[^\s/?#@]+([/?#][^\s]*)?$/i.test(value)) return null
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.username || url.password) return null
    return value
  } catch {
    return null
  }
}

/** Domaine lisible d'un lien (« indeed.fr »), ou null. */
export function offerDomain(url: string | null): string | null {
  if (!url) return null
  try {
    const { protocol, hostname } = new URL(url)
    if (protocol !== 'https:') return null
    return hostname.replace(/^www\./i, '')
  } catch {
    return null
  }
}
