// Propriétaire : MOBILE-TAFF
/**
 * Détail d’une offre : « ça m’intéresse », « Je postule, je le suis » (Mon suivi), favori, partage
 * (Share de React Native, lien vers la page du site), lien externe (navigateur intégré), signaler.
 * Paramètre : `id`. Déclaré dans src/features/coquille/routes.ts (garde de session).
 */
import { useLocalSearchParams } from 'expo-router'
import SearchX from 'lucide-react-native/icons/search-x'
import { OfferDetailScreen } from '@/features/taff/OfferDetail'
import { isUuid } from '@/features/taff/search'
import { EmptyState, Screen } from '@/ui'

export default function OfferDetail() {
  const { id } = useLocalSearchParams<{ id?: string }>()
  if (!id || !isUuid(id)) {
    return (
      <Screen title="Offre introuvable" largeTitle={false}>
        <EmptyState icon={SearchX} title="Cette offre n’existe pas (ou plus)" message="Le lien semble incomplet." />
      </Screen>
    )
  }
  return <OfferDetailScreen offerId={id} />
}
