import { LIMITS } from '@/config/policy'
import { describeSuspensionEnd, formatDayFr, isPermanentSuspension } from './dates'
import type { GroundType, NoticeReason, ReportReason, ReportTarget } from './labels'

/*
 * Exposé des motifs (art. 17 DSA) généré depuis le modèle de docs/CONFORMITE.md D3, puis relu
 * (et modifiable) par le modérateur avant envoi. Isomorphe : construit dans le formulaire,
 * revalidé (longueur) par la Server Action. Jamais d'identité du modérateur ni du signaleur.
 */

export const ARCOM_COMPLAINT_URL = 'https://www.arcom.fr/alertez-nous'
export const PHAROS_URL = 'https://www.internet-signalement.gouv.fr'

/** Longueurs des champs du formulaire de décision (somme + gabarit ≤ 2000, LIMITS.moderationStatement). */
export const DECISION_LIMITS = {
  facts: 500,
  explanation: 400,
  groundReference: 300,
  excerpt: 160,
  authoritiesNote: 300,
  decisionNote: 2000,
  statement: LIMITS.moderationStatement,
} as const

/** Mesure choisie dans le formulaire (la combinaison crée deux décisions). */
export type DecisionMeasure = 'report_dismissed' | 'warning' | 'content_removed' | 'account_suspended' | 'removed_and_suspended'

export const MEASURE_LABELS: Record<DecisionMeasure, string> = {
  report_dismissed: 'Classer sans suite',
  warning: 'Avertir',
  content_removed: 'Retirer le contenu',
  account_suspended: 'Suspendre le compte',
  removed_and_suspended: 'Retirer le contenu et suspendre le compte',
}

export function measureRemoves(measure: DecisionMeasure): boolean {
  return measure === 'content_removed' || measure === 'removed_and_suspended'
}
export function measureSuspends(measure: DecisionMeasure): boolean {
  return measure === 'account_suspended' || measure === 'removed_and_suspended'
}

/* -------------------------------------------------------------------------- */
/* Modèles de motifs (pré-remplis, modifiables, à vérifier au cas par cas)    */
/* -------------------------------------------------------------------------- */

type GroundTemplate = { reference: string; explanation: string }
export type DecisionTemplate = {
  /** Fondement proposé par défaut. */
  ground: GroundType
  terms: GroundTemplate
  /** Texte de loi suggéré : à vérifier avant chaque décision (aucune valeur juridique garantie). */
  illegal: GroundTemplate
  facts: string
}

const RULES = 'Règles de la communauté'

