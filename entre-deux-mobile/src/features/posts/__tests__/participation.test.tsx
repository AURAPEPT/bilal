import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { act, fireEvent, render, screen } from '@testing-library/react-native'
import type { ReactElement } from 'react'
import {
  canJoinOuting,
  participantCountLabel,
  participationButtonLabel,
  type PostParticipant,
  type PostView,
} from '@/shared/posts/types'
import { ThemeProvider } from '@/theme'
import { ActionSheetProvider, ToastProvider } from '@/ui'
import { toParticipants, toPostView, type PostRow } from '../api'
import { participationPatch } from '../cache'
import { postKeys } from '../keys'
import { ParticipantList } from '../ParticipantList'
import { PostCard } from '../PostCard'

const mockSetParticipation = jest.fn<(postId: string, userId: string, participating: boolean) => Promise<void>>()
const mockFetchParticipants = jest.fn<(postId: string) => Promise<PostParticipant[]>>()
const mockImpact = jest.fn<() => Promise<void>>()
const mockPush = jest.fn()

jest.mock('../api', () => ({
  ...jest.requireActual<typeof import('../api')>('../api'),
  setParticipation: (postId: string, userId: string, participating: boolean) => mockSetParticipation(postId, userId, participating),
  fetchParticipants: (postId: string) => mockFetchParticipants(postId),
}))
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { id: 'moi' }, profile: null }) }))
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush, navigate: jest.fn(), back: jest.fn() }) }))
jest.mock('expo-haptics', () => ({
  notificationAsync: () => Promise.resolve(),
  impactAsync: (style: string) => mockImpact(style as never),
  selectionAsync: () => Promise.resolve(),
  NotificationFeedbackType: { Success: 'success', Error: 'error' },
  ImpactFeedbackStyle: { Light: 'light' },
}))
jest.mock('react-native-safe-area-context', () => jest.requireActual<{ default: unknown }>('react-native-safe-area-context/jest/mock').default)

const OUTING: PostView = {
  id: 's1',
  body: 'Ciné samedi 20 h, qui vient ?',
  category: 'sortie',
  visibility: 'public',
  community_id: null,
  created_at: new Date(Date.now() - 5 * 60_000).toISOString(),
  edited_at: null,
  author: { id: 'a1', username: 'lina', display_name: 'Lina', avatar_url: null },
  media: [],
  like_count: 0,
  comment_count: 0,
  liked_by_me: false,
  participant_count: 3,
  is_participating: false,
  is_mine: false,
  community: null,
}

function client() {
  return new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } } })
}

