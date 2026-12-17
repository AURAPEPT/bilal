// Propriétaire : MOBILE-TAFF
/**
 * « Prépare ton entretien » (feuille, voir routes.ts) : ouverte depuis une candidature au statut
 * « Entretien » (`id` facultatif). Fiche entretien, liste de contrôle et « Entraîne-toi ».
 * Agent v1.1 : SUIVI.
 */
import { useLocalSearchParams } from 'expo-router'
import { PrepareInterview } from '@/features/outils/PrepareInterview'

export default function PrepareInterviewScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>()
  return <PrepareInterview applicationId={typeof id === 'string' ? id : undefined} />
}
