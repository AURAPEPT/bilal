import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import { Platform } from 'react-native'
import { DENIED, GRANTED, UNDETERMINED, notificationsMock, resetNotificationsMock } from '../notificationsMock'
import { REMINDER_HOUR, REMINDER_SOURCE, reminderDate, reminderPermission, syncReminder } from '../reminders'

jest.mock('expo-notifications', () => require('../notificationsMock').notificationsMock)

// Le 10 décembre 2026 à 9 h (heure locale).
const NOW = new Date(2026, 11, 10, 9, 0, 0)

const target = (overrides: Partial<Parameters<typeof syncReminder>[0]> = {}) => ({
  id: 'a1',
  company: 'Boulangerie Martin',
  title: 'Vendeur·se',
  status: 'envoyee' as const,
  followUpOn: '2026-12-17',
  remind: true,
  reminderId: null,
  ...overrides,
})

beforeEach(() => resetNotificationsMock())

describe('reminderDate', () => {
  it('le jour de la relance à 10 h, heure locale', () => {
    const at = reminderDate(target(), NOW)
    expect(at).toEqual(new Date(2026, 11, 17, REMINDER_HOUR, 0, 0))
  })

  it('aujourd’hui avant 10 h : rappel ; après 10 h : plus de rappel', () => {
    expect(reminderDate(target({ followUpOn: '2026-12-10' }), NOW)).toEqual(new Date(2026, 11, 10, REMINDER_HOUR))
    expect(reminderDate(target({ followUpOn: '2026-12-10' }), new Date(2026, 11, 10, 11))).toBeNull()
  })

  it('pas de rappel : désactivé, sans date, statut sans relance', () => {
    expect(reminderDate(target({ remind: false }), NOW)).toBeNull()
    expect(reminderDate(target({ followUpOn: null }), NOW)).toBeNull()
    expect(reminderDate(target({ status: 'entretien' }), NOW)).toBeNull()
    expect(reminderDate(target({ status: 'embauche' }), NOW)).toBeNull()
    expect(reminderDate(target({ status: 'relancee' }), NOW)).not.toBeNull()
  })
})

describe('syncReminder', () => {
  it('autorisé : programme un rappel à date (DATE) avec la source du suivi', async () => {
    const result = await syncReminder(target(), { userId: 'u1', now: NOW })
    expect(result).toEqual({ reminderId: 'rappel-1', outcome: 'scheduled' })
    expect(notificationsMock.requestPermissionsAsync).not.toHaveBeenCalled()
    const request = notificationsMock.scheduleNotificationAsync.mock.calls[0]?.[0] as {
      content: { title: string; body: string; data: Record<string, unknown> }
      trigger: { type: string; date: Date }
    }
    expect(request.trigger).toEqual({ type: 'date', date: new Date(2026, 11, 17, REMINDER_HOUR) })
    expect(request.content.data).toEqual({ source: REMINDER_SOURCE, applicationId: 'a1', userId: 'u1' })
    expect(request.content.body).toContain('Boulangerie Martin')
  })

  it('annule l’ancien rappel avant d’en programmer un nouveau, ou quand il n’y en a plus besoin', async () => {
    await syncReminder(target({ reminderId: 'ancien' }), { userId: 'u1', now: NOW })
    expect(notificationsMock.cancelScheduledNotificationAsync).toHaveBeenCalledWith('ancien')

    const result = await syncReminder(target({ reminderId: 'ancien-2', status: 'refus' }), { userId: 'u1', now: NOW })
    expect(notificationsMock.cancelScheduledNotificationAsync).toHaveBeenCalledWith('ancien-2')
    expect(result).toEqual({ reminderId: null, outcome: 'none' })
  })

  it('première fois : explique d’abord ; « Pas maintenant » → aucune demande à iOS', async () => {
    resetNotificationsMock(UNDETERMINED)
    const explain = jest.fn(async () => false)
    const result = await syncReminder(target(), { userId: 'u1', now: NOW, explain })
    expect(explain).toHaveBeenCalledTimes(1)
    expect(notificationsMock.requestPermissionsAsync).not.toHaveBeenCalled()
    expect(result).toEqual({ reminderId: null, outcome: 'declined' })
  })

  it('première fois, « Continuer » puis accepté → rappel programmé', async () => {
    resetNotificationsMock(UNDETERMINED)
    const result = await syncReminder(target(), { userId: 'u1', now: NOW, explain: async () => true })
    expect(notificationsMock.requestPermissionsAsync).toHaveBeenCalledWith({ ios: { allowAlert: true, allowSound: true, allowBadge: false } })
    expect(result.outcome).toBe('scheduled')
  })

  it('refusé dans iOS : rien ne casse, pas de rappel, pas de nouvelle demande', async () => {
    resetNotificationsMock(DENIED)
    const explain = jest.fn(async () => true)
    const result = await syncReminder(target(), { userId: 'u1', now: NOW, explain })
    expect(result).toEqual({ reminderId: null, outcome: 'denied' })
    expect(explain).not.toHaveBeenCalled()
    expect(notificationsMock.scheduleNotificationAsync).not.toHaveBeenCalled()
  })

  it('autorisation provisoire d’iOS : acceptée', async () => {
    resetNotificationsMock({ granted: false, status: 'granted', canAskAgain: true, ios: { status: 3 } })
    expect(await reminderPermission()).toBe('granted')
  })

  it('module en erreur : « unavailable », sans lever', async () => {
    notificationsMock.getPermissionsAsync.mockRejectedValue(new Error('natif'))
    expect(await syncReminder(target(), { userId: 'u1', now: NOW })).toEqual({ reminderId: null, outcome: 'unavailable' })
    resetNotificationsMock(GRANTED)
    notificationsMock.scheduleNotificationAsync.mockRejectedValue(new Error('natif'))
    expect(await syncReminder(target(), { userId: 'u1', now: NOW })).toEqual({ reminderId: null, outcome: 'unavailable' })
  })

  describe('sur le web', () => {
    const original = Platform.OS
    beforeEach(() => {
      Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'web' })
    })
    afterEach(() => {
      Object.defineProperty(Platform, 'OS', { configurable: true, get: () => original })
    })

    it('aucun rappel, aucune erreur, aucun appel natif', async () => {
      const result = await syncReminder(target({ reminderId: 'x' }), { userId: 'u1', now: NOW })
      expect(result).toEqual({ reminderId: null, outcome: 'unavailable' })
      expect(notificationsMock.getPermissionsAsync).not.toHaveBeenCalled()
      expect(notificationsMock.cancelScheduledNotificationAsync).not.toHaveBeenCalled()
      expect(notificationsMock.scheduleNotificationAsync).not.toHaveBeenCalled()
    })
  })
})
