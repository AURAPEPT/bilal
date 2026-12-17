/**
 * Contenu du segment Outils (docs/FONCTIONNALITES.md §4.2), rédigé pour l'appli.
 *
 * Règles (vérifiées par src/features/outils/__tests__/content.test.ts) :
 * - liens vers des sites OFFICIELS seulement, en https://, chacun avec sa source et sa date de
 *   vérification (`verifiedAt`) : la page a été ouverte et lue ce jour-là ;
 * - aucun montant, aucune condition d'âge ou de durée, aucune règle de droit : ces informations
 *   changent et la page officielle fait foi. On décrit ce que la page propose, sans plus ;
 * - conseils de bon sens, sans statistique.
 *
 * Avant de modifier un lien : ouvrir la page, vérifier qu'elle répond et ce qu'elle propose,
 * puis mettre à jour `verifiedAt`.
 */

export type OfficialLink = {
  id: string
  title: string
  /** Ce que la page propose (constaté à la date de vérification). */
  description: string
  /** Adresse https:// de la page officielle. */
  url: string
  /** Organisme qui publie la page. */
  source: string
  /** Jour de la dernière vérification (AAAA-MM-JJ). */
  verifiedAt: string
}

export type OfficialLinkGroup = {
  id: string
  title: string
  links: readonly OfficialLink[]
}

const VERIFIED_ON = '2026-12-10'

export const OFFICIAL_LINK_GROUPS: readonly OfficialLinkGroup[] = [
  {
    id: 'inscription',
    title: 'S’inscrire et chercher',
    links: [
      {
        id: 'france-travail-inscription',
        title: 'S’inscrire à France Travail',
        description: 'Comment s’inscrire ou se réinscrire : en ligne, par téléphone ou en agence, et les documents à transmettre.',
        url: 'https://www.francetravail.fr/candidat/vos-droits-et-demarches/vos-demarches-aupres-de-FT/pour-minscrire-a-francetravail.html',
        source: 'France Travail',
        verifiedAt: VERIFIED_ON,
      },
      {
        id: 'france-travail-offres',
        title: 'Les offres de France Travail',
        description: 'Le moteur de recherche d’offres d’emploi de France Travail, par métier et par lieu.',
        url: 'https://candidat.francetravail.fr/rechercheoffre/emploi',
        source: 'France Travail',
        verifiedAt: VERIFIED_ON,
      },
    ],
  },
  {
    id: 'accompagnement',
    title: 'Être accompagné·e',
    links: [
      {
        id: '1j1s-accompagnement',
        title: 'Trouver un accompagnement près de chez toi',
        description: 'Recherche par ville d’une Mission locale, d’une agence France Travail ou d’un point Info Jeunes.',
        url: 'https://www.1jeune1solution.gouv.fr/accompagnement',
        source: '1jeune1solution (Gouvernement)',
        verifiedAt: VERIFIED_ON,
      },
      {
        id: '1j1s-cej',
        title: 'Le Contrat d’engagement jeune',
        description: 'Présentation du CEJ, un parcours personnalisé pour définir ton projet et trouver un emploi. Les conditions sont sur la page officielle.',
        url: 'https://www.1jeune1solution.gouv.fr/contrat-engagement-jeune',
        source: '1jeune1solution (Gouvernement)',
        verifiedAt: VERIFIED_ON,
      },
      {
        id: 'unml-annuaire',
        title: 'L’annuaire des Missions locales',
        description: 'Les coordonnées des Missions locales, à chercher par région, département ou ville.',
        url: 'https://www.unml.info/le-reseau/annuaire/',
        source: 'Union nationale des Missions locales',
        verifiedAt: VERIFIED_ON,
      },
    ],
  },
  {
    id: 'aides',
    title: 'Aides et outils officiels',
    links: [
      {
        id: '1j1s-mes-aides',
        title: 'Simuler mes aides',
        description: 'Le simulateur officiel pour découvrir les aides auxquelles tu peux avoir droit.',
        url: 'https://www.1jeune1solution.gouv.fr/mes-aides',
        source: '1jeune1solution (Gouvernement)',
        verifiedAt: VERIFIED_ON,
      },
      {
        id: 'france-travail-mes-aides',
        title: 'Mes aides France Travail',
        description: 'Les aides pour chercher, décrocher et garder un emploi (mobilité, garde d’enfants…), selon ta région.',
        url: 'https://mes-aides.francetravail.fr/',
        source: 'France Travail',
        verifiedAt: VERIFIED_ON,
      },
      {
        id: '1j1s-cv',
        title: 'Créer mon CV',
        description: 'Un outil en ligne pour créer un CV et l’adapter à chaque annonce.',
        url: 'https://www.1jeune1solution.gouv.fr/creer-mon-cv',
        source: '1jeune1solution (Gouvernement)',
        verifiedAt: VERIFIED_ON,
      },
      {
        id: 'service-public-travail',
        title: 'Tes droits au travail',
        description: 'Les fiches officielles sur le recrutement, le contrat, le salaire, les congés, la formation et le départ d’un emploi.',
        url: 'https://www.service-public.fr/particuliers/vosdroits/N19806',
        source: 'Service Public (Direction de l’information légale et administrative)',
        verifiedAt: VERIFIED_ON,
      },
    ],
  },
]

export const OFFICIAL_LINKS: readonly OfficialLink[] = OFFICIAL_LINK_GROUPS.flatMap((group) => group.links)

/** Rappel affiché sous les liens. */
export const OFFICIAL_LINKS_NOTICE =
  'Les règles et les aides changent : c’est toujours le site officiel qui fait foi. Vérifie tes droits sur ces pages ou auprès d’un conseiller.'

/* ---------- Fiches pratiques ---------- */

export type ToolSheetId = 'cv' | 'lettre' | 'entretien' | 'relance'

