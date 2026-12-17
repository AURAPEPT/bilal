/**
 * Partage d'une offre : feuille de partage native (`Share.share`), lien vers la page de l'offre
 * sur le site (docs/FONCTIONNALITES.md §4.3).
 */
import { Platform, Share } from 'react-native'
import { envResult } from '@/lib/env'
import type { OfferView } from '@/shared/offers/types'

/** Adresse de l'offre sur le site, ou null si la configuration manque. */
export function offerWebUrl(offerId: string, siteUrl: string | null = envResult.ok ? envResult.env.siteUrl : null): string | null {
  return siteUrl ? `${siteUrl}/taff/${encodeURIComponent(offerId)}` : null
}

/** Texte d'accompagnement : « Préparateur de commandes · Logisud, Lyon ». */
export function offerShareText(offer: Pick<OfferView, 'title' | 'city' | 'company'>): string {
  const place = [offer.company, offer.city].filter(Boolean).join(', ')
  return place ? `${offer.title} · ${place}` : offer.title
}

/** Ouvre la feuille de partage. Renvoie faux si le lien n'a pas pu être construit. */
export async function shareOffer(offer: Pick<OfferView, 'id' | 'title' | 'city' | 'company'>): Promise<boolean> {
  const url = offerWebUrl(offer.id)
  if (!url) return false
  const text = offerShareText(offer)
  const title = 'Un bon plan taff sur Entre-Deux'
  // iOS : `url` donne l'aperçu du lien ; ailleurs, le lien passe dans le message.
  await Share.share(Platform.OS === 'ios' ? { url, message: text, title } : { message: `${text}\n${url}`, title }, { subject: title }).catch(() => null)
  return true
}