export const DECISION_TEMPLATES: Record<ReportReason | Extract<NoticeReason, 'produits_illicites' | 'droit_auteur'>, DecisionTemplate> = {
  spam: {
    ground: 'terms',
    terms: {
      reference: `${RULES}, rubrique « Pas de spam »`,
      explanation: 'les messages répétés, la publicité non sollicitée et les liens douteux sont interdits sur Entre-Deux',
    },
    illegal: { reference: '', explanation: '' },
    facts: 'Ce contenu est un message publicitaire ou répétitif, publié sans rapport avec les échanges',
  },
  arnaque: {
    ground: 'terms',
    terms: {
      reference: `${RULES}, rubrique « Pas d’arnaque à l’emploi »`,
      explanation: 'les arnaques et les fausses offres d’emploi (demande d’argent, de codes ou de données bancaires) sont interdites',
    },
    illegal: {
      reference: 'article 313-1 du code pénal (escroquerie)',
      explanation: 'le contenu cherche à obtenir de l’argent ou des données par une tromperie',
    },
    facts: 'Ce contenu présente les signes d’une arnaque : ',
  },
  harcelement: {
    ground: 'terms',
    terms: {
      reference: `${RULES}, rubrique « Respecte les autres »`,
      explanation: 'les insultes, les menaces et l’acharnement contre une personne sont interdits',
    },
    illegal: {
      reference: 'article 222-33-2-2 du code pénal (harcèlement moral)',
      explanation: 'le contenu s’inscrit dans des propos répétés qui dégradent les conditions de vie d’une personne',
    },
    facts: 'Ce contenu contient des propos insultants ou menaçants visant une personne : ',
  },
  haine: {
    ground: 'terms',
    terms: {
      reference: `${RULES}, rubrique « Zéro haine, zéro discrimination »`,
      explanation: 'les propos haineux ou discriminatoires sont interdits',
    },
    illegal: {
      reference: 'article 24 de la loi du 29 juillet 1881 sur la liberté de la presse (provocation à la haine ou à la violence)',
      explanation: 'le contenu incite à la haine ou à la violence contre des personnes en raison de leur origine, religion, sexe, orientation sexuelle ou handicap',
    },
    facts: 'Ce contenu contient des propos haineux visant des personnes en raison de ',
  },
  contenu_choquant: {
    ground: 'terms',
    terms: {
      reference: 'CGU, article « Règles de publication »',
      explanation: 'les contenus violents, sexuels ou dangereux sont interdits, d’autant que le service est ouvert dès 15 ans',
    },
    illegal: {
      reference: 'article 227-24 du code pénal (message violent ou pornographique susceptible d’être vu par un mineur)',
      explanation: 'le contenu est violent ou pornographique et peut être vu par des mineurs',
    },
    facts: 'Ce contenu montre ',
  },
  moins_de_15_ans: {
    ground: 'terms',
    terms: {
      reference: 'CGU, article « Accès et âge minimum »',
      explanation: 'Entre-Deux est réservé aux personnes de 15 ans et plus',
    },
    illegal: { reference: '', explanation: '' },
    facts: 'Les éléments du compte indiquent que la personne a moins de 15 ans : ',
  },
  terrorisme: {
    ground: 'illegal',
    terms: { reference: `${RULES}, rubrique « Rien d’illégal »`, explanation: 'les contenus illégaux sont interdits' },
    illegal: {
      reference: 'article 421-2-5 du code pénal (provocation directe à des actes de terrorisme et apologie du terrorisme)',
      explanation: 'le contenu provoque à des actes de terrorisme ou en fait publiquement l’apologie',
    },
    facts: 'Ce contenu ',
  },
  abus_sexuel_mineur: {
    ground: 'illegal',
    terms: { reference: `${RULES}, rubrique « On protège les plus jeunes »`, explanation: 'tout contenu sexuel impliquant un·e mineur·e est interdit' },
    illegal: {
      reference: 'article 227-23 du code pénal (images ou représentations pornographiques de mineurs)',
      explanation: 'le contenu présente un caractère sexuel et implique un·e mineur·e',
    },
    facts: 'Ce contenu présente un caractère sexuel impliquant un·e mineur·e',
  },
  vie_privee: {
    ground: 'terms',
    terms: {
      reference: `${RULES}, rubrique « Respecte la vie privée »`,
      explanation: 'publier des photos, coordonnées ou informations personnelles d’une personne sans son accord est interdit',
    },
    illegal: {
      reference: 'article 226-1 du code pénal (atteinte à l’intimité de la vie privée)',
      explanation: 'le contenu diffuse sans son accord des images ou informations relevant de la vie privée d’une personne',
    },
    facts: 'Ce contenu diffuse sans son accord ',
  },
  usurpation: {
    ground: 'terms',
    terms: {
      reference: `${RULES}, rubrique « Sois toi-même »`,
      explanation: 'se faire passer pour une autre personne est interdit',
    },
    illegal: {
      reference: 'article 226-4-1 du code pénal (usurpation d’identité)',
      explanation: 'le compte utilise l’identité d’une autre personne pour lui nuire ou tromper les autres',
    },
    facts: 'Ce compte se fait passer pour ',
  },
  autre: {
    ground: 'terms',
    terms: { reference: 'CGU, article « Règles de publication »', explanation: '' },
    illegal: { reference: '', explanation: '' },
    facts: '',
  },
  produits_illicites: {
    ground: 'illegal',
    terms: { reference: `${RULES}, rubrique « Rien d’illégal »`, explanation: 'la vente de produits illicites est interdite' },
    illegal: { reference: '', explanation: 'le contenu propose la vente d’un produit dont le commerce est interdit' },
    facts: 'Ce contenu propose la vente de ',
  },
  droit_auteur: {
    ground: 'illegal',
    terms: { reference: `${RULES}, rubrique « Rien d’illégal »`, explanation: 'publier l’œuvre d’autrui sans autorisation est interdit' },
    illegal: {
      reference: 'article L335-2 du code de la propriété intellectuelle (contrefaçon)',
      explanation: 'le contenu reproduit une œuvre protégée sans l’autorisation de son auteur',
    },
    facts: 'Ce contenu reproduit sans autorisation ',
  },
}

