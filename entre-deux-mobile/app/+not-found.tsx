/** Adresse inconnue (lien `entredeux://…` périmé, faute de frappe). */
import Compass from 'lucide-react-native/icons/compass'
import { useRouter } from 'expo-router'
import { EmptyState, Screen } from '@/ui'

export default function NotFound() {
  const router = useRouter()
  return (
    <Screen>
      <EmptyState
        icon={Compass}
        title="Cette page n’existe pas"
        message="Le lien est peut-être ancien, ou le contenu a été supprimé."
        action={{ label: 'Revenir à l’accueil', onPress: () => router.replace('/') }}
      />
    </Screen>
  )
}
