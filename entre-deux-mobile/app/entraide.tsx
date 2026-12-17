// Propriétaire : MOBILE-FIL
/**
 * « Qui peut m'aider ? » (Coups de pouce, v1.1 : COMMU) : membres qui proposent leur aide sur un
 * sujet, éventuellement dans une ville. Paramètres facultatifs : `sujet` (cv, lettre, entretien,
 * demarches, informatique, permis, langues, orientation) et `ville`.
 *   router.push({ pathname: '/entraide', params: { sujet: 'cv' } })
 * Déclaré dans src/features/coquille/routes.ts (garde de session).
 */
import { useLocalSearchParams } from 'expo-router'
import { topicFromParam } from '@/features/recherche/helpers'
import { HelpersSearch } from '@/features/recherche/HelpersSearch'

export default function Entraide() {
  const params = useLocalSearchParams<{ sujet?: string; ville?: string }>()
  const city = Array.isArray(params.ville) ? params.ville[0] : params.ville
  return <HelpersSearch initialTopic={topicFromParam(params.sujet)} initialCity={city ?? ''} />
}
