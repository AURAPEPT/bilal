import AsyncStorage from '@react-native-async-storage/async-storage'
import { beforeEach, describe, expect, it } from '@jest/globals'
import { forgetPersistedInstances } from '@/features/suivi/persisted'
import { CHECKLIST_STORAGE_KEY, EMPTY_CHECKLIST, checklistStore, parseChecklist, resetChecklist, toggleChecklistItem } from '../checklist'
import { INTERVIEW_CHECKLIST, OFFICIAL_LINKS, OFFICIAL_LINK_GROUPS, TOOL_SHEETS } from '../content'

/** Domaines officiels autorisés (État, opérateurs publics, réseau des Missions locales). */
const OFFICIAL_HOSTS = ['www.francetravail.fr', 'candidat.francetravail.fr', 'mes-aides.francetravail.fr', 'www.1jeune1solution.gouv.fr', 'www.unml.info', 'www.service-public.fr']

function allText(): string {
  const parts: string[] = []
  for (const group of OFFICIAL_LINK_GROUPS) {
    parts.push(group.title)
    for (const link of group.links) parts.push(link.title, link.description)
  }
  for (const sheet of TOOL_SHEETS) {
    parts.push(sheet.title, sheet.summary)
    for (const section of sheet.sections) parts.push(section.heading, ...section.points)
  }
  parts.push(...INTERVIEW_CHECKLIST.map((item) => item.label))
  return parts.join('\n')
}

describe('liens officiels', () => {
  it('https://, domaine officiel, source et date de vérification valides', () => {
    expect(OFFICIAL_LINKS.length).toBeGreaterThan(0)
    const today = new Date().toISOString().slice(0, 10)
    for (const link of OFFICIAL_LINKS) {
      const url = new URL(link.url)
      expect(url.protocol).toBe('https:')
      expect(OFFICIAL_HOSTS).toContain(url.hostname)
      expect(link.source.trim()).not.toBe('')
      expect(link.description.trim()).not.toBe('')
      expect(link.verifiedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(Number.isNaN(Date.parse(link.verifiedAt))).toBe(false)
      expect(link.verifiedAt <= today).toBe(true)
    }
  })

  it('identifiants et adresses uniques', () => {
    expect(new Set(OFFICIAL_LINKS.map((link) => link.id)).size).toBe(OFFICIAL_LINKS.length)
    expect(new Set(OFFICIAL_LINKS.map((link) => link.url)).size).toBe(OFFICIAL_LINKS.length)
  })
})

describe('contenu rédigé', () => {
  it('aucun montant, aucune condition d’âge ou de durée, aucune statistique', () => {
    const text = allText()
    expect(text).not.toMatch(/€|euros?\b/i)
    expect(text).not.toMatch(/\d+\s*(ans|mois|semaines?|heures?|h)\b/i)
    expect(text).not.toMatch(/\d+\s*%|pour ?cent/i)
    expect(text).not.toMatch(/moins de \d|plus de \d|jusqu’à \d|jusqu'à \d/i)
  })

  it('fiches courtes et liste de contrôle sans doublon', () => {
    expect(TOOL_SHEETS.map((sheet) => sheet.id).sort()).toEqual(['cv', 'entretien', 'lettre', 'relance'])
    for (const sheet of TOOL_SHEETS) {
      for (const section of sheet.sections) expect(section.points.length).toBeLessThanOrEqual(6)
    }
    expect(new Set(INTERVIEW_CHECKLIST.map((item) => item.id)).size).toBe(INTERVIEW_CHECKLIST.length)
  })
})

describe('liste de contrôle avant entretien', () => {
  beforeEach(async () => {
    forgetPersistedInstances()
    await AsyncStorage.clear()
  })

  it('coche, décoche, ignore les cases inconnues', () => {
    const first = INTERVIEW_CHECKLIST[0]?.id ?? ''
    const checked = toggleChecklistItem(EMPTY_CHECKLIST, first)
    expect(checked.checked).toEqual([first])
    expect(toggleChecklistItem(checked, first).checked).toEqual([])
    expect(toggleChecklistItem(EMPTY_CHECKLIST, 'inconnue')).toBe(EMPTY_CHECKLIST)
  })

  it('données corrompues → tout décoché', () => {
    expect(parseChecklist('{')).toEqual(EMPTY_CHECKLIST)
    expect(parseChecklist({ version: 2, checked: [] })).toEqual(EMPTY_CHECKLIST)
    expect(parseChecklist({ version: 1, checked: ['inconnue', 3, 'tenue', 'tenue'] })).toEqual({ version: 1, checked: ['tenue'] })
  })

  it('gardée sur le téléphone, effaçable', async () => {
    await checklistStore().update((data) => toggleChecklistItem(data, 'tenue'))
    expect(JSON.parse((await AsyncStorage.getItem(CHECKLIST_STORAGE_KEY)) ?? 'null')).toEqual({ version: 1, checked: ['tenue'] })
    await resetChecklist()
    expect(await AsyncStorage.getItem(CHECKLIST_STORAGE_KEY)).toBeNull()
  })
})
