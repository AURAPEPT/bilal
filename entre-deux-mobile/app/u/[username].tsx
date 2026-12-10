// Propriétaire : MOBILE-FIL
/**
 * Profil public d’un membre (le sien compris, depuis « Mon espace ») : posts, amis, signaler, bloquer. Paramètre : `username`.
 * Écran provisoire du socle. Déclaré dans src/features/coquille/routes.ts (garde de session).
 */
import UserRound from 'lucide-react-native/icons/user-round'
import { Placeholder } from '@/features/coquille/Placeholder'

export default function ProfilePage() {
  return <Placeholder owner="MOBILE-FIL" title="Profil" icon={UserRound} heading="Le profil arrive bientôt" />
}
