/**
 * Entretiens : rappel la veille à 18 h (seulement s'il est à venir), même format de données que
 * les rappels de relance (toucher ouvre la candidature), annulation au changement de statut, à la
 * suppression et à l'effacement du suivi. Historique des statuts et objectif de la semaine.
 */
import AsyncStorage from '@react-native-async-storage/async-storage'
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import { act, renderHook } from '@testing-library/react-native'
import { notificationsMock, resetNotificationsMock } from '../notificationsMock'
import { forgetPersistedInstances } from '../persisted'
import { reminderTarget } from '../reminderTaps'
import { INTERVIEW_REMINDER_HOUR, REMINDER_SOURCE, interviewReminderContent, interviewReminderDate, syncInterviewReminder } from '../reminders'
import { clearSuivi, suiviStore, withStatusEvent, type Application, type ApplicationInput } from '../store'
import { reminderMessage, useSuivi } from '../useSuivi'

jest.mock('expo-notifications', () => require('../notificationsMock').notificationsMock)
let mockUuid = 0
jest.mock('expo-crypto', () => ({ randomUUID: () => `id-${++mockUuid}` }))
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { id: 'moi' }, profile: null }) }))
const mockAskReview = jest.fn<(moment: string) => Promise<boolean>>(async () => false)
jest.mock('@/features/croissance/review', () => ({ maybeAskForReview: (moment: string) => mockAskReview(moment) }))

// Jeudi 10 décembre 2026 à 9 h (heure locale).
const NOW = new Date(2026, 11, 10, 9, 0, 0)

const interviewApp = (overrides: Partial<Parameters<typeof syncInterviewReminder>[0]> = {}) => ({
  id: 'a1',
  company: 'Boulangerie Martin',
  title: 'Vendeur·se',
  status: 'entretien' as const,
  interview: { on: '2026-12-15', time: '14:30', remind: true, reminderId: null },
  ...overrides,
})

const input = (overrides: Partial<ApplicationInput> = {}): ApplicationInput => ({
  company: 'Boulangerie Martin',
  title: 'Vendeur·se',
  contract: null,
  url: '',
  status: 'entretien',
  sentOn: '2026-12-07',
  followUpOn: null,
  remind: true,
  notes: '',
  interview: { on: '2026-12-15', time: '14:30', place: 'En visio', remind: true },
  ...overrides,
})

beforeEach(async () => {
  forgetPersistedInstances()
  await AsyncStorage.clear()
  resetNotificationsMock()
  mockAskReview.mockClear()
  mockUuid = 0
})

afterEach(() => {
  jest.useRealTimers()
})

describe('interviewReminderDate', () => {
  it('la veille à 18 h, heure locale (même à cheval sur deux mois)', () => {
    expect(interviewReminderDate(interviewApp(), NOW)).toEqual(new Date(2026, 11, 14, INTERVIEW_REMINDER_HOUR, 0, 0))
    const firstOfMonth = interviewApp({ interview: { on: '2027-01-01', time: null, remind: true, reminderId: null } })
    expect(interviewReminderDate(firstOfMonth, NOW)).toEqual(new Date(2026, 11, 31, INTERVIEW_REMINDER_HOUR))
  })

  it('seulement si ce moment est encore à venir', () => {
    // Entretien demain : rappel ce soir à 18 h ; à 19 h, c'est trop tard.
    const tomorrow = interviewApp({ interview: { on: '2026-12-11', time: '09:00', remind: true, reminderId: null } })
    expect(interviewReminderDate(tomorrow, NOW)).toEqual(new Date(2026, 11, 10, 18))
    expect(interviewReminderDate(tomorrow, new Date(2026, 11, 10, 19))).toBeNull()
    // Entretien aujourd'hui ou passé : pas de rappel.
    expect(interviewReminderDate(interviewApp({ interview: { on: '2026-12-10', time: '16:00', remind: true, reminderId: null } }), NOW)).toBeNull()
    expect(interviewReminderDate(interviewApp({ interview: { on: '2026-12-01', time: null, remind: true, reminderId: null } }), NOW)).toBeNull()
  })

  it('pas de rappel : désactivé, pas d’entretien noté, statut autre que « Entretien »', () => {
    expect(interviewReminderDate(interviewApp({ interview: { on: '2026-12-15', time: null, remind: false, reminderId: null } }), NOW)).toBeNull()
    expect(interviewReminderDate(interviewApp({ interview: null }), NOW)).toBeNull()
    expect(interviewReminderDate(interviewApp({ status: 'refus' }), NOW)).toBeNull()
    expect(interviewReminderDate(interviewApp({ status: 'embauche' }), NOW)).toBeNull()
  })

  it('texte du rappel : heure si connue, ton doux', () => {
    expect(interviewReminderContent(interviewApp())).toEqual({
      title: 'Entretien demain',
      body: 'Demain à 14 h 30 chez Boulangerie Martin (Vendeur·se). Prends un moment ce soir pour relire tes notes, puis repose-toi. Tu vas gérer.',
    })
    expect(interviewReminderContent(interviewApp({ interview: { on: '2026-12-15', time: null, remind: true, reminderId: null } })).body).toMatch(/^Demain chez /)
  })
})