/** Modèle pour une catégorie (report_reason) ou un motif de notice. */
export function decisionTemplate(reason: ReportReason | NoticeReason): DecisionTemplate {
  return DECISION_TEMPLATES[reason]
}

/* -------------------------------------------------------------------------- */
/* Construction de l'exposé                                                    */
/* -------------------------------------------------------------------------- */

export type StatementTarget = {
  type: ReportTarget
  createdAt: string | null
  excerpt: string | null
  username?: string | null
}

export type StatementInput = {
  measure: Exclude<DecisionMeasure, 'report_dismissed'>
  /** ISO de fin de suspension (mesures avec suspension). */
  suspendedUntil?: string | null
  /** « 7 jours » (suspension datée prédéfinie), sinon null. */
  durationLabel?: string | null
  target: StatementTarget
  facts: string
  /** La décision fait suite à un signalement (membre ou notice) ou à une vérification de l'équipe. */
  origin: 'report' | 'team'
  groundType: GroundType
  groundReference: string
  groundExplanation: string
  /** Adresse du point de contact (site.dsaContact.email), ou null si elle n'est pas encore renseignée. */
  contactEmail: string | null
}

function sentence(value: string): string {
  const text = value.replace(/\s+/g, ' ').trim().replace(/[\s,;:—–-]+$/, '')
  if (!text) return ''
  return /[.!?…»)]$/.test(text) ? text : `${text}.`
}

function clause(value: string): string {
  return value.replace(/\s+/g, ' ').trim().replace(/[.\s]+$/, '')
}

const PUBLISHED: Record<ReportTarget, string> = {
  post: 'post publié le',
  comment: 'commentaire publié le',
  message: 'message envoyé le',
  profile: 'profil créé le',
  offer: 'offre d’emploi publiée le',
  community: 'groupe créé le',
}

function decisionLine(input: StatementInput): string {
  const until = input.suspendedUntil ?? null
  const suspension = isPermanentSuspension(until)
    ? 'suspension définitive du compte'
    : `suspension du compte ${describeSuspensionEnd(until)}`
  const removal =
    input.target.type === 'profile'
      ? 'retrait du contenu du profil (nom affiché, photo, bio, métier recherché et ville réinitialisés)'
      : input.target.type === 'community'
        ? 'retrait du groupe (suppression du groupe et de ses publications)'
        : 'retrait du contenu'
  switch (input.measure) {
    case 'content_removed':
      return removal
    case 'warning':
      return 'avertissement'
    case 'account_suspended':
      return suspension
    case 'removed_and_suspended':
      return `${removal} et ${suspension}`
  }
}

function scopeLine(input: StatementInput): string {
  if (input.measure === 'warning') {
    return 'Portée : tout le service Entre-Deux. Aucune restriction n’est appliquée à ton compte pour l’instant ; un nouveau manquement pourrait entraîner le retrait de contenus ou la suspension du compte.'
  }
  if (input.measure === 'content_removed') return 'Portée : tout le service Entre-Deux.'
  if (isPermanentSuspension(input.suspendedUntil)) {
    return 'Portée : tout le service Entre-Deux, sans limite de durée. Tu peux toujours te connecter, lire cette décision, télécharger tes données ou supprimer ton compte, mais plus publier.'
  }
  const duration = input.durationLabel ? `, pendant ${input.durationLabel}` : ''
  return `Portée : tout le service Entre-Deux${duration}. Tu peux toujours te connecter, lire cette décision et télécharger tes données, mais plus publier.`
}

