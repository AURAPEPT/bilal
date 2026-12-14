import AsyncStorage from '@react-native-async-storage/async-storage'
import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { notificationsMock, resetNotificationsMock } from '../notificationsMock'
import { forgetPersistedInstances } from '../persisted'
import {
  EMPTY_SUIVI,
  SUIVI_KEY_PREFIX,
  WEEKLY_GOAL,
  addApplication,
  applyStatusDefaults,
  clearSuivi,
  findByOffer,
  isFollowUpDue,
  parseSuivi,
  removeApplication,
  setWeeklyGoal,
  sortApplications,
  suiviStorageKey,
  suiviStore,
  updateApplication,
  validateApplicationInput,
  type Application,
  type ApplicationInput,
  type SuiviData,
} from '../store'

jest.mock('expo-notifications', () => require('../notificationsMock').notificationsMock)

function app(overrides: Partial<Application> = {}): Application {
  return {
    id: 'a1',
    company: 'Boulangerie Martin',
    title: 'Vendeur·se',
    contract: 'cdi',
    url: 'https://exemple.fr/offre',
    status: 'envoyee',
    sentOn: '2026-12-07',
    followUpOn: '2026-12-14',
    remind: true,
    reminderId: null,
    notes: '',
    offerId: null,
    createdAt: '2026-12-07T09:00:00.000Z',
    updatedAt: '2026-12-07T09:00:00.000Z',
    interview: null,
    history: [],
    ...overrides,
  }
}

const input = (overrides: Partial<ApplicationInput> = {}): ApplicationInput => ({
  company: 'Boulangerie Martin',
  title: 'Vendeur·se',
  contract: null,
  url: '',
  status: 'envoyee',
  sentOn: '2026-12-07',
  followUpOn: '2026-12-14',
  remind: true,
  notes: '',
  ...overrides,
})

beforeEach(async () => {
  forgetPersistedInstances()
  await AsyncStorage.clear()
  resetNotificationsMock()
})

describe('parseSuivi', () => {
  it('garde un suivi valide tel quel', () => {
    const data: SuiviData = {
      version: 2,
      weeklyGoal: 5,
      goalMetWeek: '2026-12-07',
      applications: [
        app({
          status: 'entretien',
          interview: { on: '2026-12-15', time: '14:30', place: 'En visio', remind: true, reminderId: 'r-1' },
          history: [
            { status: 'envoyee', on: '2026-12-07' },
            { status: 'entretien', on: '2026-12-10' },
          ],
        }),
      ],
    }
    expect(parseSuivi(JSON.parse(JSON.stringify(data)))).toEqual(data)
  })

  it('données corrompues, format ou version inconnus → suivi vide, sans erreur', () => {
    expect(parseSuivi(null)).toEqual(EMPTY_SUIVI)
    expect(parseSuivi('n’importe quoi')).toEqual(EMPTY_SUIVI)
    expect(parseSuivi({ version: 3, weeklyGoal: 3, applications: [app()] })).toEqual(EMPTY_SUIVI)
    expect(parseSuivi({ version: 1, applications: 'pas une liste' })).toEqual(EMPTY_SUIVI)
  })

  it('entretien ou historique invalide : vidé, la candidature reste', () => {
    const parsed = parseSuivi({
      version: 2,
      weeklyGoal: 3,
      goalMetWeek: 'pas une date',
      applications: [
        { ...app({ id: 'i1' }), interview: { on: '2026-12-15', time: '25:00', place: 'Paris', remind: true, reminderId: null } },
        { ...app({ id: 'i2' }), interview: { on: '2026-12-15', time: null, place: 'x'.repeat(101), remind: true, reminderId: null } },
        { ...app({ id: 'h1' }), history: [{ status: 'envoyee', on: '2026-12-07' }, { status: 'inconnu', on: '2026-12-08' }, 'n’importe quoi'] },
        { ...app({ id: 'h2' }), history: 'pas une liste' },
      ],
    })
    expect(parsed.goalMetWeek).toBeNull()
    expect(parsed.applications.map((item) => item.id)).toEqual(['i1', 'i2', 'h1', 'h2'])
    expect(parsed.applications.map((item) => item.interview)).toEqual([null, null, null, null])
    expect(parsed.applications[2]?.history).toEqual([{ status: 'envoyee', on: '2026-12-07' }])
    expect(parsed.applications[3]?.history).toEqual([])
  })

  it('ignore les candidatures invalides ou en double, objectif invalide → objectif par défaut', () => {
    const parsed = parseSuivi({
      version: 2,
      weeklyGoal: 999,
      applications: [
        app(),
        app({ id: 'a1', company: 'Doublon' }),
        { ...app({ id: 'a2' }), status: 'inconnu' },
        { ...app({ id: 'a3' }), url: 'http://pas-securise.fr' },
        { ...app({ id: 'a4' }), sentOn: '07/12/2026' },
        { ...app({ id: 'a5' }), company: '   ' },
        42,
        app({ id: 'a6', url: null, contract: null }),
      ],
    })
    expect(parsed.weeklyGoal).toBe(WEEKLY_GOAL.default)
    expect(parsed.applications.map((item) => item.id)).toEqual(['a1', 'a6'])
    expect(parsed.applications[0]?.company).toBe('Boulangerie Martin')
  })
})

