// Propriétaire : MOBILE-TAFF
/**
 * Candidature de Mon suivi (feuille modale, voir routes.ts) : création, modification (`id`), ou
 * pré-remplissage depuis une offre (`offerId`, `company`, `title`, `contract`, `url`).
 * Données gardées sur le téléphone seulement.
 */
import { useLocalSearchParams } from 'expo-router'
import SearchX from 'lucide-react-native/icons/search-x'
import { ApplicationForm } from '@/features/suivi/ApplicationForm'
import { useSuivi } from '@/features/suivi/useSuivi'
import { EmptyState, Screen, Skeleton } from '@/ui'

type Params = { id?: string; offerId?: string; company?: string; title?: string; contract?: string; url?: string }

export default function ApplicationScreen() {
  const { id, ...prefill } = useLocalSearchParams<Params>()
  const suivi = useSuivi()

  if (!suivi.ready) {
    return (
      <Screen title="Candidature" largeTitle={false}>
        <Skeleton height={48} />
        <Skeleton height={48} />
        <Skeleton height={120} />
      </Screen>
    )
  }

  const existing = id ? suivi.data.applications.find((app) => app.id === id) : undefined
  if (id && !existing) {
    return (
      <Screen title="Candidature" largeTitle={false}>
        <EmptyState icon={SearchX} title="Candidature introuvable" message="Elle a peut-être été supprimée de ton suivi." />
      </Screen>
    )
  }

  return <ApplicationForm key={existing?.id ?? 'nouvelle'} existing={existing} prefill={prefill} />
}
