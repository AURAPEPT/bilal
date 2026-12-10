// Propriétaire : MOBILE-SOCIAL
/**
 * Page d’un groupe : présentation, membres, discussion, rejoindre / quitter. Paramètre : `slug`.
 * Écran provisoire du socle. Déclaré dans src/features/coquille/routes.ts (garde de session).
 */
import UsersRound from 'lucide-react-native/icons/users-round'
import { Placeholder } from '@/features/coquille/Placeholder'

export default function GroupPage() {
  return <Placeholder owner="MOBILE-SOCIAL" title="Groupe" icon={UsersRound} heading="Le groupe arrive bientôt" />
}
