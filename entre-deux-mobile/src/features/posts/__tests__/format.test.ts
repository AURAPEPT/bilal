import { describe, expect, it } from '@jest/globals'
import { fallbackRelative, formatMonthYear, formatRelative, formatShortDate, plural } from '../format'
import { safeHttpsUrl, shortLinkLabel, splitLinks } from '../linkify'
import { postWebUrl } from '../share'

const NOW = new Date(2026, 11, 10, 12, 0, 0).getTime()
const ago = (ms: number) => new Date(NOW - ms)
const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR

describe('fallbackRelative (Hermes sans Intl.RelativeTimeFormat)', () => {
  it('donne les mêmes textes que numeric: auto en français', () => {
    expect(fallbackRelative(-1, 'minute')).toBe('il y a 1 minute')
    expect(fallbackRelative(-5, 'minute')).toBe('il y a 5 minutes')
    expect(fallbackRelative(-3, 'hour')).toBe('il y a 3 heures')
    expect(fallbackRelative(-1, 'day')).toBe('hier')
    expect(fallbackRelative(-2, 'day')).toBe('avant-hier')
    expect(fallbackRelative(-4, 'day')).toBe('il y a 4 jours')
    expect(fallbackRelative(2, 'hour')).toBe('dans 2 heures')
  })
})

describe('formatRelative', () => {
  it('« à l’instant » sous 45 secondes, puis minutes, heures, jours', () => {
    expect(formatRelative(ago(20_000), NOW, 'long', fallbackRelative)).toBe('à l’instant')
    expect(formatRelative(ago(5 * MIN), NOW, 'long', fallbackRelative)).toBe('il y a 5 minutes')
    expect(formatRelative(ago(3 * HOUR), NOW, 'long', fallbackRelative)).toBe('il y a 3 heures')
    expect(formatRelative(ago(DAY), NOW, 'long', fallbackRelative)).toBe('hier')
    expect(formatRelative(ago(3 * DAY), NOW, 'long', fallbackRelative)).toBe('il y a 3 jours')
  })

  it('au-delà de 7 jours : date courte', () => {
    expect(formatRelative(new Date(2026, 11, 1, 9), NOW, 'long', fallbackRelative)).toBe('1 déc.')
  })

  it('version compacte', () => {
    expect(formatRelative(ago(5 * MIN), NOW, 'compact')).toBe('5 min')
    expect(formatRelative(ago(2 * HOUR), NOW, 'compact')).toBe('2 h')
    expect(formatRelative(ago(2 * DAY), NOW, 'compact')).toBe('2 j')
  })

  it('date illisible : texte vide', () => {
    expect(formatRelative('pas une date', NOW)).toBe('')
  })

  it('le formateur du moteur (ou son repli) produit du français', () => {
    expect(formatRelative(ago(5 * MIN), NOW)).toMatch(/il y a 5 minutes/)
  })
})

describe('dates courtes', () => {
  it('sans l’année si c’est l’année en cours, avec sinon', () => {
    expect(formatShortDate(new Date(2026, 2, 3), NOW)).toBe('3 mars')
    expect(formatShortDate(new Date(2025, 11, 3), NOW)).toBe('3 déc. 2025')
    expect(formatMonthYear(new Date(2026, 1, 14))).toBe('février 2026')
  })
})

describe('plural', () => {
  it('0 et 1 au singulier (règle française)', () => {
    expect(plural(0, 'commentaire')).toBe('0 commentaire')
    expect(plural(1, 'commentaire')).toBe('1 commentaire')
    expect(plural(2, 'commentaire')).toBe('2 commentaires')
    expect(plural(3, 'travail', 'travaux')).toBe('3 travaux')
  })
})

describe('liens dans le texte d’un membre', () => {
  it('seules les adresses https:// deviennent des liens', () => {
    expect(splitLinks('voir http://exemple.fr et javascript:alert(1)')).toEqual([
      { type: 'text', value: 'voir http://exemple.fr et javascript:alert(1)' },
    ])
    expect(splitLinks('Lis https://www.francetravail.fr/accueil, c’est utile.')).toEqual([
      { type: 'text', value: 'Lis ' },
      { type: 'link', href: 'https://www.francetravail.fr/accueil', label: 'https://www.francetravail.fr/accueil' },
      { type: 'text', value: ', c’est utile.' },
    ])
  })

  it('garde les parenthèses équilibrées et retire la ponctuation finale', () => {
    const parts = splitLinks('(voir https://fr.wikipedia.org/wiki/Ch%C3%B4mage_(%C3%A9conomie)).')
    const link = parts.find((part) => part.type === 'link')
    expect(link).toEqual(expect.objectContaining({ label: 'https://fr.wikipedia.org/wiki/Ch%C3%B4mage_(%C3%A9conomie)' }))
    expect(splitLinks('(voir https://exemple.fr/offres).')).toEqual([
      { type: 'text', value: '(voir ' },
      { type: 'link', href: 'https://exemple.fr/offres', label: 'https://exemple.fr/offres' },
      { type: 'text', value: ').' },
    ])
  })

  it('refuse les identifiants dans l’URL et les hôtes sans point', () => {
    expect(safeHttpsUrl('https://moi:secret@exemple.fr')).toBeNull()
    expect(safeHttpsUrl('https://localhost/')).toBeNull()
    expect(safeHttpsUrl('https://exemple.fr/a')).toBe('https://exemple.fr/a')
  })

  it('libellé court sans schéma ni www', () => {
    expect(shortLinkLabel('https://www.exemple.fr/offres')).toBe('exemple.fr/offres')
    expect(shortLinkLabel(`https://exemple.fr/${'a'.repeat(80)}`)).toHaveLength(46)
  })
})

describe('postWebUrl', () => {
  it('lien du site vers le post', () => {
    expect(postWebUrl('abc', 'https://entre-deux.test')).toBe('https://entre-deux.test/post/abc')
    expect(postWebUrl('abc', null)).toBeNull()
  })

  it('utilise l’adresse du site configurée par défaut', () => {
    expect(postWebUrl('abc')).toBe('https://entre-deux.test/post/abc')
  })
})
