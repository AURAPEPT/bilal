import AsyncStorage from '@react-native-async-storage/async-storage'
import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { act, fireEvent, render, screen } from '@testing-library/react-native'
import type { ReactElement } from 'react'
import { ThemeProvider } from '@/theme'
import { ActionSheetProvider, Text, ToastProvider } from '@/ui'
import { ApplicationForm, initialApplicationInput, withSentOn, withStatus } from '../ApplicationForm'
import { notificationsMock, resetNotificationsMock } from '../notificationsMock'
import { forgetPersistedInstances } from '../persisted'
import { parseSuivi, suiviStorageKey } from '../store'
import { SuiviSegment } from '../SuiviSegment'

const mockBack = jest.fn()
const mockPush = jest.fn()

jest.mock('expo-notifications', () => require('../notificationsMock').notificationsMock)
let mockUuid = 0
jest.mock('expo-crypto', () => ({ randomUUID: () => `id-${++mockUuid}` }))
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { id: 'moi' }, profile: null }) }))
jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ push: mockPush, navigate: mockPush, back: mockBack, canGoBack: () => true, replace: jest.fn() }),
}))
jest.mock('expo-haptics', () => ({
  notificationAsync: () => Promise.resolve(),
  impactAsync: () => Promise.resolve(),
  selectionAsync: () => Promise.resolve(),
  NotificationFeedbackType: { Success: 'success' },
  ImpactFeedbackStyle: { Light: 'light' },
}))
jest.mock('react-native-safe-area-context', () => jest.requireActual<{ default: unknown }>('react-native-safe-area-context/jest/mock').default)

async function renderWithProviders(ui: ReactElement) {
  const result = await render(
    <ThemeProvider>
      <ToastProvider>
        <ActionSheetProvider>{ui}</ActionSheetProvider>
      </ToastProvider>
    </ThemeProvider>,
  )
  await act(async () => {})
  return result
}

async function stored() {
  return parseSuivi(JSON.parse((await AsyncStorage.getItem(suiviStorageKey('moi'))) ?? 'null'))
}

beforeEach(async () => {
  forgetPersistedInstances()
  await AsyncStorage.clear()
  resetNotificationsMock()
})

describe('dates du formulaire', () => {
  it('depuis une offre : « À envoyer », sans date ; à la main : envoyée aujourd’hui, relance à J+7', () => {
    expect(initialApplicationInput(undefined, { offerId: 'o1', company: 'Martin', title: 'Vendeur', contract: 'cdd', url: 'https://exemple.fr' }, '2026-12-10')).toMatchObject({
      status: 'a_envoyer',
      sentOn: null,
      followUpOn: null,
      contract: 'cdd',
      offerId: 'o1',
    })
    expect(initialApplicationInput(undefined, { contract: 'inconnu' }, '2026-12-10')).toMatchObject({
      status: 'envoyee',
      sentOn: '2026-12-10',
      followUpOn: '2026-12-17',
      contract: null,
    })
  })

  it('passer à « Envoyée » propose les dates ; déplacer l’envoi déplace la relance par défaut seulement', () => {
    const base = initialApplicationInput(undefined, { offerId: 'o1' }, '2026-12-10')
    const sent = withStatus(base, 'envoyee', '2026-12-10')
    expect(sent).toMatchObject({ sentOn: '2026-12-10', followUpOn: '2026-12-17' })
    expect(withSentOn(sent, '2026-12-08').followUpOn).toBe('2026-12-15')
    expect(withSentOn({ ...sent, followUpOn: '2026-12-31' }, '2026-12-08').followUpOn).toBe('2026-12-31')
  })
})

describe('SuiviSegment', () => {
  it('suivi vide : message d’accueil et « Ma semaine »', async () => {
    await renderWithProviders(<SuiviSegment header={<Text>Onglets</Text>} />)
    expect(screen.getByTestId('suivi-empty')).toBeTruthy()
    expect(screen.getByTestId('suivi-week')).toBeTruthy()
    expect(screen.getByText('Aucune candidature envoyée cette semaine')).toBeTruthy()
    await fireEvent.press(screen.getByTestId('suivi-add'))
    expect(mockPush).toHaveBeenCalledWith('/taff/candidature')
  })
})

describe('ApplicationForm', () => {
  it('« Je postule, je le suis » : candidature pré-remplie, enregistrée sur le téléphone', async () => {
    await renderWithProviders(
      <ApplicationForm prefill={{ offerId: 'o1', company: 'Boulangerie Martin', title: 'Vendeur·se', contract: 'cdd', url: 'https://exemple.fr/o1' }} />,
    )
    expect(screen.getByTestId('application-company').props.value).toBe('Boulangerie Martin')
    await fireEvent.press(screen.getByTestId('application-save'))
    await act(async () => {})

    const data = await stored()
    expect(data.applications).toHaveLength(1)
    expect(data.applications[0]).toMatchObject({ company: 'Boulangerie Martin', title: 'Vendeur·se', contract: 'cdd', status: 'a_envoyer', offerId: 'o1', url: 'https://exemple.fr/o1' })
    expect(notificationsMock.scheduleNotificationAsync).not.toHaveBeenCalled()
    expect(mockBack).toHaveBeenCalled()
  })

  it('« Envoyée » : rappel de relance programmé', async () => {
    await renderWithProviders(<ApplicationForm prefill={{ offerId: 'o1', company: 'Martin', title: 'Vendeur' }} />)
    await fireEvent.press(screen.getByTestId('application-status-envoyee'))
    await fireEvent.press(screen.getByTestId('application-save'))
    await act(async () => {})
    const [app] = (await stored()).applications
    expect(app?.status).toBe('envoyee')
    expect(app?.reminderId).toBe('rappel-1')
  })

  it('champs manquants : messages en français, rien n’est enregistré', async () => {
    await renderWithProviders(<ApplicationForm prefill={{}} />)
    await fireEvent.press(screen.getByTestId('application-save'))
    await act(async () => {})
    expect(screen.getByText('Indique l’entreprise (ou l’agence).')).toBeTruthy()
    expect(screen.getByText('Indique le poste visé.')).toBeTruthy()
    expect(await AsyncStorage.getItem(suiviStorageKey('moi'))).toBeNull()
  })
})
