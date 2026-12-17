/**
 * Menu d'une offre (appui long sur la carte, bouton « … ») : partager, favori, signaler (offre
 * d'un autre, contrat `useReportAction` de MOBILE-FIL) ou supprimer (sa propre offre).
 */
import { useCallback } from 'react'
import { useReportAction } from '@/features/signalement/actions'
import type { OfferView } from '@/shared/offers/types'
import { useActionSheet, useToast } from '@/ui'
import { useFavorites } from './favorites'
import { hapticLight } from './haptics'
import { useDeleteOffer } from './hooks'
import { shareOffer } from './share'

export function useOfferActions() {
  const { showActionSheet } = useActionSheet()
  const toast = useToast()
  const report = useReportAction()
  const removeOffer = useDeleteOffer()
  const favorites = useFavorites()

  const share = useCallback(
    async (offer: OfferView) => {
      const shared = await shareOffer(offer)
      if (!shared) toast.show({ message: 'Partage impossible pour le moment.', tone: 'danger' })
    },
    [toast],
  )

  const toggleFavorite = useCallback(
    async (offer: OfferView) => {
      try {
        const saved = await favorites.toggle(offer)
        hapticLight()
        toast.show({ message: saved ? 'Ajoutée à tes favoris' : 'Retirée de tes favoris', tone: 'success', duration: 2000 })
      } catch (error) {
        toast.show({ message: error instanceof Error ? error.message : 'Enregistrement impossible.', tone: 'danger' })
      }
    },
    [favorites, toast],
  )

  const openMenu = useCallback(
    (offer: OfferView, options: { onDeleted?: () => void } = {}) => {
      const favorite = favorites.isFavorite(offer.id)
      showActionSheet({
        title: offer.title,
        actions: [
          { label: 'Partager', onPress: () => void share(offer) },
          { label: favorite ? 'Retirer des favoris' : 'Ajouter aux favoris', onPress: () => void toggleFavorite(offer) },
          offer.is_mine
            ? {
                label: 'Supprimer l’offre',
                destructive: true,
                onPress: () => {
                  void removeOffer(offer).then((deleted) => {
                    if (deleted) options.onDeleted?.()
                  })
                },
              }
            : { label: 'Signaler l’offre', destructive: true, onPress: () => report({ type: 'offer', id: offer.id }) },
        ],
      })
    },
    [favorites, removeOffer, report, share, showActionSheet, toggleFavorite],
  )

  return { openMenu, share, toggleFavorite, isFavorite: favorites.isFavorite, report: (offer: OfferView) => report({ type: 'offer', id: offer.id }) }
}