describe('validateApplicationInput', () => {
  it('nettoie les champs et accepte un lien https', () => {
    const result = validateApplicationInput(input({ company: '  Boulangerie   Martin ', url: ' https://exemple.fr/offre ', notes: ' à relancer \r\n' }))
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value.company).toBe('Boulangerie Martin')
      expect(result.value.url).toBe('https://exemple.fr/offre')
      expect(result.value.notes).toBe('à relancer')
    }
  })

  it('messages en français, champ par champ', () => {
    const result = validateApplicationInput(input({ company: ' ', title: '', url: 'http://exemple.fr', sentOn: '2026-12-10', followUpOn: '2026-12-09' }))
    expect(result).toEqual({
      ok: false,
      errors: {
        company: 'Indique l’entreprise (ou l’agence).',
        title: 'Indique le poste visé.',
        url: 'Le lien doit commencer par https:// (adresse sécurisée).',
        followUpOn: 'La relance ne peut pas être avant l’envoi.',
      },
    })
  })
})

describe('applyStatusDefaults', () => {
  it('« Envoyée » sans date : envoyée aujourd’hui, relance à J+7 (même à cheval sur deux mois)', () => {
    expect(applyStatusDefaults({ status: 'envoyee', sentOn: null, followUpOn: null }, '2026-12-28')).toEqual({
      status: 'envoyee',
      sentOn: '2026-12-28',
      followUpOn: '2027-01-04',
    })
  })

  it('« Envoyée » garde les dates choisies', () => {
    expect(applyStatusDefaults({ status: 'envoyee', sentOn: '2026-12-01', followUpOn: '2026-12-20' }, '2026-12-10')).toEqual({
      status: 'envoyee',
      sentOn: '2026-12-01',
      followUpOn: '2026-12-20',
    })
  })

  it('« Relancée » : prochaine relance à J+7 si la date prévue est passée', () => {
    expect(applyStatusDefaults({ status: 'relancee', sentOn: '2026-12-01', followUpOn: '2026-12-08' }, '2026-12-10').followUpOn).toBe('2026-12-17')
    expect(applyStatusDefaults({ status: 'relancee', sentOn: '2026-12-01', followUpOn: '2026-12-15' }, '2026-12-10').followUpOn).toBe('2026-12-15')
  })

  it('autres statuts : inchangés', () => {
    const value = { status: 'entretien' as const, sentOn: null, followUpOn: null }
    expect(applyStatusDefaults(value, '2026-12-10')).toBe(value)
  })
})

