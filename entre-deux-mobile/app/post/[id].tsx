// Propriétaire : MOBILE-FIL
/**
 * Détail d’un post : texte, médias, commentaires, « j’aime », signaler / supprimer. Paramètre : `id`.
 * Écran provisoire du socle. Déclaré dans src/features/coquille/routes.ts (garde de session).
 */
import Newspaper from 'lucide-react-native/icons/newspaper'
import { Placeholder } from '@/features/coquille/Placeholder'

export default function PostDetail() {
  return <Placeholder owner="MOBILE-FIL" title="Post" icon={Newspaper} heading="Le post arrive bientôt" />
}
