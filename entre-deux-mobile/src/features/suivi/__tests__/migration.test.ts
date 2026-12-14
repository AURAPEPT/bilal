/**
 * Passage du schéma 1 (v1.0) au schéma 2 (v1.1) : une donnée écrite par la v1.0 doit être lue
 * et convertie SANS PERTE (chaque champ v1 identique), puis réécrite en version 2.
 */
import AsyncStorage from '@react-native-async-storage/async-storage'
import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { notificationsMock, resetNotificationsMock } from '../notificationsMock'
import { forgetPersistedInstances } from '../persisted'
import { SUIVI_SCHEMA_VERSION, clearSuivi, parseSuivi, suiviStorageKey, suiviStore, updateApplication } from '../store'

jest.mock('expo-notifications', () => require('../notificationsMock').notificationsMock)

/** Fichier tel que la v1.0 l'écrivait (JSON.stringify de SuiviData version 1). */
const V1_FILE = {
  version: 1,
  weeklyGoal: 5,
  applications: [
    {
      id: '6f1c2d3e-0000-4000-8000-000000000001',
      company: 'Boulangerie Martin',
      title: 'Vendeur·se',
      contract: 'cdi',
      url: 'https://exemple.fr/offre',
      status: 'relancee',
      sentOn: '2026-11-20',
      followUpOn: '2026-12-14',
      remind: true,
      reminderId: 'rappel-v1-relance',
      notes: 'Appeler Mme Dupont.\nApporter le CV imprimé ; « merci » !',
      offerId: 'offre-42',
      createdAt: '2026-11-20T09:00:00.000Z',
      updatedAt: '2026-12-07T10:30:00.000Z',
    },
    {
      id: '6f1c2d3e-0000-4000-8000-000000000002',
      company: 'Intérim Express',
      title: 'Cariste',
      contract: null,
      url: null,
      status: 'entretien',
      sentOn: '2026-12-01',
      followUpOn: null,
      remind: false,
      reminderId: null,
      notes: '',
      offerId: null,
      createdAt: '2026-12-01T08:00:00.000Z',
      updatedAt: '2026-12-09T08:00:00.000Z',
    },
    {
      id: '6f1c2d3e-0000-4000-8000-000000000003',
      company: 'Camping des Pins',
      title: 'Animateur·rice',
      contract: 'saisonnier',
      url: null,
      status: 'a_envoyer',
      sentOn: null,
      followUpOn: null,
      remind: true,
      reminderId: null,
      notes: '',
      offerId: null,
      createdAt: '2026-12-10T08:00:00.000Z',
      updatedAt: '2026-12-10T08:00:00.000Z',
    },
  ],
} as const

beforeEach(async () => {
  forgetPersistedInstances()
  await AsyncStorage.clear()
  resetNotificationsMock()
})

describe('migration du suivi v1 → v2', () => {
  it('garde chaque champ v1 à l’identique, ajoute des valeurs vides pour les nouveaux', () => {
    const migrated = parseSuivi(JSON.parse(JSON.stringify(V1_FILE)))
    expect(migrated.version).toBe(SUIVI_SCHEMA_VERSION)
    expect(migrated.version).toBe(2)
    expect(migrated.weeklyGoal).toBe(5)
    expect(migrated.goalMetWeek).toBeNull()
    expect(migrated.applications).toHaveLength(V1_FILE.applications.length)
    migrated.applications.forEach((app, index) => {
      const { interview, history, ...v1Fields } = app
      expect(v1Fields).toEqual(V1_FILE.applications[index])
      expect(interview).toBeNull()
      expect(history).toEqual([])
    })
  })

  it('les règles de la v1 restent : candidature invalide ignorée, objectif invalide → défaut', () => {
    const migrated = parseSuivi({
      ...V1_FILE,
      weeklyGoal: 0,
      applications: [...V1_FILE.applications, { ...V1_FILE.applications[0], id: 'mauvais', url: 'http://pas-securise.fr' }],
    })
    expect(migrated.weeklyGoal).toBe(3)
    expect(migrated.applications.map((app) => app.id)).not.toContain('mauvais')
  })

  it('stockage : lu depuis la clé existante, réécrit en version 2 à la première modification, sans perte', async () => {
    const key = suiviStorageKey('u1')
    await AsyncStorage.setItem(key, JSON.stringify(V1_FILE))

    const loaded = await suiviStore('u1').load()
    expect(loaded.applications).toHaveLength(3)
    // Lire ne réécrit rien : la donnée v1 reste intacte tant que rien ne change.
    expect(JSON.parse((await AsyncStorage.getItem(key)) ?? 'null')).toEqual(V1_FILE)

    const now = new Date('2026-12-11T10:00:00.000Z')
    await suiviStore('u1').update((data) => updateApplication(data, V1_FILE.applications[1].id, { notes: 'Entretien jeudi' }, now))
    const written = JSON.parse((await AsyncStorage.getItem(key)) ?? 'null') as { version: number; applications: Record<string, unknown>[] }
    expect(written.version).toBe(2)
    expect(written.applications[0]).toEqual({ ...V1_FILE.applications[0], interview: null, history: [] })
    expect(written.applications[1]).toMatchObject({ notes: 'Entretien jeudi', updatedAt: now.toISOString(), interview: null, history: [] })

    // Nouvelle session : la donnée v2 se relit à l'identique.
    forgetPersistedInstances()
    const reloaded = await suiviStore('u1').load()
    expect(reloaded).toEqual(parseSuivi(written))
    expect(reloaded.applications[0]?.notes).toBe(V1_FILE.applications[0].notes)
  })

  it('« Tout effacer » annule aussi les rappels programmés par la v1', async () => {
    await AsyncStorage.setItem(suiviStorageKey('u1'), JSON.stringify(V1_FILE))
    await clearSuivi('u1')
    expect(notificationsMock.cancelScheduledNotificationAsync).toHaveBeenCalledWith('rappel-v1-relance')
    expect(await AsyncStorage.getItem(suiviStorageKey('u1'))).toBeNull()
  })
})
