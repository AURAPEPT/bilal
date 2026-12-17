/**
 * Favoris des offres, gardés UNIQUEMENT sur le téléphone (docs/FONCTIONNALITES.md §4.3, §5).
 * Une clé par compte. On garde l'id et un petit résumé (titre, entreprise, ville, contrat) pour
 * pouvoir dire « cette offre n'est plus disponible » quand elle a expiré ou disparu.
 */
import { useMemo } from 'react'
import { z } from 'zod'
import { persisted, usePersisted, type Persisted } from '@/features/suivi/persisted'
import { useAuth } from '@/lib/auth'
import { Constants } from '@/shared/database.types'
import type { OfferView } from '@/shared/offers/types'

export const FAVORITES_KEY_PREFIX = 'entre-deux:favoris:v1:'
export const MAX_FAVORITES = 100

export type FavoriteOffer = {
  id: string
  savedAt: string
  title: string
  company: string | null
  city: string | null
  contract: OfferView['contract']
}

export type FavoritesData = { version: 1; items: FavoriteOffer[] }

export const EMPTY_FAVORITES: FavoritesData = { version: 1, items: [] }

const itemSchema = z.object({
  id: z.string().min(1).max(64),
  savedAt: z.string().max(40),
  title: z.string().max(200),
  company: z.string().max(200).nullable(),
  city: z.string().max(200).nullable(),
  contract: z.enum(Constants.public.Enums.contract_type),
})

const fileSchema = z.object({ version: z.literal(1), items: z.array(z.unknown()).max(MAX_FAVORITES * 2) })

export function parseFavorites(raw: unknown): FavoritesData {
  const file = fileSchema.safeParse(raw)
  if (!file.success) return EMPTY_FAVORITES
  const seen = new Set<string>()
  const items: FavoriteOffer[] = []
  for (const entry of file.data.items) {
    const parsed = itemSchema.safeParse(entry)
    if (!parsed.success || seen.has(parsed.data.id)) continue
    seen.add(parsed.data.id)
    items.push(parsed.data)
  }
  return { version: 1, items: items.slice(0, MAX_FAVORITES) }
}

/** Ajoute ou retire une offre. Renvoie aussi le nouvel état (vrai = en favori). */
export function toggleFavorite(data: FavoritesData, offer: Pick<OfferView, 'id' | 'title' | 'company' | 'city' | 'contract'>, now: Date): { data: FavoritesData; saved: boolean } {
  if (data.items.some((item) => item.id === offer.id)) {
    return { data: { version: 1, items: data.items.filter((item) => item.id !== offer.id) }, saved: false }
  }
  const item: FavoriteOffer = {
    id: offer.id,
    savedAt: now.toISOString(),
    title: offer.title,
    company: offer.company,
    city: offer.city,
    contract: offer.contract,
  }
  return { data: { version: 1, items: [item, ...data.items].slice(0, MAX_FAVORITES) }, saved: true }
}

export function removeFavorite(data: FavoritesData, offerId: string): FavoritesData {
  return { version: 1, items: data.items.filter((item) => item.id !== offerId) }
}

export function favoritesStore(userId: string): Persisted<FavoritesData> {
  return persisted({ key: `${FAVORITES_KEY_PREFIX}${userId}`, parse: parseFavorites, empty: EMPTY_FAVORITES })
}

export function useFavorites() {
  const { user } = useAuth()
  const userId = user?.id ?? 'anonyme'
  const store = useMemo(() => favoritesStore(userId), [userId])
  const { ready, value } = usePersisted(store)
  return useMemo(() => {
    const ids = new Set(value.items.map((item) => item.id))
    return {
      ready,
      items: value.items,
      isFavorite: (offerId: string) => ids.has(offerId),
      /** Renvoie vrai si l'offre est maintenant en favori. */
      toggle: async (offer: Pick<OfferView, 'id' | 'title' | 'company' | 'city' | 'contract'>) => {
        let saved = false
        await store.update((data) => {
          const result = toggleFavorite(data, offer, new Date())
          saved = result.saved
          return result.data
        })
        return saved
      },
      remove: (offerId: string) => store.update((data) => removeFavorite(data, offerId)).then(() => undefined),
    }
  }, [ready, value, store])
}
