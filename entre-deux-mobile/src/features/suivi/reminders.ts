/**
 * Rappels de relance : notifications LOCALES programmées sur le téléphone (expo-notifications),
 * sans serveur ni jeton push (docs/ARCHITECTURE.md §2, app.config.ts : enableRemoteNotifications
 * à false).
 *
 * - L'autorisation est demandée au PREMIER rappel programmé, jamais au lancement, après une
 *   explication (`explain`) : l'appli dit pourquoi avant que la fenêtre d'iOS s'affiche.
 * - Sans autorisation, rien ne casse : la candidature est enregistrée, sans rappel.
 * - Web (export de test) : pas de rappel, sans erreur (`unavailable`).
 *
 * API vérifiée dans la doc Expo SDK 58 (docs.expo.dev/versions/v58.0.0/sdk/notifications, lue
 * le 10 décembre 2026) et dans les types installés (expo-notifications 58.1.11) :
 * `scheduleNotificationAsync({ content, trigger: { type: SchedulableTriggerInputTypes.DATE, date } })`
 * renvoie l'identifiant à passer à `cancelScheduledNotificationAsync`. Sans `setNotificationHandler`,
 * une notification reçue appli ouverte s'affiche quand même en bannière (même doc).
 */
import * as Notifications from 'expo-notifications'
import { IosAuthorizationStatus } from 'expo-notifications'
import { Platform } from 'react-native'
import { parseLocalDate, type LocalDate } from './dates'
import { FOLLOW_UP_STATUSES, type ApplicationStatus } from './statuses'

/** Heure du rappel, le jour de la relance (heure locale). */
export const REMINDER_HOUR = 10

/** Marque des notifications du suivi (pour les retrouver et les annuler). */
export const REMINDER_SOURCE = 'entre-deux-suivi'

type ReminderTarget = {
  id: string
  company: string
  title: string
  status: ApplicationStatus
  followUpOn: LocalDate | null
  remind: boolean
  reminderId: string | null
}

/**
 * Moment du rappel, ou null s'il n'y en a pas : rappel désactivé, pas de date, statut sans
 * relance (À envoyer, Entretien, Refus, Embauché·e) ou moment déjà passé.
 */
export function reminderDate(app: Pick<ReminderTarget, 'status' | 'followUpOn' | 'remind'>, now: Date): Date | null {
  if (!app.remind || !app.followUpOn || !FOLLOW_UP_STATUSES.includes(app.status)) return null
  const day = parseLocalDate(app.followUpOn)
  const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), REMINDER_HOUR, 0, 0, 0)
  return at.getTime() > now.getTime() + 60_000 ? at : null
}

export type ReminderPermission = 'granted' | 'undetermined' | 'denied' | 'unavailable'

function isAllowed(settings: Notifications.NotificationPermissionsStatus): boolean {
  return settings.granted || settings.ios?.status === IosAuthorizationStatus.PROVISIONAL
}

/** État de l'autorisation, sans rien demander. */
export async function reminderPermission(): Promise<ReminderPermission> {
  if (Platform.OS === 'web') return 'unavailable'
  try {
    const settings = await Notifications.getPermissionsAsync()
    if (isAllowed(settings)) return 'granted'
    if (settings.canAskAgain && settings.status === Notifications.PermissionStatus.UNDETERMINED) return 'undetermined'
    return 'denied'
  } catch {
    return 'unavailable'
  }
}

/** Fenêtre d'autorisation d'iOS (alertes et sons ; pas de pastille sur l'icône). */
async function requestPermission(): Promise<boolean> {
  try {
    const result = await Notifications.requestPermissionsAsync({
      ios: { allowAlert: true, allowSound: true, allowBadge: false },
    })
    return isAllowed(result)
  } catch {
    return false
  }
}

export function reminderContent(app: Pick<ReminderTarget, 'company' | 'title'>): { title: string; body: string } {
  return {
    title: 'Petit rappel de relance',
    body: `Ta candidature chez ${app.company} (${app.title}) : c’est le bon moment pour relancer, si tu le sens.`,
  }
}

/** Annule un rappel (sans erreur s'il n'existe plus). */
export async function cancelReminder(reminderId: string): Promise<void> {
  if (Platform.OS === 'web') return
  try {
    await Notifications.cancelScheduledNotificationAsync(reminderId)
  } catch {
    // Déjà parti ou introuvable : rien à faire.
  }
}

/** Annule les rappels du suivi encore programmés (d'un compte, ou de tous). */
export async function cancelSuiviReminders(userId?: string): Promise<void> {
  if (Platform.OS === 'web') return
  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync()
    const ours = scheduled.filter((request) => {
      const data = request.content.data as Record<string, unknown> | null | undefined
      return data?.source === REMINDER_SOURCE && (!userId || data.userId === userId)
    })
    await Promise.all(ours.map((request) => cancelReminder(request.identifier)))
  } catch {
    // Liste indisponible : les rappels connus ont déjà été annulés par leur identifiant.
  }
}

export type ReminderOutcome =
  /** Rappel programmé. */
  | 'scheduled'
  /** Pas de rappel à programmer (désactivé, date passée, statut sans relance). */
  | 'none'
  /** La personne a préféré ne pas activer les notifications maintenant. */
  | 'declined'
  /** Notifications refusées dans les réglages d'iOS. */
  | 'denied'
  /** Pas de rappel possible ici (web, module indisponible). */
  | 'unavailable'

export type SyncReminderOptions = {
  userId: string
  now?: Date
  /**
   * Appelé avant la toute première demande d'autorisation : explique le rappel et renvoie vrai
   * si la personne veut continuer (la fenêtre d'iOS s'affiche ensuite).
   */
  explain?: () => Promise<boolean>
}

/**
 * Met le rappel d'une candidature en accord avec ses données : annule l'ancien, puis programme
 * le nouveau s'il le faut. Renvoie le nouvel identifiant (ou null) à enregistrer.
 */
export async function syncReminder(app: ReminderTarget, options: SyncReminderOptions): Promise<{ reminderId: string | null; outcome: ReminderOutcome }> {
  if (app.reminderId) await cancelReminder(app.reminderId)
  const at = reminderDate(app, options.now ?? new Date())
  if (!at) return { reminderId: null, outcome: 'none' }

  let permission = await reminderPermission()
  if (permission === 'unavailable') return { reminderId: null, outcome: 'unavailable' }
  if (permission === 'undetermined') {
    const wants = options.explain ? await options.explain() : true
    if (!wants) return { reminderId: null, outcome: 'declined' }
    permission = (await requestPermission()) ? 'granted' : 'denied'
  }
  if (permission !== 'granted') return { reminderId: null, outcome: 'denied' }

  try {
    const reminderId = await Notifications.scheduleNotificationAsync({
      content: {
        ...reminderContent(app),
        sound: true,
        data: { source: REMINDER_SOURCE, applicationId: app.id, userId: options.userId },
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at },
    })
    return { reminderId, outcome: 'scheduled' }
  } catch {
    return { reminderId: null, outcome: 'unavailable' }
  }
}