describe('syncInterviewReminder', () => {
  it('programme une notification DATE avec les données des rappels du suivi (toucher → candidature)', async () => {
    const result = await syncInterviewReminder(interviewApp(), { userId: 'moi', now: NOW })
    expect(result).toEqual({ reminderId: 'rappel-1', outcome: 'scheduled' })
    const request = notificationsMock.scheduleNotificationAsync.mock.calls[0]?.[0] as { content: { data: Record<string, unknown> }; trigger: unknown }
    expect(request.trigger).toEqual({ type: 'date', date: new Date(2026, 11, 14, 18) })
    expect(request.content.data).toEqual({ source: REMINDER_SOURCE, applicationId: 'a1', userId: 'moi' })
    expect(reminderTarget(request.content.data, 'moi')).toBe('/taff/candidature?id=a1')
  })

  it('annule l’ancien rappel, et n’en reprogramme pas quand le statut change', async () => {
    const result = await syncInterviewReminder(interviewApp({ status: 'refus', interview: { on: '2026-12-15', time: null, remind: true, reminderId: 'ancien' } }), {
      userId: 'moi',
      now: NOW,
    })
    expect(notificationsMock.cancelScheduledNotificationAsync).toHaveBeenCalledWith('ancien')
    expect(notificationsMock.scheduleNotificationAsync).not.toHaveBeenCalled()
    expect(result).toEqual({ reminderId: null, outcome: 'none' })
  })
})

describe('historique des statuts', () => {
  it('ajoute un événement par changement, garde les 30 derniers', () => {
    expect(withStatusEvent([], 'envoyee', '2026-12-01')).toEqual([{ status: 'envoyee', on: '2026-12-01' }])
    const same = withStatusEvent([{ status: 'relancee', on: '2026-12-08' }], 'relancee', '2026-12-08')
    expect(same).toHaveLength(1)
    const many = Array.from({ length: 40 }, (_, index) => index).reduce<ReturnType<typeof withStatusEvent>>(
      (history, index) => withStatusEvent(history, index % 2 ? 'relancee' : 'envoyee', `2026-11-${String((index % 28) + 1).padStart(2, '0')}`),
      [],
    )
    expect(many).toHaveLength(30)
  })
})

async function renderSuivi() {
  const hook = await renderHook(() => useSuivi())
  await act(async () => {})
  return hook
}

async function storedApp(id: string): Promise<Application | undefined> {
  forgetPersistedInstances()
  return (await suiviStore('moi').load()).applications.find((app) => app.id === id)
}

