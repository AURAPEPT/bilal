// Propriétaire : MOBILE-SOCIAL
/**
 * Paramètres : profil, compte, comptes bloqués, thème (useTheme().setPreference), liens légaux (src/lib/links.ts), contact, à propos.
 * Écran provisoire du socle. Déclaré dans src/features/coquille/routes.ts (garde de session).
 */
import SettingsIcon from 'lucide-react-native/icons/settings'
import { Placeholder } from '@/features/coquille/Placeholder'

export default function Settings() {
  return <Placeholder owner="MOBILE-SOCIAL" title="Paramètres" icon={SettingsIcon} heading="Les paramètres arrivent bientôt" />
}
