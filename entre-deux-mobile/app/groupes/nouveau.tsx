// Propriétaire : MOBILE-SOCIAL
/**
 * Créer un groupe (feuille modale, voir routes.ts).
 * Écran provisoire du socle. Déclaré dans src/features/coquille/routes.ts (garde de session).
 */
import UsersRound from 'lucide-react-native/icons/users-round'
import { Placeholder } from '@/features/coquille/Placeholder'

export default function NewGroup() {
  return <Placeholder owner="MOBILE-SOCIAL" title="Créer un groupe" icon={UsersRound} heading="Le formulaire arrive bientôt" />
}
