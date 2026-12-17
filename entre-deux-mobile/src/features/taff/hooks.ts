/**
 * Données des offres pour les écrans (TanStack Query) : liste paginée, favoris, détail,
 * « Je suis intéressé·e » optimiste, suppression, publication.
 */
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'
import { AccessibilityInfo } from 'react-native'
import { useAuth } from '@/lib/auth'
import { humanizeError } from '@/shared/errors'
import type { OfferCursor, OfferFilters, OfferView } from '@/shared/offers/types'
import { confirm, useToast } from '@/ui'
import { OfferError, deleteOffer, fetchOffer, fetchOffersByIds, fetchOffersPage, setOfferInterest } from './api'
import { findCachedOffer, patchOfferEverywhere } from './cache'
import { hapticLight } from './haptics'
import { offerKeys } from './keys'

/** Message affichable pour une erreur d'offre. */
export function offerErrorMessage(error: unknown): string {
  return error instanceof OfferError ? error.message : humanizeError(error)
}

export function useOffersList(filters: OfferFilters, enabled = true) {
  const { user } = useAuth()
  const userId = user?.id ?? null
  return useInfiniteQuery({
    queryKey: offerKeys.list(filters),
    queryFn: ({ pageParam }) => fetchOffersPage(userId ?? '', filters, pageParam),
    initialPageParam: null as OfferCursor | null,
    getNextPageParam: (last) => last.nextCursor,
    enabled: enabled && userId !== null,
  })
}

export function useFavoriteOffers(ids: readonly string[], enabled = true) {
  const { user } = useAuth()
  const userId = user?.id ?? null
  return useQuery({
    queryKey: offerKeys.favorites(ids),
    queryFn: () => fetchOffersByIds(userId ?? '', ids),
    enabled: enabled && userId !== null && ids.length > 0,
  })
}

export function useOffer(offerId: string) {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const userId = user?.id ?? null
  return useQuery({
    queryKey: offerKeys.detail(offerId),
    queryFn: () => fetchOffer(userId ?? '', offerId),
    enabled: userId !== null && offerId.length > 0,
    // Affichage immédiat si une liste l'a déjà chargée ; la requête complète suit.
    placeholderData: () => findCachedOffer(queryClient, offerId),
  })
}

/** Dernier essai par offre : seule la réponse du dernier toucher peut annuler l'affichage. */
const interestSeq = new Map<string, number>()
/** Une file par offre : les envois partent dans l'ordre des touchers. */
const interestChains = new Map<string, Promise<void>>()

/** « Je suis intéressé·e » : affichage immédiat, retour haptique, annulation si le serveur refuse. */
export function useToggleInterest(): (offer: Pick<OfferView, 'id' | 'interested_by_me' | 'interest_count' | 'is_mine'>) => void {
  const queryClient = useQueryClient()
  const toast = useToast()
  const { user } = useAuth()
  const userId = user?.id ?? null

  return useCallback(
    (offer) => {
      if (!userId || offer.is_mine) return
      const next = !offer.interested_by_me
      const previous = { interested: offer.interested_by_me, count: offer.interest_count }
      const seq = (interestSeq.get(offer.id) ?? 0) + 1
      interestSeq.set(offer.id, seq)

      patchOfferEverywhere(queryClient, offer.id, (current) =>
        current.interested_by_me === next
          ? current
          : { ...current, interested_by_me: next, interest_count: Math.max(0, current.interest_count + (next ? 1 : -1)) },
      )
      hapticLight()
      AccessibilityInfo.announceForAccessibility(next ? 'Intérêt enregistré : la personne qui a publié l’offre le verra.' : 'Intérêt retiré.')

      const run = () => setOfferInterest(userId, offer.id, next)
      const sent = (interestChains.get(offer.id) ?? Promise.resolve()).then(run, run)
      interestChains.set(offer.id, sent.catch(() => undefined))
      sent.catch((error: unknown) => {
        if (interestSeq.get(offer.id) !== seq) return
        patchOfferEverywhere(queryClient, offer.id, (current) => ({ ...current, interested_by_me: previous.interested, interest_count: previous.count }))
        toast.show({ message: offerErrorMessage(error), tone: 'danger' })
      })
    },
    [queryClient, toast, userId],
  )
}

/** Suppression d'une de ses offres, après confirmation (textes du site). Renvoie vrai si supprimée. */
export function useDeleteOffer(): (offer: Pick<OfferView, 'id' | 'is_mine'>) => Promise<boolean> {
  const queryClient = useQueryClient()
  const toast = useToast()
  const { user } = useAuth()
  const userId = user?.id ?? null

  return useCallback(
    async (offer) => {
      if (!userId || !offer.is_mine) return false
      const ok = await confirm({
        title: 'Supprimer cette offre ?',
        message: 'Elle disparaîtra des bons plans pour tout le monde. Impossible de revenir en arrière.',
        confirmLabel: 'Supprimer l’offre',
        cancelLabel: 'Garder l’offre',
        destructive: true,
      })
      if (!ok) return false
      try {
        await deleteOffer(userId, offer.id)
      } catch (error) {
        toast.show({ message: offerErrorMessage(error), tone: 'danger' })
        return false
      }
      patchOfferEverywhere(queryClient, offer.id, () => null)
      queryClient.removeQueries({ queryKey: offerKeys.detail(offer.id) })
      toast.show({ message: 'Offre supprimée', tone: 'success' })
      return true
    },
    [queryClient, toast, userId],
  )
}
