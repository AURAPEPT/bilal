import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen } from '@testing-library/react-native'
import type { ReactElement } from 'react'
import { ActionSheetIOS } from 'react-native'
import type { FriendshipDetails, ProfileView } from '@/shared/profiles/types'
import { ThemeProvider } from '@/theme'
import { ActionSheetProvider, ToastProvider } from '@/ui'
import { ProfileActions } from '../ProfileActions'
import { ProfileHeader } from '../ProfileHeader'
import { handleFrom, relationFrom } from '../queries'

const mockPush = jest.fn()
const mockStart = jest.fn<(id: string) => Promise<boolean>>()
const mockInsert = jest.fn<(table: string, values: unknown) => Promise<{ error: { code: string; message: string } | null }>>()

jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush, back: jest.fn(), navigate: mockPush }) }))
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { id: 'moi' } }) }))
jest.mock('@/lib/supabase', () => ({
  supabase: { from: (table: string) => ({ insert: (values: unknown) => mockInsert(table, values) }), rpc: jest.fn() },
}))
jest.mock('../../messages/startConversation', () => ({
  useStartConversation: () => Object.assign((id: string) => mockStart(id), { start: (id: string) => mockStart(id), pending: false }),
}))
jest.mock('expo-haptics', () => ({
  notificationAsync: () => Promise.resolve(),
  impactAsync: () => Promise.resolve(),
  NotificationFeedbackType: { Success: 'success' },
  ImpactFeedbackStyle: { Light: 'light' },
}))
jest.mock('react-native-safe-area-context', () => jest.requireActual<{ default: unknown }>('react-native-safe-area-context/jest/mock').default)

const OTHER = '44444444-4444-4444-8444-444444444444'

function profile(extra: Partial<ProfileView> = {}): ProfileView {
  return {
    id: OTHER,
    username: 'lina',
    display_name: 'Lina Haddad',
    avatar_url: null,
    job_search: 'Logistique',
    city: 'Lyon',
    bio: 'Je cherche une alternance.',
    status: 'en_recherche',
    help_topics: [],
    joined_at: '2026-02-14T10:00:00Z',
    is_me: false,
    ...extra,
  }
}

async function renderWithProviders(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } } })
  const result = await render(
    <QueryClientProvider client={client}>
      <ThemeProvider>
        <ToastProvider>
          <ActionSheetProvider>{ui}</ActionSheetProvider>
        </ToastProvider>
      </ThemeProvider>
    </QueryClientProvider>,
  )
  await act(async () => {})
  return result
}

const relation = (state: FriendshipDetails['state']): FriendshipDetails => ({ state, friendshipId: state === 'none' ? null : 'f1' })

beforeEach(() => {
  mockInsert.mockResolvedValue({ error: null })
  mockStart.mockResolvedValue(true)
})

describe('handleFrom et relationFrom', () => {
  it('pseudo nettoyé', () => {
    expect(handleFrom('@Lina')).toBe('lina')
    expect(handleFrom('%40lina ')).toBe('lina')
    expect(handleFrom('%E0%A4%A')).toBe('%e0%a4%a')
  })

  it('état de la relation comme le site', () => {
    const row = { id: 'f1', requester_id: 'moi', addressee_id: OTHER, status: 'pending' as const }
    expect(relationFrom(null, 'moi', false)).toEqual({ state: 'none', friendshipId: null })
    expect(relationFrom(row, 'moi', false)).toEqual({ state: 'pending_sent', friendshipId: 'f1' })
    expect(relationFrom(row, OTHER, false)).toEqual({ state: 'pending_received', friendshipId: 'f1' })
    expect(relationFrom({ ...row, status: 'accepted' }, 'moi', false)).toEqual({ state: 'friends', friendshipId: 'f1' })
    expect(relationFrom(row, 'moi', true)).toEqual({ state: 'blocked', friendshipId: null })
  })
})

