/**
 * Simulation d'expo-notifications pour les tests du suivi (aucun accès natif).
 * Utilisation (tests seulement) : `jest.mock('expo-notifications', () => require('../notificationsMock').notificationsMock)`.
 */
import { jest } from '@jest/globals'

type Permission = { granted: boolean; status: string; canAskAgain: boolean; ios?: { status: number } }
type Scheduled = { identifier: string; content: { data: Record<string, unknown> } }

export const notificationsMock = {
  PermissionStatus: { GRANTED: 'granted', UNDETERMINED: 'undetermined', DENIED: 'denied' },
  IosAuthorizationStatus: { NOT_DETERMINED: 0, DENIED: 1, AUTHORIZED: 2, PROVISIONAL: 3, EPHEMERAL: 4 },
  SchedulableTriggerInputTypes: { DATE: 'date' },
  getPermissionsAsync: jest.fn<() => Promise<Permission>>(),
  requestPermissionsAsync: jest.fn<(options?: unknown) => Promise<Permission>>(),
  scheduleNotificationAsync: jest.fn<(request: unknown) => Promise<string>>(),
  cancelScheduledNotificationAsync: jest.fn<(id: string) => Promise<void>>(),
  getAllScheduledNotificationsAsync: jest.fn<() => Promise<Scheduled[]>>(),
}

export const GRANTED: Permission = { granted: true, status: 'granted', canAskAgain: true }
export const UNDETERMINED: Permission = { granted: false, status: 'undetermined', canAskAgain: true }
export const DENIED: Permission = { granted: false, status: 'denied', canAskAgain: false }

/** Valeurs par défaut : autorisé, rien de programmé. */
export function resetNotificationsMock(permission: Permission = GRANTED): void {
  notificationsMock.getPermissionsAsync.mockReset().mockResolvedValue(permission)
  notificationsMock.requestPermissionsAsync.mockReset().mockResolvedValue(GRANTED)
  let next = 0
  notificationsMock.scheduleNotificationAsync.mockReset().mockImplementation(async () => `rappel-${++next}`)
  notificationsMock.cancelScheduledNotificationAsync.mockReset().mockResolvedValue(undefined)
  notificationsMock.getAllScheduledNotificationsAsync.mockReset().mockResolvedValue([])
}
