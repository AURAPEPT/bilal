import AsyncStorage from '@react-native-async-storage/async-storage'
import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { act, fireEvent, render, screen } from '@testing-library/react-native'
import { forgetPersistedInstances } from '@/features/suivi/persisted'
import { ThemeProvider } from '@/theme'
import { Text } from '@/ui'
import { CHECKLIST_STORAGE_KEY } from '../checklist'
import { OFFICIAL_LINKS } from '../content'
import { OutilsSegment } from '../OutilsSegment'

const mockOpenExternal = jest.fn<(url: string) => Promise<void>>(async () => undefined)

jest.mock('@/lib/links', () => ({
  ...jest.requireActual<typeof import('@/lib/links')>('@/lib/links'),
  openExternal: (url: string) => mockOpenExternal(url),
}))
jest.mock('expo-router', () => ({ Stack: { Screen: () => null }, useRouter: () => ({ push: jest.fn() }) }))
jest.mock('expo-haptics', () => ({
  selectionAsync: () => Promise.resolve(),
  impactAsync: () => Promise.resolve(),
  notificationAsync: () => Promise.resolve(),
  ImpactFeedbackStyle: { Light: 'light' },
  NotificationFeedbackType: { Success: 'success' },
}))
jest.mock('react-native-safe-area-context', () => jest.requireActual<{ default: unknown }>('react-native-safe-area-context/jest/mock').default)

async function renderSegment() {
  const result = await render(
    <ThemeProvider>
      <OutilsSegment header={<Text>Onglets</Text>} />
    </ThemeProvider>,
  )
  await act(async () => {})
  return result
}

beforeEach(async () => {
  forgetPersistedInstances()
  await AsyncStorage.clear()
})

describe('OutilsSegment', () => {
  it('fiches dépliables', async () => {
    await renderSegment()
    const toggle = screen.getAllByRole('button', { expanded: false })[0]
    expect(toggle).toBeTruthy()
    if (toggle) await fireEvent.press(toggle)
    expect(screen.getAllByRole('button', { expanded: true }).length).toBeGreaterThan(0)
  })

  it('cocher une case : état lu par VoiceOver et gardé sur le téléphone', async () => {
    await renderSegment()
    const box = screen.getByTestId('checklist-tenue')
    expect(box).not.toBeChecked()
    await fireEvent.press(box)
    await act(async () => {})
    expect(screen.getByTestId('checklist-tenue')).toBeChecked()
    expect(JSON.parse((await AsyncStorage.getItem(CHECKLIST_STORAGE_KEY)) ?? 'null')).toEqual({ version: 1, checked: ['tenue'] })

    await fireEvent.press(screen.getByRole('button', { name: 'Tout décocher' }))
    await act(async () => {})
    expect(screen.getByTestId('checklist-tenue')).not.toBeChecked()
  })

  it('liens officiels : ouverts dans le navigateur intégré, date de vérification visible', async () => {
    await renderSegment()
    const first = OFFICIAL_LINKS[0]
    if (!first) throw new Error('aucun lien')
    await fireEvent.press(screen.getByTestId(`link-${first.id}`))
    expect(mockOpenExternal).toHaveBeenCalledWith(first.url)
    expect(screen.getAllByText(/Vérifié le/).length).toBe(OFFICIAL_LINKS.length)
  })
})