describe('opérations', () => {
  it('ajout en tête, modification, suppression, objectif borné, recherche par offre', () => {
    let data = addApplication(EMPTY_SUIVI, app({ id: 'a1' }))
    data = addApplication(data, app({ id: 'a2', offerId: 'offre-1' }))
    expect(data.applications.map((item) => item.id)).toEqual(['a2', 'a1'])

    const now = new Date('2026-12-10T10:00:00Z')
    data = updateApplication(data, 'a1', { status: 'entretien' }, now)
    expect(data.applications.find((item) => item.id === 'a1')).toMatchObject({ status: 'entretien', updatedAt: now.toISOString() })

    expect(findByOffer(data, 'offre-1')?.id).toBe('a2')
    expect(findByOffer(data, 'offre-2')).toBeUndefined()

    data = removeApplication(data, 'a2')
    expect(data.applications.map((item) => item.id)).toEqual(['a1'])

    expect(setWeeklyGoal(data, 0).weeklyGoal).toBe(WEEKLY_GOAL.min)
    expect(setWeeklyGoal(data, 50).weeklyGoal).toBe(WEEKLY_GOAL.max)
    expect(setWeeklyGoal(data, 4).weeklyGoal).toBe(4)
  })

  it('à relancer d’abord, puis les plus récentes', () => {
    const due = app({ id: 'due', followUpOn: '2026-12-10', updatedAt: '2026-12-01T00:00:00.000Z' })
    const recent = app({ id: 'recent', followUpOn: '2026-12-20', updatedAt: '2026-12-09T00:00:00.000Z' })
    const old = app({ id: 'old', status: 'refus', followUpOn: '2026-12-01', updatedAt: '2026-12-02T00:00:00.000Z' })
    expect(isFollowUpDue(due, '2026-12-10')).toBe(true)
    expect(isFollowUpDue(old, '2026-12-10')).toBe(false)
    expect(sortApplications([old, recent, due], '2026-12-10').map((item) => item.id)).toEqual(['due', 'recent', 'old'])
  })
})

describe('stockage sur le téléphone', () => {
  it('enregistre puis relit (nouvelle session)', async () => {
    await suiviStore('u1').update((data) => addApplication(data, app()))
    forgetPersistedInstances()
    const reloaded = await suiviStore('u1').load()
    expect(reloaded.applications).toHaveLength(1)
    expect(reloaded.applications[0]?.company).toBe('Boulangerie Martin')
  })

  it('JSON illisible → suivi vide, sans erreur', async () => {
    await AsyncStorage.setItem(suiviStorageKey('u1'), '{pas du json')
    expect(await suiviStore('u1').load()).toEqual(EMPTY_SUIVI)
  })

  it('un suivi par compte', async () => {
    await suiviStore('u1').update((data) => addApplication(data, app()))
    expect((await suiviStore('u2').load()).applications).toHaveLength(0)
  })
})

describe('clearSuivi', () => {
  it('efface le suivi d’un compte et annule ses rappels', async () => {
    await suiviStore('u1').update((data) => addApplication(data, app({ reminderId: 'rappel-a1' })))
    await suiviStore('u2').update((data) => addApplication(data, app({ id: 'b1' })))
    notificationsMock.getAllScheduledNotificationsAsync.mockResolvedValue([
      { identifier: 'perdu', content: { data: { source: 'entre-deux-suivi', userId: 'u1' } } },
      { identifier: 'autre-compte', content: { data: { source: 'entre-deux-suivi', userId: 'u2' } } },
      { identifier: 'autre-appli', content: { data: { source: 'ailleurs' } } },
    ])

    await clearSuivi('u1')

    expect(await AsyncStorage.getItem(suiviStorageKey('u1'))).toBeNull()
    expect(suiviStore('u1').getSnapshot().value).toEqual(EMPTY_SUIVI)
    expect((await suiviStore('u2').load()).applications).toHaveLength(1)
    const cancelled = notificationsMock.cancelScheduledNotificationAsync.mock.calls.map(([id]) => id)
    expect(cancelled.sort()).toEqual(['perdu', 'rappel-a1'])
  })

  it('sans argument : tout le suivi de l’appareil, sans toucher au reste', async () => {
    await suiviStore('u1').update((data) => addApplication(data, app()))
    await suiviStore('u2').update((data) => addApplication(data, app()))
    await AsyncStorage.setItem('entre-deux:autre', 'garde-moi')

    await clearSuivi()

    const keys = await AsyncStorage.getAllKeys()
    expect(keys.filter((key) => key.startsWith(SUIVI_KEY_PREFIX))).toEqual([])
    expect(await AsyncStorage.getItem('entre-deux:autre')).toBe('garde-moi')
  })

  it('ne lève pas si l’annulation des rappels échoue', async () => {
    await suiviStore('u1').update((data) => addApplication(data, app({ reminderId: 'r' })))
    notificationsMock.cancelScheduledNotificationAsync.mockRejectedValue(new Error('natif'))
    notificationsMock.getAllScheduledNotificationsAsync.mockRejectedValue(new Error('natif'))
    await expect(clearSuivi('u1')).resolves.toBeUndefined()
    expect(await AsyncStorage.getItem(suiviStorageKey('u1'))).toBeNull()
  })
})
