// Règles produit partagées (propriétaire : coordinateur).
// Les valeurs liées au droit sont confirmées ou corrigées par docs/CONFORMITE.md.

/** Âge minimal pour créer un compte. Valeur provisoire, à confirmer par l'analyse juridique (docs/CONFORMITE.md). */
export const MIN_SIGNUP_AGE = 15

/** Longueurs maximales, identiques aux contraintes CHECK de la base. */
export const LIMITS = {
  postBody: 1000,
  commentBody: 500,
  messageBody: 2000,
  bio: 160,
  displayName: 50,
  jobSearch: 60,
  city: 50,
  offerTitle: 80,
  offerCompany: 60,
  offerCity: 50,
  offerSalary: 40,
  offerDescription: 800,
  offerContact: 120,
  offerUrl: 500,
  communityName: 50,
  communityDescription: 300,
  groupChatTitle: 50,
  reportDetails: 500,
  moderationStatement: 2000,
  noticeReporterName: 100,
  noticeReporterEmail: 254,
  noticeTargetUrl: 2000,
  noticeReason: 100,
  noticeDetails: 2000,
  postMedia: 4,
} as const
