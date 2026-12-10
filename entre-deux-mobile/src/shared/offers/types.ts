/*
 * Généré par scripts/sync-shared.mjs depuis entre-deux-app/src/lib/offers/types.ts.
 * Ne pas modifier à la main : corriger le site, puis relancer `npm run sync:shared`.
 */
/**
 * Types d'affichage des bons plans taff (propriétaire : agent FIL). Isomorphe.
 */
import type { Enums } from '../database.types'
import type { PostAuthor } from '../posts/types'

export type ContractType = Enums<'contract_type'>

export type OfferView = {
  id: string
  contract: ContractType
  title: string
  company: string | null
  city: string | null
  salary: string | null
  /** Lien https vérifié, ou null. */
  url: string | null
  /** Domaine affiché à côté du lien (« indeed.fr »). */
  url_domain: string | null
  description: string | null
  contact: string | null
  created_at: string
  expires_at: string
  interest_count: number
  interested_by_me: boolean
  is_mine: boolean
  author: PostAuthor
}

export type OfferSort = 'recent' | 'expiration'

export type OfferFilters = {
  contract?: ContractType
  /** Poste ou entreprise. */
  q?: string
  city?: string
  sort?: OfferSort
}

/** Curseur : valeur de la clé de tri + id de la dernière offre affichée. */
export type OfferCursor = { at: string; id: string }

export type OfferPage = { offers: OfferView[]; nextCursor: OfferCursor | null }

export const OFFERS_PAGE_SIZE = 20
export const OFFERS_PAGE_MAX = 50
