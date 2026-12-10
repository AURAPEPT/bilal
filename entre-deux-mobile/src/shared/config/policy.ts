/*
 * Généré par scripts/sync-shared.mjs depuis entre-deux-app/src/config/policy.ts.
 * Ne pas modifier à la main : corriger le site, puis relancer `npm run sync:shared`.
 */
// Règles produit partagées (propriétaire : coordinateur).
// Les valeurs liées au droit sont confirmées ou corrigées par docs/CONFORMITE.md.

import { site } from './site'

/**
 * Âge minimal pour créer un compte : 15 ans (décision D1 de docs/CONFORMITE.md, art. 45 de la loi n° 78-17).
 * Source unique : `site.minimumAge`, aussi affiché dans les CGU et la politique de confidentialité.
 */
export const MIN_SIGNUP_AGE = site.minimumAge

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
