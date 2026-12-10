// Propriétaire : MOBILE-TAFF
/**
 * Publier une offre (présentée en feuille modale, voir routes.ts) : mêmes champs, règles et
 * messages que le site. Déclaré dans src/features/coquille/routes.ts (garde de session).
 */
import { NewOfferForm } from '@/features/taff/NewOfferForm'

export default function NewOffer() {
  return <NewOfferForm />
}
