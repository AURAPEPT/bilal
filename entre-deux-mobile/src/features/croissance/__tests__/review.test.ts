import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { Platform } from 'react-native'
import {
  FIRST_OPEN_KEY,
  LAST_REVIEW_ASK_KEY,
  MIN_DAYS_BETWEEN_ASKS,
  MIN_DAYS_SINCE_FIRST_OPEN,
  canAskForReview,
  maybeAskForReview,
  parseTimestamp,
  recordFirstOpen,
  type ReviewMoment,
} from '../review'

const mockIsAvailable = jest.fn<() => Promise<boolean>>()
const mockRequestReview = jest.fn<() => Promise<void>>()
jest.mock('expo-store-review', () => ({
  isAvailableAsync: () => mockIsAvailable(),
  requestReview: () => mockRequestReview(),
}))

const DAY = 24 * 60 * 60 * 1000
const T0 = Date.parse('2026-12-01T10:00:00Z')

beforeEach(async () => {
  await AsyncStorage.clear()
  mockIsAvailable.mockResolvedValue(true)
  mockRequestReview.mockResolvedValue(undefined)
})

describe('parseTimestamp', () => {
  it('lit un horodatage en millisecondes, refuse le reste', () => {
    expect(parseTimestamp(String(T0))).toBe(T0)
    expect(parseTimestamp(null)).toBeNull()
    expect(parseTimestamp('')).toBeNull()
    expect(parseTimestamp('abc')).toBeNull()
    expect(parseTimestamp('-5')).toBeNull()
    expect(parseTimestamp('0')).toBeNull()
    expect(parseTimestamp('1e12')).toBeNull()
    expect(parseTimestamp('9'.repeat(20))).toBeNull()
  })
})

describe('canAskForReview (règles locales)', () => {
  it('jamais avant 3 jours depuis la première ouverture', () => {
    expect(MIN_DAYS_SINCE_FIRST_OPEN).toBe(3)
    expect(canAskForReview({ firstOpenAt: T0, lastAskAt: null }, T0 + 3 * DAY - 1)).toBe(false)
    expect(canAskForReview({ firstOpenAt: T0, lastAskAt: null }, T0 + 3 * DAY)).toBe(true)
  })

  it('au plus une demande tous les 120 jours', () => {
    expect(MIN_DAYS_BETWEEN_ASKS).toBe(120)
    const state = { firstOpenAt: T0, lastAskAt: T0 + 10 * DAY }
    expect(canAskForReview(state, T0 + 10 * DAY + 120 * DAY - 1)).toBe(false)
    expect(canAskForReview(state, T0 + 10 * DAY + 120 * DAY)).toBe(true)
  })

  it('prudente : première ouverture inconnue ou date dans le futur → non', () => {
    expect(canAskForReview({ firstOpenAt: null, lastAskAt: null }, T0)).toBe(false)
    expect(canAskForReview({ firstOpenAt: T0 + DAY, lastAskAt: null }, T0)).toBe(false)
    expect(canAskForReview({ firstOpenAt: T0, lastAskAt: T0 + 200 * DAY }, T0 + 100 * DAY)).toBe(false)
  })
})

describe('recordFirstOpen', () => {
  it('enregistre une seule fois, sans écraser', async () => {
    await recordFirstOpen(T0)
    await recordFirstOpen(T0 + 5 * DAY)
    expect(await AsyncStorage.getItem(FIRST_OPEN_KEY)).toBe(String(T0))
  })

  it('remplace une valeur illisible', async () => {
    await AsyncStorage.setItem(FIRST_OPEN_KEY, 'n’importe quoi')
    await recordFirstOpen(T0)
    expect(await AsyncStorage.getItem(FIRST_OPEN_KEY)).toBe(String(T0))
  })

  it('ne lève pas si le stockage échoue', async () => {
    jest.mocked(AsyncStorage.getItem).mockRejectedValueOnce(new Error('disque plein'))
    await expect(recordFirstOpen(T0)).resolves.toBeUndefined()
  })
})

