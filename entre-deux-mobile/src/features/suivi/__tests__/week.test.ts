import { describe, expect, it } from '@jest/globals'
import { addDays, daysBetween, defaultFollowUp, isInWeek, isLocalDate, toLocalDate, weekBounds } from '../dates'
import { fillTemplate, templateById } from '../templates'
import { countSentThisWeek, weekMessage, weekProgress } from '../week'

describe('dates locales', () => {
  it('format AAAA-MM-JJ en heure locale', () => {
    expect(toLocalDate(new Date(2026, 11, 10, 23, 59))).toBe('2026-12-10')
    expect(isLocalDate('2026-12-10')).toBe(true)
    expect(isLocalDate('2026-02-30')).toBe(false)
    expect(isLocalDate('10/12/2026')).toBe(false)
  })

  it('relance par défaut à J+7, y compris en changeant de mois, d’année et d’heure (été/hiver)', () => {
    expect(defaultFollowUp('2026-12-28')).toBe('2027-01-04')
    expect(defaultFollowUp('2027-02-25')).toBe('2027-03-04')
    // Passage à l'heure d'été en France : nuit du 27 au 28 mars 2027.
    expect(addDays('2027-03-25', 7)).toBe('2027-04-01')
    // Passage à l'heure d'hiver : nuit du 30 au 31 octobre 2027.
    expect(addDays('2027-10-28', 7)).toBe('2027-11-04')
    expect(daysBetween('2027-03-25', '2027-04-01')).toBe(7)
  })
})

describe('semaine du lundi au dimanche', () => {
  it('un jeudi', () => {
    expect(weekBounds(new Date(2026, 11, 10, 12))).toEqual({ start: '2026-12-07', end: '2026-12-13' })
  })

  it('un dimanche soir appartient encore à la semaine commencée le lundi', () => {
    expect(weekBounds(new Date(2026, 11, 13, 23, 30))).toEqual({ start: '2026-12-07', end: '2026-12-13' })
  })

  it('un lundi tôt le matin ouvre une nouvelle semaine', () => {
    expect(weekBounds(new Date(2026, 11, 14, 0, 5))).toEqual({ start: '2026-12-14', end: '2026-12-20' })
  })

  it('semaine à cheval sur deux années', () => {
    expect(weekBounds(new Date(2027, 0, 1, 12))).toEqual({ start: '2026-12-28', end: '2027-01-03' })
    expect(isInWeek('2026-12-28', new Date(2027, 0, 3, 20))).toBe(true)
    expect(isInWeek('2026-12-27', new Date(2027, 0, 3, 20))).toBe(false)
  })
})

describe('Ma semaine', () => {
  const now = new Date(2026, 11, 10, 12)

  it('compte les candidatures envoyées cette semaine, pas celles « À envoyer »', () => {
    const applications = [
      { status: 'envoyee' as const, sentOn: '2026-12-07' },
      { status: 'entretien' as const, sentOn: '2026-12-13' },
      { status: 'refus' as const, sentOn: '2026-12-09' },
      { status: 'envoyee' as const, sentOn: '2026-12-06' },
      { status: 'a_envoyer' as const, sentOn: '2026-12-08' },
      { status: 'envoyee' as const, sentOn: null },
    ]
    expect(countSentThisWeek(applications, now)).toBe(3)
  })

  it('progression plafonnée et messages toujours encourageants', () => {
    expect(weekProgress(1, 4)).toBe(0.25)
    expect(weekProgress(9, 3)).toBe(1)
    const messages = [weekMessage(0, 3), weekMessage(1, 3), weekMessage(3, 3), weekMessage(5, 3)]
    expect(new Set(messages).size).toBe(4)
    for (const message of messages) {
      expect(message).not.toMatch(/retard|seulement|dommage|insuffisant|tu n’as pas|tu dois|il faut/i)
    }
  })
})

describe('modèles de messages', () => {
  it('complète l’entreprise, le poste et la date ; laisse les autres crochets', () => {
    const body = fillTemplate(templateById('relance').body, { company: 'Boulangerie Martin', title: 'Vendeur·se', sentOn: '2026-12-07' })
    expect(body).toContain('Vendeur·se')
    expect(body).not.toContain('[poste]')
    expect(body).not.toContain('[date d’envoi]')
    expect(body).toContain('[Prénom Nom]')
  })

  it('sans valeur connue : crochets gardés', () => {
    expect(fillTemplate(templateById('remerciement').body)).toContain('[')
  })
})
