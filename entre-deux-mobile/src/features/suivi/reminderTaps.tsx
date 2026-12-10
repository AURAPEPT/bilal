/**
 * Toucher un rappel de relance (notification locale de Mon suivi) ouvre la candidature concernée.
 * Monté à la racine (app/_layout.tsx) une fois la personne connectée, sur iPhone seulement :
 * les rappels n'existent pas sur le web.
 *
 * `useLastNotificationResponse` d'expo-notifications couvre aussi l'appli lancée par le toucher
 * (démarrage à froid) ; la réponse est ensuite effacée pour ne pas rouvrir l'écran au prochain rendu.
 */
import * as Notifications from 'expo-notifications'
import { router, type Href } from 'expo-router'
import { useEffect } from 'react'
import { REMINDER_SOURCE } from './reminders'

const SUIVI_HOME = '/taff?segment=suivi'
const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/

/**
 * Écran à ouvrir pour les données d'une notification, ou `null` si ce n'est pas un rappel de
 * Mon suivi. Un rappel programmé par un autre compte du même téléphone mène à la liste, jamais à
 * la candidature (le suivi est rangé par compte).
 */
export function reminderTarget(data: unknown, currentUserId: string | null): string | null {
  if (!data || typeof data !== 'object') return null
  const fields = data as Record<string, unknown>
  if (fields.source !== REMINDER_SOURCE) return null
  const { applicationId, userId } = fields
  if (typeof applicationId !== 'string' || !ID_PATTERN.test(applicationId)) return SUIVI_HOME
  if (typeof userId === 'string' && userId !== currentUserId) return SUIVI_HOME
  return `/taff/candidature?id=${encodeURIComponent(applicationId)}`
}

export function ReminderTapHandler({ userId }: { userId: string | null }) {
  const response = Notifications.useLastNotificationResponse()
  useEffect(() => {
    if (!response || response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return
    const target = reminderTarget(response.notification.request.content.data, userId)
    if (!target) return
    Notifications.clearLastNotificationResponse()
    router.push(target as Href)
  }, [response, userId])
  return null
}
