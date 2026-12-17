/**
 * Clés de requête des offres (racine `queryKeys.offers` de src/lib/query.ts).
 * Propriétaire : MOBILE-TAFF.
 */
import { queryKeys } from '@/lib/query'
import type { OfferFilters } from '@/shared/offers/types'

export const offerKeys = {
  all: queryKeys.offers.all,
  /** Préfixe de toutes les listes paginées. */
  lists: () => [...queryKeys.offers.all, 'list'] as const,
  list: (filters: OfferFilters) => queryKeys.offers.list({ ...filters }),
  /** Offres enregistrées en favori (lues par id). */
  favorites: (ids: readonly string[]) => [...queryKeys.offers.all, 'favorites', [...ids].sort()] as const,
  detail: (offerId: string) => queryKeys.offers.detail(offerId),
}
