// Propriétaire : MOBILE-SOCIAL
/**
 * Conversation (temps réel, photo) avec barre de saisie en bas (GlassSurface purpose="control"). Paramètre : `id`.
 * Écran provisoire du socle. Déclaré dans src/features/coquille/routes.ts (garde de session).
 */
import MessageCircle from 'lucide-react-native/icons/message-circle'
import { Placeholder } from '@/features/coquille/Placeholder'

export default function Conversation() {
  return <Placeholder owner="MOBILE-SOCIAL" title="Conversation" icon={MessageCircle} heading="La conversation arrive bientôt" />
}