describe('maybeAskForReview', () => {
  const originalOS = Platform.OS
  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true })
  })

  it('première ouverture inconnue : l’enregistre et ne demande pas', async () => {
    await expect(maybeAskForReview('hired', T0)).resolves.toBe(false)
    expect(await AsyncStorage.getItem(FIRST_OPEN_KEY)).toBe(String(T0))
    expect(mockRequestReview).not.toHaveBeenCalled()
  })

  it('trop tôt : ne demande pas', async () => {
    await recordFirstOpen(T0)
    await expect(maybeAskForReview('first_post', T0 + 2 * DAY)).resolves.toBe(false)
    expect(mockRequestReview).not.toHaveBeenCalled()
  })

  it('après 3 jours : demande une fois, puis pas avant 120 jours', async () => {
    await recordFirstOpen(T0)
    await expect(maybeAskForReview('goal_met', T0 + 4 * DAY)).resolves.toBe(true)
    expect(mockRequestReview).toHaveBeenCalledTimes(1)
    expect(await AsyncStorage.getItem(LAST_REVIEW_ASK_KEY)).toBe(String(T0 + 4 * DAY))

    await expect(maybeAskForReview('hired', T0 + 50 * DAY)).resolves.toBe(false)
    expect(mockRequestReview).toHaveBeenCalledTimes(1)

    await expect(maybeAskForReview('hired', T0 + 4 * DAY + 120 * DAY)).resolves.toBe(true)
    expect(mockRequestReview).toHaveBeenCalledTimes(2)
  })

  it('jamais sur le web', async () => {
    await recordFirstOpen(T0)
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true })
    await expect(maybeAskForReview('hired', T0 + 10 * DAY)).resolves.toBe(false)
    expect(mockIsAvailable).not.toHaveBeenCalled()
    expect(mockRequestReview).not.toHaveBeenCalled()
  })

  it('API indisponible (TestFlight) : ne demande pas et ne consomme pas les 120 jours', async () => {
    await recordFirstOpen(T0)
    mockIsAvailable.mockResolvedValueOnce(false)
    await expect(maybeAskForReview('hired', T0 + 10 * DAY)).resolves.toBe(false)
    expect(mockRequestReview).not.toHaveBeenCalled()
    expect(await AsyncStorage.getItem(LAST_REVIEW_ASK_KEY)).toBeNull()
  })

  it('ne lève jamais : erreur du module natif ou du stockage → false', async () => {
    await recordFirstOpen(T0)
    mockRequestReview.mockRejectedValueOnce(new Error('pas de scène au premier plan'))
    await expect(maybeAskForReview('hired', T0 + 10 * DAY)).resolves.toBe(false)
    expect(await AsyncStorage.getItem(LAST_REVIEW_ASK_KEY)).toBeNull()

    mockIsAvailable.mockRejectedValueOnce(new Error('module absent'))
    await expect(maybeAskForReview('hired', T0 + 10 * DAY)).resolves.toBe(false)

    jest.mocked(AsyncStorage.getItem).mockRejectedValueOnce(new Error('disque')).mockRejectedValueOnce(new Error('disque'))
    await expect(maybeAskForReview('hired', T0 + 10 * DAY)).resolves.toBe(false)
  })

  it('moment inconnu : refusé sans erreur', async () => {
    await recordFirstOpen(T0)
    await expect(maybeAskForReview('anniversaire' as ReviewMoment, T0 + 10 * DAY)).resolves.toBe(false)
    expect(mockRequestReview).not.toHaveBeenCalled()
  })

  it('deux appels simultanés : une seule demande', async () => {
    await recordFirstOpen(T0)
    const results = await Promise.all([maybeAskForReview('hired', T0 + 10 * DAY), maybeAskForReview('goal_met', T0 + 10 * DAY)])
    expect(results.filter(Boolean)).toHaveLength(1)
    expect(mockRequestReview).toHaveBeenCalledTimes(1)
  })

  it('date d’enregistrement impossible à écrire après la demande : renvoie quand même true', async () => {
    await recordFirstOpen(T0)
    jest.mocked(AsyncStorage.setItem).mockRejectedValueOnce(new Error('disque plein'))
    await expect(maybeAskForReview('hired', T0 + 10 * DAY)).resolves.toBe(true)
  })
})
