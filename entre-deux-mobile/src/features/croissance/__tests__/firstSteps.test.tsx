import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen } from '@testing-library/react-native'
import { ThemeProvider } from '@/theme'
import { ToastProvider } from '@/ui'
import {
  DEFAULT_PREFS,
  FIRST_STEPS,
  cardMode,
  encouragement,
  firstStepsKey,
  firstStepsProgress,
  parsePrefs,
  progressLabel,
  type FirstStepsFacts,
} from '../firstSteps'
import { FirstStepsCard } from '../FirstStepsCard'
import { clearFirstStepsPrefs } from '../useFirstSteps'

const USER_ID = '11111111-2222-4333-8444-555555555555'
const NONE: FirstStepsFacts = { hasAvatar: false, posts: 0, groups: 0, friends: 0, applications: 0 }
const ALL: FirstStepsFacts = { hasAvatar: true, posts: 3, groups: 1, friends: 2, applications: 1 }

/* ---------- Simulations ---------- */

const mockPush = jest.fn()
const mockNavigate = jest.fn()
const mockImpact = jest.fn<() => Promise<void>>(async () => undefined)
let mockAvatar: string | null = null
let mockApplications: unknown[] = []
let mockCounts: Record<string, number | null> = {}
let mockFail = false
const mockQueries: { table: string; calls: string[] }[] = []

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react')
  return {
    useRouter: () => ({ push: mockPush, navigate: mockNavigate }),
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  }
})
jest.mock('expo-haptics', () => ({ impactAsync: () => mockImpact(), ImpactFeedbackStyle: { Light: 'light' } }))
jest.mock('react-native-safe-area-context', () => jest.requireActual<{ default: unknown }>('react-native-safe-area-context/jest/mock').default)
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { id: '11111111-2222-4333-8444-555555555555' }, profile: { avatar_path: mockAvatar } }) }))
jest.mock('@/features/suivi/useSuivi', () => ({ useSuivi: () => ({ ready: true, data: { applications: mockApplications } }) }))
jest.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      const entry = { table, calls: [] as string[] }
      mockQueries.push(entry)
      const builder = {
        select: (columns: string, options: unknown) => {
          entry.calls.push(`select ${columns} ${JSON.stringify(options)}`)
          return builder
        },
        eq: (column: string, value: string) => {
          entry.calls.push(`eq ${column}=${value}`)
          return builder
        },
        or: (filter: string) => {
          entry.calls.push(`or ${filter}`)
          return builder
        },
        then: (resolve: (value: { count: number | null; error: Error | null }) => void) =>
          resolve(mockFail ? { count: null, error: new Error('réseau') } : { count: mockCounts[table] ?? 0, error: null }),
      }
      return builder
    },
  },
}))

async function renderCard() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })
  const result = await render(
    <QueryClientProvider client={client}>
      <ThemeProvider>
        <ToastProvider>
          <FirstStepsCard />
        </ToastProvider>
      </ThemeProvider>
    </QueryClientProvider>,
  )
  await act(async () => {})
  await act(async () => {})
  return result
}

beforeEach(async () => {
  await AsyncStorage.clear()
  mockAvatar = null
  mockApplications = []
  mockCounts = {}
  mockFail = false
  mockQueries.length = 0
})

/* ---------- Logique pure ---------- */

describe('firstStepsProgress', () => {
  it('5 étapes, dans l’ordre, chacune vers son écran', () => {
    expect(FIRST_STEPS.map((s) => [s.id, s.href])).toEqual([
      ['photo', '/parametres/profil'],
      ['post', '/poster'],
      ['group', '/groupes'],
      ['friend', '/amis'],
      ['candidature', '/taff/candidature'],
    ])
  })

  it('compte les étapes faites', () => {
    expect(firstStepsProgress(NONE)).toMatchObject({ done: 0, total: 5, complete: false })
    const some = firstStepsProgress({ ...NONE, hasAvatar: true, posts: 1, applications: 4 })
    expect(some.done).toBe(3)
    expect(some.steps.filter((s) => s.done).map((s) => s.id)).toEqual(['photo', 'post', 'candidature'])
    expect(firstStepsProgress(ALL)).toMatchObject({ done: 5, complete: true })
  })

  it('libellés : « 3 étapes sur 5 faites », singulier à 0 et 1', () => {
    expect(progressLabel(3, 5)).toBe('3 étapes sur 5 faites')
    expect(progressLabel(1, 5)).toBe('1 étape sur 5 faite')
    expect(progressLabel(0, 5)).toBe('0 étape sur 5 faite')
  })

  it('encouragements jamais culpabilisants', () => {
    for (let done = 0; done <= 4; done++) {
      const text = encouragement(done, 5)
      expect(text.length).toBeGreaterThan(0)
      expect(text).not.toMatch(/encore rien|toujours pas|dépêche|il faut|tu dois/i)
    }
  })
})

