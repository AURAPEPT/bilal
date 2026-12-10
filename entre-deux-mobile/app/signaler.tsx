// Propriétaire : MOBILE-FIL
/**
 * Signaler un contenu ou un compte (feuille native à hauteur réglable). Paramètres à définir par MOBILE-FIL (type, id).
 * Écran provisoire du socle. Déclaré dans src/features/coquille/routes.ts (garde de session).
 */
import Flag from 'lucide-react-native/icons/flag'
import { Placeholder } from '@/features/coquille/Placeholder'

export default function Report() {
  return <Placeholder owner="MOBILE-FIL" title="Signaler" icon={Flag} heading="Le signalement arrive bientôt" />
}
