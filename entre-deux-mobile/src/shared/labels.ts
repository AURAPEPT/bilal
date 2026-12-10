/*
 * Généré par scripts/sync-shared.mjs depuis entre-deux-app/src/components/ui/badge.tsx.
 * Ne pas modifier à la main : corriger le site, puis relancer `npm run sync:shared`.
 * Libellés officiels des catégories de posts et des types de contrat.
 */
import type { Enums } from './database.types'

export type PostCategory = Enums<'post_category'>
export type ContractType = Enums<'contract_type'>

export const CATEGORY_LABELS: Record<PostCategory, string> = {
  tip: 'Astuce',
  discut: "Discut'",
  sortie: 'Sortie',
  moral: 'Moral',
}

/** Aide courte pour le choix de la catégorie (compositeur de post). */
export const CATEGORY_HINTS: Record<PostCategory, string> = {
  tip: 'Un conseil, une méthode, un bon réflexe',
  discut: 'Une question, un avis, un débat',
  sortie: 'Un salon, un job dating, un événement',
  moral: 'Un coup de mou ou une victoire à partager',
}

export const CONTRACT_LABELS: Record<ContractType, string> = {
  interim: 'Intérim',
  cdd: 'CDD',
  cdi: 'CDI',
  alternance: 'Alternance',
  saisonnier: 'Saisonnier',
}
