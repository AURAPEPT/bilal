// Propriétaire : MOBILE-TAFF
/**
 * Publier une offre (présentée en feuille modale, voir routes.ts).
 * Écran provisoire du socle. Déclaré dans src/features/coquille/routes.ts (garde de session).
 */
import SquarePen from 'lucide-react-native/icons/square-pen'
import { Placeholder } from '@/features/coquille/Placeholder'

export default function NewOffer() {
  return <Placeholder owner="MOBILE-TAFF" title="Publier une offre" icon={SquarePen} heading="Le formulaire arrive bientôt" />
}
