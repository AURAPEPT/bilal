// Propriétaire : MOBILE-TAFF
/**
 * Détail d’une offre : « ça m’intéresse », « Je postule, je le suis » (Mon suivi), favori, partage
 * (Share de React Native, lien vers la page du site), lien externe (expo-web-browser), signaler.
 * Paramètre : `id`.
 * Écran provisoire du socle. Déclaré dans src/features/coquille/routes.ts (garde de session).
 */
import BriefcaseBusiness from 'lucide-react-native/icons/briefcase-business'
import { Placeholder } from '@/features/coquille/Placeholder'

export default function OfferDetail() {
  return <Placeholder owner="MOBILE-TAFF" title="Offre" icon={BriefcaseBusiness} heading="L’offre arrive bientôt" />
}
