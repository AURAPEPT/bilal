// Propriétaire : MOBILE-SOCIAL
/**
 * Modifier son profil (mêmes champs que le site, AvatarPicker et UsernameField de src/features/compte/).
 * Écran provisoire du socle. Déclaré dans src/features/coquille/routes.ts (garde de session).
 */
import UserCog from 'lucide-react-native/icons/user-cog'
import { Placeholder } from '@/features/coquille/Placeholder'

export default function SettingsProfile() {
  return <Placeholder owner="MOBILE-SOCIAL" title="Mon profil" icon={UserCog} heading="Cette page arrive bientôt" />
}
