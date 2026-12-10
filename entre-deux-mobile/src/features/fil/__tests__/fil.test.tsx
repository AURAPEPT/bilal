import { describe, expect, it, jest } from '@jest/globals'
import { act, fireEvent, render, screen } from '@testing-library/react-native'
import type { ReactElement } from 'react'
import { ThemeProvider } from '@/theme'
import { CategoryFilter } from '../CategoryFilter'
import { FeedEmpty } from '../FeedEmpty'
import { TIP_WINDOW_MS, pickTipOfTheDay } from '../tipOfTheDay'

const mockPush = jest.fn()
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush, navigate: mockPush }) }))

async function renderWithTheme(ui: ReactElement) {
  const result = await render(<ThemeProvider>{ui}</ThemeProvider>)
  await act(async () => {})
  return result
}

const NOW = Date.parse('2026-12-10T12:00:00Z')
const at = (hoursAgo: number) => new Date(NOW - hoursAgo * 3_600_000).toISOString()

describe('pickTipOfTheDay', () => {
  it('l’Astuce la plus aimée des dernières 24 h', () => {
    const posts = [
      { id: 'a', category: 'tip' as const, created_at: at(2), like_count: 3 },
      { id: 'b', category: 'tip' as const, created_at: at(5), like_count: 7 },
      { id: 'c', category: 'discut' as const, created_at: at(1), like_count: 50 },
      { id: 'd', category: 'tip' as const, created_at: at(30), like_count: 90 },
    ]
    expect(pickTipOfTheDay(posts, NOW)).toBe('b')
  })

  it('égalité : la plus récente ; aucun « j’aime » : aucune mise en avant', () => {
    expect(
      pickTipOfTheDay(
        [
          { id: 'old', category: 'tip', created_at: at(10), like_count: 2 },
          { id: 'new', category: 'tip', created_at: at(1), like_count: 2 },
        ],
        NOW,
      ),
    ).toBe('new')
    expect(pickTipOfTheDay([{ id: 'x', category: 'tip', created_at: at(1), like_count: 0 }], NOW)).toBeNull()
    expect(pickTipOfTheDay([], NOW)).toBeNull()
  })

  it('fenêtre de 24 h exactement, date illisible ignorée', () => {
    expect(pickTipOfTheDay([{ id: 'edge', category: 'tip', created_at: new Date(NOW - TIP_WINDOW_MS).toISOString(), like_count: 1 }], NOW)).toBe('edge')
    expect(pickTipOfTheDay([{ id: 'bad', category: 'tip', created_at: 'hier', like_count: 4 }], NOW)).toBeNull()
  })
})

describe('CategoryFilter', () => {
  it('puces radio : Tout coché par défaut, toucher une catégorie la choisit, la retoucher revient à Tout', async () => {
    const onChange = jest.fn()
    const { rerender } = await renderWithTheme(<CategoryFilter value={undefined} onChange={onChange} />)
    expect(screen.getByTestId('filter-all')).toBeChecked()
    expect(screen.queryByTestId('tip-of-the-day')).toBeNull()
    await fireEvent.press(screen.getByTestId('filter-tip'))
    expect(onChange).toHaveBeenLastCalledWith('tip')

    await rerender(
      <ThemeProvider>
        <CategoryFilter value="tip" onChange={onChange} />
      </ThemeProvider>,
    )
    expect(screen.getByTestId('filter-tip')).toBeChecked()
    expect(screen.getByTestId('filter-all')).not.toBeChecked()
    await fireEvent.press(screen.getByTestId('filter-tip'))
    expect(onChange).toHaveBeenLastCalledWith(undefined)
  })

  it('« Astuce du jour » seulement s’il y a un post à mettre en avant', async () => {
    const onOpenTip = jest.fn()
    await renderWithTheme(<CategoryFilter value={undefined} onChange={() => {}} tipOfTheDayId="p7" onOpenTip={onOpenTip} />)
    await fireEvent.press(screen.getByRole('link', { name: 'Astuce du jour' }))
    expect(onOpenTip).toHaveBeenCalledWith('p7')
  })
})

describe('FeedEmpty', () => {
  it('invite à poster dans la catégorie choisie, ou à trouver des gens', async () => {
    await renderWithTheme(<FeedEmpty category="tip" />)
    expect(screen.getByTestId('feed-empty')).toBeOnTheScreen()
    await fireEvent.press(screen.getByTestId('feed-empty-post'))
    expect(mockPush).toHaveBeenLastCalledWith(expect.objectContaining({ pathname: '/poster', params: expect.objectContaining({ category: 'tip' }) }))
    await fireEvent.press(screen.getByRole('button', { name: /Trouver des gens/ }))
    expect(mockPush).toHaveBeenLastCalledWith('/amis')
  })
})
