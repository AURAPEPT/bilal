/**
 * Mise à jour des offres dans le cache, quelle que soit la forme de la requête :
 * liste paginée (InfiniteData<OfferPage>), liste simple (favoris) ou détail.
 */
import type { InfiniteData, QueryClient, QueryKey } from '@tanstack/react-query'
import type { OfferCursor, OfferPage, OfferView } from '@/shared/offers/types'
import { offerKeys } from './keys'

type Patch = (offer: OfferView) => OfferView | null

function isOffer(value: unknown): value is OfferView {
  return typeof value === 'object' && value !== null && typeof (value as { id?: unknown }).id === 'string' && 'interest_count' in value
}

function isInfinite(value: unknown): value is InfiniteData<OfferPage, OfferCursor | null> {
  return typeof value === 'object' && value !== null && Array.isArray((value as { pages?: unknown }).pages) && Array.isArray((value as { pageParams?: unknown }).pageParams)
}

function patchList(list: readonly OfferView[], offerId: string, patch: Patch): OfferView[] | null {
  let changed = false
  const next: OfferView[] = []
  for (const offer of list) {
    if (offer.id !== offerId) {
      next.push(offer)
      continue
    }
    changed = true
    const patched = patch(offer)
    if (patched) next.push(patched)
  }
  return changed ? next : null
}

/**
 * Applique `patch` à l'offre `offerId` dans une donnée du cache. `patch` qui renvoie null retire
 * l'offre (suppression). Renvoie la même référence si rien ne change.
 */
export function patchOffersData(data: unknown, offerId: string, patch: Patch): unknown {
  if (isInfinite(data)) {
    let changed = false
    const pages = data.pages.map((page) => {
      const offers = patchList(page.offers, offerId, patch)
      if (!offers) return page
      changed = true
      return { ...page, offers }
    })
    return changed ? { ...data, pages } : data
  }
  if (Array.isArray(data)) {
    const list = patchList(data as OfferView[], offerId, patch)
    return list ?? data
  }
  if (isOffer(data) && data.id === offerId) return patch(data)
  return data
}

/** Applique `patch` partout où l'offre est en cache. */
export function patchOfferEverywhere(queryClient: QueryClient, offerId: string, patch: Patch): void {
  for (const [key, data] of queryClient.getQueriesData<unknown>({ queryKey: offerKeys.all })) {
    const next = patchOffersData(data, offerId, patch)
    if (next !== data) queryClient.setQueryData(key as QueryKey, next)
  }
}

/** L'offre déjà chargée par une liste (affichage immédiat du détail). */
export function findCachedOffer(queryClient: QueryClient, offerId: string): OfferView | undefined {
  for (const [, data] of queryClient.getQueriesData<unknown>({ queryKey: offerKeys.all })) {
    if (isInfinite(data)) {
      for (const page of data.pages) {
        const found = page.offers.find((offer) => offer.id === offerId)
        if (found) return found
      }
    } else if (Array.isArray(data)) {
      const found = (data as OfferView[]).find((offer) => offer?.id === offerId)
      if (found) return found
    } else if (isOffer(data) && data.id === offerId) {
      return data
    }
  }
  return undefined
}