async function renderWithProviders(ui: ReactElement, queryClient = client()) {
  const result = await render(
    <QueryClientProvider client={queryClient}>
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

/** Carte branchée sur le cache, comme dans l'écran du post. */
function CachedCard({ id }: { id: string }) {
  const { data } = useQuery<PostView | null>({ queryKey: postKeys.detail(id), queryFn: () => null, enabled: false })
  return data ? <PostCard post={data} /> : null
}

beforeEach(() => {
  mockSetParticipation.mockReset()
  mockSetParticipation.mockResolvedValue(undefined)
  mockFetchParticipants.mockReset()
  mockFetchParticipants.mockResolvedValue([])
  mockImpact.mockReset()
  mockImpact.mockResolvedValue(undefined)
  mockPush.mockReset()
})

describe('libellés partagés des sorties', () => {
  it('compteur et nom accessible du bouton', () => {
    expect(participantCountLabel(0)).toBe('Personne pour l’instant')
    expect(participantCountLabel(1)).toBe('1 participant')
    expect(participantCountLabel(4)).toBe('4 participants')
    expect(participationButtonLabel(false, 4)).toBe('Je viens à cette sortie, 4 participants')
    expect(participationButtonLabel(true, 1)).toBe('J’y vais, 1 participant')
    expect(participationButtonLabel(false, -2)).toBe('Je viens à cette sortie, 0 participant')
  })

  it('on ne vient qu’à la sortie des autres', () => {
    expect(canJoinOuting({ category: 'sortie', is_mine: false })).toBe(true)
    expect(canJoinOuting({ category: 'sortie', is_mine: true })).toBe(false)
    expect(canJoinOuting({ category: 'tip', is_mine: false })).toBe(false)
  })
})

describe('transformations', () => {
  it('participationPatch : +1, -1, jamais négatif, sans double comptage', () => {
    expect(participationPatch({ participant_count: 3 }, true, false)).toEqual({ is_participating: true, participant_count: 4 })
    expect(participationPatch({ participant_count: 3 }, false, true)).toEqual({ is_participating: false, participant_count: 2 })
    expect(participationPatch({ participant_count: 0 }, false, true)).toEqual({ is_participating: false, participant_count: 0 })
    expect(participationPatch({ participant_count: 3 }, true, true)).toEqual({ is_participating: true, participant_count: 3 })
  })

  it('toPostView : compteur et participation de la personne', () => {
    const row: PostRow = {
      id: 's1',
      body: 'Ciné',
      category: 'sortie',
      visibility: 'public',
      community_id: null,
      created_at: '2026-12-10T10:00:00.000Z',
      edited_at: null,
      like_count: 0,
      comment_count: 0,
      participant_count: 5,
      author_id: 'a1',
      author: null,
      post_media: null,
      community: null,
    }
    const base = { liked: new Set<string>(), urls: {}, viewerId: 'moi' }
    expect(toPostView(row, base)).toMatchObject({ participant_count: 5, is_participating: false })
    expect(toPostView(row, { ...base, participating: new Set(['s1']) })).toMatchObject({ participant_count: 5, is_participating: true })
  })

  it('toParticipants : profils masqués (blocage) ignorés, date d’arrivée gardée', () => {
    const people = toParticipants([
      { created_at: '2026-12-10T10:00:00.000Z', user: { id: 'u1', username: 'sam', display_name: 'Sam', avatar_path: null } },
      { created_at: '2026-12-10T11:00:00.000Z', user: null },
      { created_at: '2026-12-10T12:00:00.000Z', user: [{ id: 'u2', username: 'ines', display_name: 'Inès', avatar_path: null }] },
    ])
    expect(people.map((p) => [p.username, p.joined_at])).toEqual([
      ['sam', '2026-12-10T10:00:00.000Z'],
      ['ines', '2026-12-10T12:00:00.000Z'],
    ])
  })
})

describe('« Je viens » sur la carte d’une sortie', () => {
  it('nom accessible avec le nombre de participants', async () => {
    await renderWithProviders(<PostCard post={OUTING} />)
    expect(screen.getByRole('button', { name: 'Je viens à cette sortie, 3 participants' })).toBeOnTheScreen()
    expect(screen.getByText('3 participants')).toBeOnTheScreen()
  })

  it('optimiste, retour haptique léger, enregistré pour la bonne personne', async () => {
    const queryClient = client()
    queryClient.setQueryData(postKeys.detail('s1'), OUTING)
    await renderWithProviders(<CachedCard id="s1" />, queryClient)
    await fireEvent.press(screen.getByTestId('outing-toggle-s1'))
    expect(screen.getByTestId('outing-toggle-s1')).toHaveAccessibleName('J’y vais, 4 participants')
    expect(screen.getByTestId('outing-toggle-s1')).toBeSelected()
    expect(screen.getByText('J’y vais ✓')).toBeOnTheScreen()
    expect(mockImpact).toHaveBeenCalledWith('light')
    expect(mockSetParticipation).toHaveBeenCalledWith('s1', 'moi', true)
  })

  it('échec : retour en arrière et message', async () => {
    mockSetParticipation.mockRejectedValueOnce({ code: 'P0001', message: 'rate_limited' })
    const queryClient = client()
    queryClient.setQueryData(postKeys.detail('s1'), OUTING)
    await renderWithProviders(<CachedCard id="s1" />, queryClient)
    await fireEvent.press(screen.getByTestId('outing-toggle-s1'))
    await act(async () => {})
    expect(screen.getByTestId('outing-toggle-s1')).toHaveAccessibleName('Je viens à cette sortie, 3 participants')
    expect(screen.getByText(/^Participation non enregistrée\. Doucement/)).toBeOnTheScreen()
  })

  it('l’auteur voit le compteur, sans bouton', async () => {
    await renderWithProviders(<PostCard post={{ ...OUTING, is_mine: true }} />)
    expect(screen.queryByTestId('outing-toggle-s1')).toBeNull()
    expect(screen.getByText('Tu organises')).toBeOnTheScreen()
  })

  it('pas de barre de sortie sur un autre type de post', async () => {
    await renderWithProviders(<PostCard post={{ ...OUTING, category: 'tip' }} />)
    expect(screen.queryByTestId('outing-s1')).toBeNull()
  })
})

describe('Qui vient ?', () => {
  it('liste les participants, liens vers leur profil', async () => {
    mockFetchParticipants.mockResolvedValue([
      { id: 'u1', username: 'sam', display_name: 'Sam', avatar_url: null, joined_at: '2026-12-10T10:00:00.000Z' },
    ])
    await renderWithProviders(<ParticipantList postId="s1" total={1} isMine={false} />)
    await act(async () => {})
    expect(screen.getByText('1 participant')).toBeOnTheScreen()
    await fireEvent.press(screen.getByRole('link', { name: 'Sam, @sam' }))
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/u/[username]', params: { username: 'sam' } })
  })

  it('personne encore : invitation douce', async () => {
    await renderWithProviders(<ParticipantList postId="s1" total={0} isMine />)
    await act(async () => {})
    expect(screen.getByText('Personne pour l’instant')).toBeOnTheScreen()
    expect(screen.getByText(/Partage ta sortie/)).toBeOnTheScreen()
  })
})