function contentLine(target: StatementTarget, excerptMax: number): string {
  const date = formatDayFr(target.createdAt)
  const head = date ? `${PUBLISHED[target.type]} ${date}` : (PUBLISHED[target.type].split(' ')[0] ?? 'contenu')
  let excerpt = target.excerpt?.replace(/\s+/g, ' ').trim() ?? ''
  if (excerpt.length > excerptMax) excerpt = `${excerpt.slice(0, Math.max(1, excerptMax - 1)).trimEnd()}…`
  const quoted = excerpt ? ` — « ${excerpt} »` : target.type === 'post' || target.type === 'message' ? ' — (photo ou vidéo, sans texte)' : ''
  const who = target.type === 'profile' && target.username ? ` (@${target.username})` : ''
  return `Contenu concerné : ${head}${who}${quoted}.`
}

export function recourseLine(contactEmail: string | null): string {
  const contact = contactEmail
    ? `en écrivant à ${contactEmail}`
    : 'en écrivant à l’adresse de contact indiquée dans les mentions légales d’Entre-Deux'
  return (
    `Tes recours : tu peux demander un réexamen en répondant à cette décision ou ${contact} dans les 6 mois ; ` +
    'tu peux saisir le tribunal compétent ; et si tu estimes qu’Entre-Deux ne respecte pas le règlement sur les ' +
    `services numériques, déposer une plainte auprès de l’Arcom : ${ARCOM_COMPLAINT_URL}`
  )
}

/** Exposé des motifs (≤ 2000 caractères) selon le modèle D3. L'extrait est raccourci si besoin. */
export function buildStatement(input: StatementInput): string {
  const reference = clause(input.groundReference) || '(texte ou règle à préciser)'
  const explanation = clause(input.groundExplanation)
  const groundName = input.groundType === 'illegal' ? '« Contenu illicite »' : '« Règles d’Entre-Deux »'
  const origin = input.origin === 'report' ? 'à un signalement' : 'à une vérification de l’équipe'
  const facts = sentence(input.facts)

  const render = (excerptMax: number) =>
    [
      `Décision : ${decisionLine(input)}`,
      scopeLine(input),
      contentLine(input.target, excerptMax),
      `Faits : ${facts ? `${facts} ` : ''}Cette décision fait suite ${origin}.`,
      `Fondement : ${groundName} : ${reference}${explanation ? ` — ${explanation}` : ''}.`,
      'Décision prise par une personne de l’équipe de modération, sans outil automatisé.',
      recourseLine(input.contactEmail),
    ].join('\n')

  let excerptMax: number = DECISION_LIMITS.excerpt
  let text = render(excerptMax)
  while (text.length > DECISION_LIMITS.statement && excerptMax > 20) {
    excerptMax -= 20
    text = render(excerptMax)
  }
  return text.length > DECISION_LIMITS.statement ? `${text.slice(0, DECISION_LIMITS.statement - 1)}…` : text
}

/** Exposé pour une levée de suspension (pas une restriction : texte court, toujours expliqué). */
export function buildLiftStatement(reason: string, contactEmail: string | null): string {
  const why = sentence(reason)
  const contact = contactEmail ? ` Pour toute question : ${contactEmail}.` : ''
  return [
    'Décision : levée de la suspension de ton compte, avec effet immédiat.',
    'Portée : tout le service Entre-Deux. Tu peux de nouveau publier, commenter et écrire.',
    `Motif : ${why || 'la suspension n’est plus justifiée.'}`,
    `Décision prise par une personne de l’équipe de modération, sans outil automatisé.${contact}`,
  ].join('\n')
}

/** Message aux personnes qui ont signalé, pour un classement sans suite (reports.resolution_note). */
export const DISMISSAL_TEMPLATE =
  'Merci pour ton signalement. Après examen par une personne de l’équipe de modération, ce contenu ne nous paraît contraire ni à la loi ni aux règles d’Entre-Deux : il reste en ligne. ' +
  `Si tu penses qu’il est illégal, tu peux aussi le signaler sur PHAROS (${PHAROS_URL}) ou saisir la justice. ` +
  'Tu peux bloquer la personne à tout moment depuis son profil.'

/* -------------------------------------------------------------------------- */
/* Injonction de retrait (règlement (UE) 2021/784, contenus terroristes)      */
/* -------------------------------------------------------------------------- */

export type RemovalOrderInput = {
  target: StatementTarget
  authority: string
  orderReference: string
  contactEmail: string | null
}

