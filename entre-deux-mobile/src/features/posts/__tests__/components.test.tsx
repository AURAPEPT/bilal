import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { act, fireEvent, render, screen } from '@testing-library/react-native'
import type { ReactElement } from 'react'
import type { PostView } from '@/shared/posts/types'
import { ThemeProvider } from '@/theme'
import { ActionSheetProvider, ToastProvider } from '@/ui'
import { PostComposer } from '../composer/PostComposer'
import type { PublishInput } from '../composer/publish'
import { postKeys } from '../keys'
import { PostCard } from '../PostCard'

const mockSetLike = jest.fn<(postId: string, userId: string, liked: boolean) => Promise<void>>()
const mockPublish = jest.fn<(input: PublishInput) => Promise<{ id: string }>>()
const mockImpact = jest.fn<() => Promise<void>>()

jest.mock('../api', () => ({
  ...jest.requireActual<typeof import('../api')>('../api'),
  setPostLike: (postId: string, userId: string, liked: boolean) => mockSetLike(postId, userId, liked),
}))
jest.mock('../composer/publish', () => ({
  ...jest.requireActual<typeof import('../composer/publish')>('../composer/publish'),
  publishPost: (input: PublishInput) => mockPublish(input),
}))
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { id: 'moi' }, profile: null }) }))
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), navigate: jest.fn(), back: jest.fn() }) }))
jest.mock('expo-haptics', () => ({
  notificationAsync: () => Promise.resolve(),
  impactAsync: () => mockImpact(),
  selectionAsync: () => Promise.resolve(),
  NotificationFeedbackType: { Success: 'success', Error: 'error' },
  ImpactFeedbackStyle: { Light: 'light' },
}))
jest.mock('react-native-safe-area-context', () => jest.requireActual<{ default: unknown }>('react-native-safe-area-context/jest/mock').default)

const POST: PostView = {
  id: 'p1',
  body: 'Astuce : le CV en une page passe mieux.',
  category: 'tip',
  visibility: 'public',
  community_id: null,
  created_at: new Date(Date.now() - 5 * 60_000).toISOString(),
  edited_at: null,
  author: { id: 'a1', username: 'lina', display_name: 'Lina', avatar_url: null },
  media: [],
  like_count: 2,
  comment_count: 1,
  liked_by_me: false,
  participant_count: 0,
  is_participating: false,
  is_mine: false,
  community: null,
}

async function renderWithProviders(ui: ReactElement, client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } } })) {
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

/** Carte branchée sur le cache, comme dans l'écran du post. */
function CachedCard({ id }: { id: string }) {
  const { data } = useQuery<PostView | null>({ queryKey: postKeys.detail(id), queryFn: () => null, enabled: false })
  return data ? <PostCard post={data} /> : null
}

beforeEach(() => {
  mockSetLike.mockResolvedValue(undefined)
  mockImpact.mockResolvedValue(undefined)
})

describe('PostCard', () => {
  it('affiche l’auteur, le texte et les compteurs', async () => {
    await renderWithProviders(<PostCard post={POST} />)
    expect(screen.getByRole('link', { name: 'Lina, @lina' })).toBeOnTheScreen()
    expect(screen.getByText('Astuce : le CV en une page passe mieux.')).toBeOnTheScreen()
    expect(screen.getByRole('button', { name: 'J’aime, 2 mentions' })).toBeOnTheScreen()
    expect(screen.getByRole('button', { name: 'Voir les 1 commentaire' })).toBeOnTheScreen()
  })

  it('« j’aime » optimiste avec retour haptique, enregistré pour la bonne personne', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity }, mutations: { gcTime: Infinity } } })
    client.setQueryData(postKeys.detail('p1'), POST)
    await renderWithProviders(<CachedCard id="p1" />, client)
    await fireEvent.press(screen.getByTestId('post-like-p1'))
    expect(screen.getByTestId('post-like-p1')).toHaveAccessibleName('J’aime, 3 mentions')
    expect(screen.getByTestId('post-like-p1')).toBeSelected()
    expect(mockImpact).toHaveBeenCalled()
    expect(mockSetLike).toHaveBeenCalledWith('p1', 'moi', true)
  })

  it('échec réseau : le « j’aime » est annulé et un message s’affiche', async () => {
    mockSetLike.mockRejectedValueOnce(new TypeError('Network request failed'))
    const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity }, mutations: { gcTime: Infinity } } })
    client.setQueryData(postKeys.detail('p1'), POST)
    await renderWithProviders(<CachedCard id="p1" />, client)
    await fireEvent.press(screen.getByTestId('post-like-p1'))
    await act(async () => {})
    expect(screen.getByTestId('post-like-p1')).toHaveAccessibleName('J’aime, 2 mentions')
    expect(screen.getByText(/^J’aime non enregistré\./)).toBeOnTheScreen()
  })
})

describe('PostComposer', () => {
  it('préremplissage (catégorie, texte) puis publication : formulaire vidé', async () => {
    mockPublish.mockResolvedValue({ id: 'nouveau' })
    const onPublished = jest.fn()
    await renderWithProviders(<PostComposer initialCategory="tip" initialBody="Mon astuce" onPublished={onPublished} />)
    expect(screen.getByTestId('compose-category-tip')).toBeChecked()
    expect(screen.getByTestId('compose-body').props.value).toBe('Mon astuce')
    await fireEvent.press(screen.getByTestId('compose-submit'))
    expect(mockPublish).toHaveBeenCalledWith(expect.objectContaining({ userId: 'moi', body: 'Mon astuce', category: 'tip', visibility: 'public', communityId: null }))
    expect(onPublished).toHaveBeenCalledWith('nouveau')
    expect(screen.getByTestId('compose-body').props.value).toBe('')
  })

  it('texte refusé par le filtre (content_filtered) : message sous le champ, texte gardé', async () => {
    mockPublish.mockRejectedValue({ code: 'P0001', message: 'content_filtered', hint: 'posts.body' })
    const onPublished = jest.fn()
    await renderWithProviders(<PostComposer onPublished={onPublished} />)
    await fireEvent.changeText(screen.getByTestId('compose-body'), 'Texte interdit')
    await fireEvent.press(screen.getByTestId('compose-submit'))
    expect(onPublished).not.toHaveBeenCalled()
    expect(screen.getByTestId('compose-body').props.value).toBe('Texte interdit')
    expect(screen.getByText('Ton texte contient un terme refusé par nos règles. Reformule-le.')).toBeOnTheScreen()
  })

  it('brouillon vide : rien n’est envoyé', async () => {
    await renderWithProviders(<PostComposer onPublished={() => {}} />)
    await fireEvent.press(screen.getByTestId('compose-submit'))
    expect(mockPublish).not.toHaveBeenCalled()
  })
})