describe('useSuivi : entretiens', () => {
  it('enregistrer un entretien programme le rappel de la veille et note l’historique', async () => {
    jest.useFakeTimers({ now: NOW, doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] })
    const { result } = await renderSuivi()
    let saved: Awaited<ReturnType<typeof result.current.save>> | undefined
    await act(async () => {
      saved = await result.current.save(input())
    })
    if (!saved?.ok) throw new Error('enregistrement refusé')
    expect(saved.outcome).toBe('scheduled')
    expect(saved.application.interview).toEqual({ on: '2026-12-15', time: '14:30', place: 'En visio', remind: true, reminderId: 'rappel-1' })
    expect(saved.application.reminderId).toBeNull()
    expect(saved.application.history).toEqual([{ status: 'entretien', on: '2026-12-10' }])
    expect(reminderMessage(saved.outcome, saved.application)).toBe('Rappel programmé la veille de l’entretien, lun. 14 déc. à 18 h.')
    expect((await storedApp('id-1'))?.interview?.reminderId).toBe('rappel-1')
  })

  it('changer de statut annule le rappel d’entretien et garde l’entretien pour le récap', async () => {
    jest.useFakeTimers({ now: NOW, doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] })
    const { result } = await renderSuivi()
    await act(async () => {
      await result.current.save(input())
    })
    await act(async () => {
      await result.current.setStatus('id-1', 'refus')
    })
    expect(notificationsMock.cancelScheduledNotificationAsync).toHaveBeenCalledWith('rappel-1')
    const app = await storedApp('id-1')
    expect(app?.status).toBe('refus')
    expect(app?.interview).toMatchObject({ on: '2026-12-15', place: 'En visio', reminderId: null })
    expect(app?.history.map((event) => event.status)).toEqual(['entretien', 'refus'])
  })

  it('retirer la date de l’entretien annule son rappel', async () => {
    jest.useFakeTimers({ now: NOW, doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] })
    const { result } = await renderSuivi()
    await act(async () => {
      await result.current.save(input())
    })
    await act(async () => {
      await result.current.save(input({ interview: null }), 'id-1')
    })
    expect(notificationsMock.cancelScheduledNotificationAsync).toHaveBeenCalledWith('rappel-1')
    expect((await storedApp('id-1'))?.interview).toBeNull()
  })

  it('modifier sans toucher à l’entretien le garde (champ absent)', async () => {
    jest.useFakeTimers({ now: NOW, doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] })
    const { result } = await renderSuivi()
    await act(async () => {
      await result.current.save(input())
    })
    const { interview: _omitted, ...withoutInterview } = input({ notes: 'Apporter le CV' })
    void _omitted
    await act(async () => {
      await result.current.save(withoutInterview, 'id-1')
    })
    const app = await storedApp('id-1')
    expect(app?.notes).toBe('Apporter le CV')
    expect(app?.interview).toMatchObject({ on: '2026-12-15', time: '14:30', place: 'En visio', reminderId: 'rappel-2' })
  })

  it('supprimer annule les deux rappels (relance et entretien)', async () => {
    jest.useFakeTimers({ now: NOW, doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] })
    await suiviStore('moi').update((data) => ({
      ...data,
      applications: [
        {
          id: 'x1',
          company: 'Martin',
          title: 'Vendeur',
          contract: null,
          url: null,
          status: 'entretien',
          sentOn: '2026-12-01',
          followUpOn: '2026-12-08',
          remind: true,
          reminderId: 'rappel-relance',
          notes: '',
          offerId: null,
          createdAt: '2026-12-01T08:00:00.000Z',
          updatedAt: '2026-12-01T08:00:00.000Z',
          interview: { on: '2026-12-15', time: null, place: '', remind: true, reminderId: 'rappel-entretien' },
          history: [],
        },
      ],
    }))
    const { result } = await renderSuivi()
    await act(async () => {
      await result.current.remove('x1')
    })
    const cancelled = notificationsMock.cancelScheduledNotificationAsync.mock.calls.map(([id]) => id)
    expect(cancelled.sort()).toEqual(['rappel-entretien', 'rappel-relance'])
  })

  it('« Tout effacer » annule les rappels d’entretien connus et ceux dont l’identifiant est perdu', async () => {
    await suiviStore('moi').update((data) => ({
      ...data,
      applications: [
        {
          id: 'x1',
          company: 'Martin',
          title: 'Vendeur',
          contract: null,
          url: null,
          status: 'entretien',
          sentOn: '2026-12-01',
          followUpOn: null,
          remind: true,
          reminderId: null,
          notes: '',
          offerId: null,
          createdAt: '2026-12-01T08:00:00.000Z',
          updatedAt: '2026-12-01T08:00:00.000Z',
          interview: { on: '2026-12-15', time: null, place: '', remind: true, reminderId: 'rappel-entretien' },
          history: [],
        },
      ],
    }))
    notificationsMock.getAllScheduledNotificationsAsync.mockResolvedValue([
      { identifier: 'perdu-entretien', content: { data: { source: REMINDER_SOURCE, applicationId: 'x1', userId: 'moi' } } },
    ])
    await clearSuivi('moi')
    const cancelled = notificationsMock.cancelScheduledNotificationAsync.mock.calls.map(([id]) => id)
    expect(cancelled.sort()).toEqual(['perdu-entretien', 'rappel-entretien'])
  })
})

describe('useSuivi : objectif de la semaine', () => {
  it('atteint : `goalMet` une seule fois par semaine, et demande d’avis « goal_met »', async () => {
    jest.useFakeTimers({ now: NOW, doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] })
    const { result } = await renderSuivi()
    await act(async () => {
      await result.current.setGoal(2)
    })
    const sent = (company: string) => input({ company, status: 'envoyee', sentOn: '2026-12-10', followUpOn: '2026-12-17', interview: null })
    const outcomes: boolean[] = []
    for (const company of ['A', 'B', 'C']) {
      await act(async () => {
        const saved = await result.current.save(sent(company))
        outcomes.push(saved.ok && saved.goalMet)
      })
    }
    expect(outcomes).toEqual([false, true, false])
    expect(mockAskReview).toHaveBeenCalledTimes(1)
    expect(mockAskReview).toHaveBeenCalledWith('goal_met')
    expect(result.current.data.goalMetWeek).toBe('2026-12-07')
  })
})