describe('ProfileHeader', () => {
  it('nom, pseudo, situation, bio, recherche et ville en texte brut', async () => {
    await renderWithProviders(<ProfileHeader profile={profile()} actions={null} />)
    expect(screen.getByText('Lina Haddad')).toBeOnTheScreen()
    expect(screen.getByText('@lina')).toBeOnTheScreen()
    expect(screen.getByText('En recherche d’emploi')).toBeOnTheScreen()
    expect(screen.getByText('Je cherche une alternance.')).toBeOnTheScreen()
    expect(screen.getByText(/Logistique/)).toBeOnTheScreen()
    expect(screen.getByText(/Lyon/)).toBeOnTheScreen()
  })
})

describe('ProfileActions', () => {
  it('son propre profil : « Modifier mon profil » vers les paramètres', async () => {
    await renderWithProviders(<ProfileActions profile={profile({ is_me: true })} relation={null} onBlocked={() => {}} />)
    await fireEvent.press(screen.getByTestId('profile-edit'))
    expect(mockPush).toHaveBeenCalledWith('/parametres/profil')
    expect(screen.queryByTestId('profile-add-friend')).toBeNull()
  })

  it('aucune relation : « Ajouter en ami » envoie la demande', async () => {
    await renderWithProviders(<ProfileActions profile={profile()} relation={relation('none')} onBlocked={() => {}} />)
    expect(screen.queryByTestId('profile-message')).toBeNull()
    await fireEvent.press(screen.getByTestId('profile-add-friend'))
    expect(mockInsert).toHaveBeenCalledWith('friendships', { requester_id: 'moi', addressee_id: OTHER })
  })

  it('demande refusée par la RLS (blocage) : message neutre', async () => {
    mockInsert.mockResolvedValueOnce({ error: { code: '42501', message: 'row-level security' } })
    await renderWithProviders(<ProfileActions profile={profile()} relation={relation('none')} onBlocked={() => {}} />)
    await fireEvent.press(screen.getByTestId('profile-add-friend'))
    expect(await screen.findByText('Impossible d’envoyer une demande d’ami à ce compte.')).toBeOnTheScreen()
  })

  it('demande reçue : Accepter et Refuser ; demande envoyée : bouton d’état', async () => {
    const { unmount } = await renderWithProviders(<ProfileActions profile={profile()} relation={relation('pending_received')} onBlocked={() => {}} />)
    expect(screen.getByTestId('profile-accept')).toBeOnTheScreen()
    expect(screen.getByRole('button', { name: 'Refuser' })).toBeOnTheScreen()
    await unmount()
    await renderWithProviders(<ProfileActions profile={profile()} relation={relation('pending_sent')} onBlocked={() => {}} />)
    expect(screen.getByTestId('profile-request-sent')).toBeOnTheScreen()
  })

  it('amis : « Message » ouvre la conversation (contrat SOCIAL)', async () => {
    await renderWithProviders(<ProfileActions profile={profile()} relation={relation('friends')} onBlocked={() => {}} />)
    await fireEvent.press(screen.getByTestId('profile-message'))
    expect(mockStart).toHaveBeenCalledWith(OTHER)
    expect(screen.getByTestId('profile-friends')).toBeOnTheScreen()
  })

  it('menu ⋯ natif : « Signaler le profil » ouvre /signaler', async () => {
    const sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation((options, callback) => {
      expect(options.options).toEqual(['Signaler le profil', 'Bloquer Lina Haddad', 'Annuler'])
      callback(0)
    })
    await renderWithProviders(<ProfileActions profile={profile()} relation={relation('none')} onBlocked={() => {}} />)
    await fireEvent.press(screen.getByTestId('profile-more'))
    expect(sheet).toHaveBeenCalled()
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/signaler', params: { type: 'profile', id: OTHER, label: 'le profil de Lina Haddad' } })
    sheet.mockRestore()
  })
})
