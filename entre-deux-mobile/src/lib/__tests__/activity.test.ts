import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { parisDay, recordActivityOncePerDay } from '../activity'

describe('activité du jour', () => {
  beforeEach(() => AsyncStorage.clear())

  it('compte le jour à l’heure de Paris', () => {
    expect(parisDay(new Date('2026-06-30T22:30:00Z'))).toBe('2026-07-01')
    expect(parisDay(new Date('2026-12-31T22:59:00Z'))).toBe('2026-12-31')
  })

  it('appelle le serveur une seule fois par jour et par compte', async () => {
    const record = jest.fn(async () => ({ recorded: true }))
    const now = () => new Date('2026-12-10T09:00:00Z')
    const [first, concurrent] = await Promise.all([
      recordActivityOncePerDay('u1', { record, now }),
      recordActivityOncePerDay('u1', { record, now }),
    ])
    expect([first, concurrent]).toEqual([true, true])
    await expect(recordActivityOncePerDay('u1', { record, now })).resolves.toBe(false)
    expect(record).toHaveBeenCalledTimes(1)
    await recordActivityOncePerDay('u1', { record, now: () => new Date('2026-12-11T09:00:00Z') })
    await recordActivityOncePerDay('u2', { record, now: () => new Date('2026-12-11T09:00:00Z') })
    expect(record).toHaveBeenCalledTimes(3)
  })

  it('ne lève jamais d’erreur et réessaiera plus tard', async () => {
    const record = jest.fn(async () => {
      throw new Error('réseau')
    })
    await expect(recordActivityOncePerDay('u3', { record })).resolves.toBe(false)
    await expect(recordActivityOncePerDay('u3', { record })).resolves.toBe(false)
    expect(record).toHaveBeenCalledTimes(2)
  })
})
