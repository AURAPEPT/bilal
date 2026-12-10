// Propriétaire : MOBILE-SOCIAL
/**
 * Amis : demandes reçues et envoyées, liste.
 * Écran provisoire du socle. Déclaré dans src/features/coquille/routes.ts (garde de session).
 */
import HeartHandshake from 'lucide-react-native/icons/heart-handshake'
import { Placeholder } from '@/features/coquille/Placeholder'

export default function Friends() {
  return <Placeholder owner="MOBILE-SOCIAL" title="Amis" icon={HeartHandshake} heading="Tes amis arrivent bientôt" />
}
