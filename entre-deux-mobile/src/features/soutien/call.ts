/**
 * Appel (ou SMS) en un geste vers une ligne de « Besoin de parler ? ».
 *
 * N'accepte QUE les numéros de `SUPPORT_LINES` (lines.ts) : tout autre numéro est refusé sans
 * rien ouvrir. iOS affiche sa propre confirmation avant d'appeler. Sans téléphone (iPad sans
 * forfait, simulateur), l'ouverture échoue : l'écran affiche alors le numéro à composer.
 */
import { Linking } from 'react-native'
import { supportUri, type SupportChannel } from './lines'

export type CallOutcome = 'opened' | 'refused' | 'failed'

export async function callSupportNumber(number: string, channel: SupportChannel = 'tel'): Promise<CallOutcome> {
  const uri = supportUri(number, channel)
  if (!uri) return 'refused'
  try {
    await Linking.openURL(uri)
    return 'opened'
  } catch {
    return 'failed'
  }
}