describe('préférences et état de la carte', () => {
  it('parsePrefs : valeurs sûres par défaut', () => {
    expect(parsePrefs(null)).toEqual(DEFAULT_PREFS)
    expect(parsePrefs('pas du json')).toEqual(DEFAULT_PREFS)
    expect(parsePrefs('[1,2]')).toEqual(DEFAULT_PREFS)
    expect(parsePrefs('{"hidden":"oui"}')).toEqual(DEFAULT_PREFS)
    expect(parsePrefs('{"hidden":true,"sawIncomplete":true,"celebrated":false}')).toEqual({ hidden: true, sawIncomplete: true, celebrated: false })
  })

  it('cardMode', () => {
    const incomplete = { complete: false }
    const complete = { complete: true }
    expect(cardMode(incomplete, DEFAULT_PREFS)).toBe('steps')
    expect(cardMode(incomplete, { ...DEFAULT_PREFS, hidden: true })).toBe('none')
    // Tout fait sans avoir vu la carte incomplète ici (compte ancien) : pas de bravo.
    expect(cardMode(complete, DEFAULT_PREFS)).toBe('none')
    expect(cardMode(complete, { ...DEFAULT_PREFS, sawIncomplete: true })).toBe('bravo')
    expect(cardMode(complete, { hidden: false, sawIncomplete: true, celebrated: true })).toBe('none')
  })

  it('clearFirstStepsPrefs : un compte, ou tous', async () => {
    await AsyncStorage.multiSet([
      [firstStepsKey('a'), '{"hidden":true}'],
      [firstStepsKey('b'), '{"hidden":true}'],
      ['autre-cle', 'x'],
    ])
    await clearFirstStepsPrefs('a')
    expect(await AsyncStorage.getItem(firstStepsKey('a'))).toBeNull()
    expect(await AsyncStorage.getItem(firstStepsKey('b'))).not.toBeNull()
    await clearFirstStepsPrefs()
    expect(await AsyncStorage.getItem(firstStepsKey('b'))).toBeNull()
    expect(await AsyncStorage.getItem('autre-cle')).toBe('x')
  })
})

/* ---------- Composant ---------- */

describe('FirstStepsCard', () => {
  it('comptages Supabase en head: true, filtrés sur le compte connecté', async () => {
    await renderCard()
    const byTable = Object.fromEntries(mockQueries.map((q) => [q.table, q.calls]))
    expect(byTable.posts).toEqual(['select id {"count":"exact","head":true}', `eq author_id=${USER_ID}`])
    expect(byTable.community_members).toEqual(['select community_id {"count":"exact","head":true}', `eq user_id=${USER_ID}`, 'eq status=active'])
    expect(byTable.friendships).toEqual([
      'select id {"count":"exact","head":true}',
      'eq status=accepted',
      `or requester_id.eq.${USER_ID},addressee_id.eq.${USER_ID}`,
    ])
  })

  it('affiche la progression, lit l’état de chaque étape et ouvre le bon écran', async () => {
    mockAvatar = `${USER_ID}/avatar.png`
    mockCounts = { posts: 2 }
    await renderCard()
    expect(screen.getByText('Tes premiers pas')).toBeTruthy()
    expect(screen.getByTestId('first-steps-summary')).toHaveTextContent('2 étapes sur 5 faites')
    expect(screen.getByRole('button', { name: 'Mettre une photo de profil, fait' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Rejoindre un groupe, à faire' })).toBeTruthy()

    await fireEvent.press(screen.getByTestId('first-steps-group'))
    expect(mockNavigate).toHaveBeenCalledWith('/groupes')
    await fireEvent.press(screen.getByTestId('first-steps-friend'))
    expect(mockPush).toHaveBeenCalledWith('/amis')
    await fireEvent.press(screen.getByTestId('first-steps-candidature'))
    expect(mockPush).toHaveBeenCalledWith('/taff/candidature')

    // Vue incomplète notée (pour le bravo plus tard).
    expect(parsePrefs(await AsyncStorage.getItem(firstStepsKey(USER_ID))).sawIncomplete).toBe(true)
  })

  it('« Masquer » cache la carte, mémorisé pour le compte', async () => {
    const { unmount } = await renderCard()
    await fireEvent.press(screen.getByRole('button', { name: 'Masquer' }))
    await act(async () => {})
    expect(screen.queryByTestId('first-steps')).toBeNull()
    expect(parsePrefs(await AsyncStorage.getItem(firstStepsKey(USER_ID))).hidden).toBe(true)
    await unmount()
    await renderCard()
    expect(screen.queryByTestId('first-steps')).toBeNull()
  })

  it('tout fait après l’avoir vue incomplète : bravo une seule fois, haptique légère', async () => {
    await AsyncStorage.setItem(firstStepsKey(USER_ID), JSON.stringify({ hidden: false, sawIncomplete: true, celebrated: false }))
    mockAvatar = `${USER_ID}/a.png`
    mockCounts = { posts: 1, community_members: 1, friendships: 1 }
    mockApplications = [{ id: 'x' }]
    const { unmount } = await renderCard()
    expect(screen.getByTestId('first-steps-bravo')).toBeTruthy()
    expect(screen.getByText('Bravo, tes premiers pas sont faits')).toBeTruthy()
    expect(mockImpact).toHaveBeenCalledTimes(1)
    expect(parsePrefs(await AsyncStorage.getItem(firstStepsKey(USER_ID))).celebrated).toBe(true)

    await fireEvent.press(screen.getByTestId('first-steps-bravo-close'))
    expect(screen.queryByTestId('first-steps-bravo')).toBeNull()
    await unmount()

    await renderCard()
    expect(screen.queryByTestId('first-steps-bravo')).toBeNull()
    expect(screen.queryByTestId('first-steps')).toBeNull()
    expect(mockImpact).toHaveBeenCalledTimes(1)
  })

  it('tout fait sans l’avoir vue incomplète (compte ancien) : rien', async () => {
    mockAvatar = `${USER_ID}/a.png`
    mockCounts = { posts: 1, community_members: 1, friendships: 1 }
    mockApplications = [{ id: 'x' }]
    await renderCard()
    expect(screen.queryByTestId('first-steps')).toBeNull()
    expect(screen.queryByTestId('first-steps-bravo')).toBeNull()
    expect(mockImpact).not.toHaveBeenCalled()
  })

  it('erreur réseau : carte cachée, aucune erreur affichée', async () => {
    mockFail = true
    await renderCard()
    expect(screen.queryByTestId('first-steps')).toBeNull()
  })
})
