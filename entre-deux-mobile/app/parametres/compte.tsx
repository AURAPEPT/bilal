// Propriétaire : MOBILE-SOCIAL
/**
 * Compte : export des données, suppression du compte (api.deleteAccount, avec requestAppleAuthorizationCode() si compte Apple).
 * Écran provisoire du socle. Déclaré dans src/features/coquille/routes.ts (garde de session).
 */
import KeyRound from 'lucide-react-native/icons/key-round'
import { Placeholder } from '@/features/coquille/Placeholder'

export default function SettingsAccount() {
  return <Placeholder owner="MOBILE-SOCIAL" title="Mon compte" icon={KeyRound} heading="Cette page arrive bientôt" />
}