/**
 * Information de la personne dont le contenu est retiré sur injonction (art. 11 du règlement
 * 2021/784 : motifs ou copie de l'injonction sur demande ; recours : art. 9).
 */
export function buildRemovalOrderStatement(input: RemovalOrderInput): string {
  const contact = input.contactEmail
    ? `en écrivant à ${input.contactEmail}`
    : 'en écrivant à l’adresse de contact indiquée dans les mentions légales d’Entre-Deux'
  const authority = clause(input.authority)
  const reference = clause(input.orderReference)
  const render = (excerptMax: number) =>
    [
      'Décision : retrait du contenu en exécution d’une injonction de retrait.',
      'Portée : tout le service Entre-Deux.',
      contentLine(input.target, excerptMax),
      `Faits : une autorité compétente (${authority}) a adressé à Entre-Deux une injonction de retrait (référence ${reference}) au titre du règlement (UE) 2021/784 relatif à la lutte contre la diffusion des contenus à caractère terroriste en ligne. Entre-Deux est tenu de retirer le contenu visé.`,
      `Fondement : « Contenu illicite » : règlement (UE) 2021/784, article 3 — injonction de retrait n° ${reference}.`,
      'Décision prise par une personne de l’équipe de modération, sans outil automatisé.',
      `Tes recours : tu peux demander les motifs du retrait ou une copie de l’injonction ${contact} ; tu peux contester l’injonction devant les juridictions de l’État membre de l’autorité qui l’a émise.`,
    ].join('\n')
  let excerptMax: number = DECISION_LIMITS.excerpt
  let text = render(excerptMax)
  while (text.length > DECISION_LIMITS.statement && excerptMax > 20) {
    excerptMax -= 20
    text = render(excerptMax)
  }
  return text.length > DECISION_LIMITS.statement ? `${text.slice(0, DECISION_LIMITS.statement - 1)}…` : text
}

/* -------------------------------------------------------------------------- */
/* Décision communiquée à l'auteur d'une notice (art. 16 §5)                  */
/* -------------------------------------------------------------------------- */

export type NoticeOutcome = 'measure' | 'already_actioned' | 'dismissed'

export const NOTICE_OUTCOME_LABELS: Record<NoticeOutcome, string> = {
  measure: 'Prendre une mesure sur le contenu',
  already_actioned: 'Le contenu a déjà fait l’objet d’une mesure',
  dismissed: 'Aucune mesure (contenu ni illicite ni contraire aux règles)',
}

const NOTICE_MEASURE_TEXT: Record<Exclude<DecisionMeasure, 'report_dismissed'>, string> = {
  content_removed: 'nous avons retiré le contenu signalé',
  warning: 'nous avons adressé un avertissement à la personne qui l’a publié',
  account_suspended: 'nous avons suspendu le compte qui l’a publié',
  removed_and_suspended: 'nous avons retiré le contenu signalé et suspendu le compte qui l’a publié',
}

/** Texte proposé pour public_notices.decision_note (envoyé par e-mail, modifiable). */
export function noticeDecisionTemplate(outcome: NoticeOutcome, measure?: Exclude<DecisionMeasure, 'report_dismissed'>, groundType?: GroundType): string {
  if (outcome === 'dismissed') {
    return (
      'Après examen par une personne de l’équipe de modération, le contenu signalé ne nous paraît ni manifestement illicite ni contraire aux règles d’Entre-Deux : il reste en ligne. ' +
      `Si tu maintiens qu’il est illégal, tu peux le signaler sur PHAROS (${PHAROS_URL}) ou saisir la justice.`
    )
  }
  if (outcome === 'already_actioned') {
    return 'Après examen, le contenu signalé avait déjà fait l’objet d’une mesure de l’équipe de modération (retrait ou restriction). Merci pour ton signalement.'
  }
  const action = NOTICE_MEASURE_TEXT[measure ?? 'content_removed']
  const why = groundType === 'illegal' ? 'il nous paraît illicite' : 'il ne respecte pas les règles d’Entre-Deux'
  return `Après examen par une personne de l’équipe de modération, ${action}, car ${why}. Merci pour ton signalement.`
}
