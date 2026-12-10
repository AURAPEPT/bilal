import { describe, expect, it, jest } from '@jest/globals'
import { reminderTarget } from '../reminderTaps'
import { REMINDER_SOURCE } from '../reminders'

jest.mock('expo-notifications', () => require('../notificationsMock').notificationsMock)

const USER = '3f0c2c55-5d1e-4c7b-9a51-1d2b3c4d5e6f'

describe('reminderTarget', () => {
  it('ouvre la candidature du rappel', () => {
    expect(reminderTarget({ source: REMINDER_SOURCE, applicationId: 'abc-123', userId: USER }, USER)).toBe(
      '/taff/candidature?id=abc-123',
    )
  })

  it('ignore les notifications qui ne sont pas des rappels de Mon suivi', () => {
    expect(reminderTarget({ source: 'autre', applicationId: 'abc' }, USER)).toBeNull()
    expect(reminderTarget(null, USER)).toBeNull()
    expect(reminderTarget('texte', USER)).toBeNull()
  })

  it('mène à la liste si la candidature vient d’un autre compte du téléphone', () => {
    expect(reminderTarget({ source: REMINDER_SOURCE, applicationId: 'abc', userId: 'autre-compte' }, USER)).toBe(
      '/taff?segment=suivi',
    )
    expect(reminderTarget({ source: REMINDER_SOURCE, applicationId: 'abc', userId: USER }, null)).toBe('/taff?segment=suivi')
  })

  it('mène à la liste si l’identifiant est absent ou inattendu', () => {
    expect(reminderTarget({ source: REMINDER_SOURCE }, USER)).toBe('/taff?segment=suivi')
    expect(reminderTarget({ source: REMINDER_SOURCE, applicationId: '../../x?y=1', userId: USER }, USER)).toBe(
      '/taff?segment=suivi',
    )
  })
})
