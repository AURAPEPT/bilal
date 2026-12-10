// Propriétaire : MOBILE-SOCIAL
import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen } from '@testing-library/react-native'
import { Alert, type AlertButton } from 'react-native'
import { ThemeProvider } from '@/theme'
import { ActionSheetProvider, ToastProvider } from '@/ui'
import BlockedAccounts from '../../../../app/parametres/bloques'

type RpcResult = { data: unknown; error: { message: string; code?: string } | null }
const mockRpc = jest.fn<(name: string, args?: unknown) => Promise<RpcResult>>()

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn() }),
  Stack: { Screen: () => null },
}))
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { id: '11111111-1111-4111-8111-111111111111' } }) }))
jest.mock('@/lib/supabase', () => ({ supabase: { rpc: (name: string, args?: unknown) => mockRpc(name, args) } }))
jest.mock('react-native-safe-area-context', () => jest.requireActual<{ default: unknown }>('react-native-safe-area-context/jest/mock').default)

const LINA = '22222222-2222-4222-8222-222222222222'
const blocked = [{ blocked_id: LINA, username: 'lina', display_name: 'Lina Haddad', avatar_path: null, created_at: '2026-11-03T10:00:00Z' }]

async function renderScreen() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })
  await render(
    <QueryClientProvider client={client}>
      <ThemeProvider>
        <ToastProvider>
          <ActionSheetProvider>
            <BlockedAccounts />
          </ActionSheetProvider>
        </ToastProvider>
      </ThemeProvider>
    </QueryClientProvider>,
  )
  await act(async () => {})
}

/** Répond à la boîte de confirmation native avec le bouton `label`. */
function answerAlert(label: string) {
  return jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons?: AlertButton[]) => {
    buttons?.find((b) => b.text === label)?.onPress?.()
  })
}

beforeEach(() => {
  mockRpc.mockReset()
  jest.restoreAllMocks()
})

describe('Comptes bloqués', () => {
  it('liste vide : explication', async () => {
    mockRpc.mockResolvedValue({ data: [], error: null })
    await renderScreen()
    expect(screen.getByText('Tu n’as bloqué personne')).toBeTruthy()
  })

  it('affiche les membres bloqués et débloque après confirmation', async () => {
    let list = blocked
    mockRpc.mockImplementation(async (name) => {
      if (name === 'my_blocked_members') return { data: list, error: null }
      list = []
      return { data: null, error: null }
    })
    await renderScreen()
    expect(screen.getByText('Lina Haddad')).toBeTruthy()
    expect(screen.getByText(/@lina · bloqué·e depuis le 3 novembre 2026/)).toBeTruthy()

    const alert = answerAlert('Débloquer')
    await act(async () => {
      fireEvent.press(screen.getByTestId('unblock-lina'))
    })
    expect(alert).toHaveBeenCalledWith('Débloquer Lina Haddad ?', expect.any(String), expect.any(Array), expect.any(Object))
    expect(mockRpc).toHaveBeenCalledWith('unblock_user', { target: LINA })
    expect(screen.queryByTestId('blocked-lina')).toBeNull()
    expect(screen.getByText('Membre débloqué')).toBeTruthy()
  })

  it('confirmation annulée : rien n’est envoyé', async () => {
    mockRpc.mockImplementation(async (name) => (name === 'my_blocked_members' ? { data: blocked, error: null } : { data: null, error: null }))
    await renderScreen()
    answerAlert('Annuler')
    await act(async () => {
      fireEvent.press(screen.getByTestId('unblock-lina'))
    })
    expect(mockRpc).not.toHaveBeenCalledWith('unblock_user', expect.anything())
    expect(screen.getByTestId('blocked-lina')).toBeTruthy()
  })

  it('erreur de lecture : message et « Réessayer »', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { message: 'boom', code: 'XX000' } })
    await renderScreen()
    expect(screen.getByText('La liste n’a pas pu s’afficher')).toBeTruthy()
    expect(screen.getByText('Réessayer')).toBeTruthy()
  })
})
