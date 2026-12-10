// Propriétaire : MOBILE-SOCIAL
/**
 * Comptes bloqués : liste et déblocage.
 * Écran provisoire du socle. Déclaré dans src/features/coquille/routes.ts (garde de session).
 */
import UserX from 'lucide-react-native/icons/user-x'
import { Placeholder } from '@/features/coquille/Placeholder'

export default function BlockedAccounts() {
  return <Placeholder owner="MOBILE-SOCIAL" title="Comptes bloqués" icon={UserX} heading="Cette page arrive bientôt" />
}