export type ToolSheet = {
  id: ToolSheetId
  title: string
  summary: string
  sections: readonly { heading: string; points: readonly string[] }[]
}

export const TOOL_SHEETS: readonly ToolSheet[] = [
  {
    id: 'cv',
    title: 'Le CV',
    summary: 'Une page claire, qu’on comprend en un coup d’œil.',
    sections: [
      {
        heading: 'L’essentiel',
        points: [
          'Une page suffit quand on débute : va droit au but.',
          'En haut : prénom, nom, téléphone, une adresse e-mail sérieuse et ta ville. Ton adresse complète n’est pas utile.',
          'Un titre qui dit ce que tu cherches : « Vendeuse en prêt-à-porter », « Cariste », « Commis de cuisine ».',
        ],
      },
      {
        heading: 'Tout compte, pas seulement les CDI',
        points: [
          'Stages, jobs d’été, missions d’intérim, bénévolat, club de sport, aide à la famille : ça montre que tu es fiable.',
          'Pour chaque expérience, des verbes d’action et du concret : « mise en rayon, encaissement, accueil des clients ».',
          'Ajoute ce que tu sais faire : langues, permis, logiciels, certificats.',
        ],
      },
      {
        heading: 'Avant d’envoyer',
        points: [
          'Reprends les mots de l’annonce quand ils te correspondent vraiment.',
          'Fais relire par quelqu’un : on voit mieux les fautes des autres que les siennes.',
          'Envoie-le en PDF, nommé « CV-Prénom-Nom.pdf ».',
          'La photo est facultative. Si tu en mets une, choisis-la simple et nette.',
        ],
      },
    ],
  },
  {
    id: 'lettre',
    title: 'La lettre de motivation',
    summary: 'Courte, sincère, écrite pour cette offre-là.',
    sections: [
      {
        heading: 'Trois paragraphes suffisent',
        points: [
          'Vous : montre que tu connais l’entreprise et le poste. Un détail précis vaut mieux qu’un compliment général.',
          'Moi : ce que tu sais faire, avec un ou deux exemples tirés de ton parcours.',
          'Nous : ce que tu peux apporter à l’équipe, et ta demande de rencontre.',
        ],
      },
      {
        heading: 'Les bons réflexes',
        points: [
          'Une page au maximum, souvent moins.',
          'Pas de copier-coller : change au moins le début pour chaque offre.',
          'Quand l’annonce demande seulement un CV, un message court et poli dans le mail peut suffire.',
          'Relis à voix haute : si une phrase te fait buter, simplifie-la.',
        ],
      },
    ],
  },
  {
    id: 'entretien',
    title: 'Préparer un entretien',
    summary: 'Ce qui se prépare se passe mieux.',
    sections: [
      {
        heading: 'Avant',
        points: [
          'Relis l’annonce et ton CV : les questions partiront de là.',
          'Prépare une présentation de deux minutes : qui tu es, ce que tu as fait, ce que tu cherches.',
          'Garde en tête deux ou trois exemples concrets : un problème réglé, un travail en équipe, un rush géré.',
          'Renseigne-toi sur l’entreprise : ce qu’elle fait, ses clients, ses valeurs.',
          'Prépare tes questions : les horaires, l’équipe, la suite du recrutement.',
        ],
      },
      {
        heading: 'Le jour J',
        points: [
          'Repère le trajet la veille et arrive un peu en avance.',
          'Une tenue propre et adaptée au poste.',
          'Tu ne sais pas répondre ? Dis-le simplement, puis explique comment tu t’y prendrais.',
          'Le stress est normal : respire, prends le temps de réfléchir avant de répondre.',
        ],
      },
      {
        heading: 'Après',
        points: [
          'Note ce qui s’est dit et le nom de la personne qui t’a reçu·e.',
          'Envoie un mot de remerciement : le modèle est dans Mon suivi, prêt à copier.',
          'Passe ta candidature au statut « Entretien » pour garder le fil.',
        ],
      },
    ],
  },
  {
    id: 'relance',
    title: 'Relancer',
    summary: 'Relancer, c’est montrer ta motivation, pas déranger.',
    sections: [
      {
        heading: 'Quand et comment',
        points: [
          'Sans réponse, attends environ une semaine après l’envoi avant de relancer.',
          'Par mail ou par téléphone, court et poli : rappelle le poste et la date d’envoi.',
          'Mon suivi te propose un rappel le bon jour, et un modèle de relance à copier.',
        ],
      },
      {
        heading: 'Et ensuite',
        points: [
          'Toujours rien après une relance ? Passe à la suite et garde ton énergie pour les autres candidatures.',
          'Un refus n’est pas un jugement sur toi : demande poliment un retour, il peut t’aider pour la prochaine fois.',
        ],
      },
    ],
  },
]

/* ---------- Liste de contrôle avant un entretien ---------- */

export type ChecklistItem = { id: string; label: string }

export const INTERVIEW_CHECKLIST: readonly ChecklistItem[] = [
  { id: 'annonce', label: 'J’ai relu l’annonce et mon CV' },
  { id: 'presentation', label: 'Je sais me présenter en deux minutes' },
  { id: 'exemples', label: 'J’ai deux ou trois exemples concrets en tête' },
  { id: 'entreprise', label: 'Je me suis renseigné·e sur l’entreprise' },
  { id: 'questions', label: 'J’ai préparé mes questions' },
  { id: 'trajet', label: 'J’ai l’adresse, le trajet et le nom de la personne' },
  { id: 'tenue', label: 'Ma tenue est prête' },
  { id: 'cv', label: 'J’ai mon CV, imprimé ou sur le téléphone' },
  { id: 'telephone', label: 'Téléphone chargé, en silencieux pendant l’entretien' },
]
