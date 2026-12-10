import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { act, fireEvent, render, screen } from '@testing-library/react-native'
import type { ReactElement } from 'react'
import { ThemeProvider } from '@/theme'
import { ToastProvider } from '@/ui'
import { blockConfirmMessage } from '../actions'
import { REPORT_REASONS, REPORT_REASON_ORDER, isReportReason, isReportTargetType } from '../reasons'
import { ReportForm } from '../ReportForm'
import { DUPLICATE_REPORT_MESSAGE, SELF_REPORT_MESSAGE, isDuplicateReport, normalizeDetails, submitReport } from '../submit'

type InsertResult = { error: { code?: string; message: string } | null }
const mockInsert = jest.fn<(table: string, values: unknown) => Promise<InsertResult>>()

jest.mock('@/lib/supabase', () => ({
  supabase: { from: (table: string) => ({ insert: (values: unknown) => mockInsert(table, values) }) },
}))
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { id: 'moi' } }) }))
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn() }) }))
jest.mock('expo-haptics', () => ({
  notificationAsync: () => Promise.resolve(),
  impactAsync: () => Promise.resolve(),
  NotificationFeedbackType: { Success: 'success' },
  ImpactFeedbackStyle: { Light: 'light' },
}))
jest.mock('react-native-safe-area-context', () => jest.requireActual<{ default: unknown }>('react-native-safe-area-context/jest/mock').default)

async function renderForm(ui: ReactElement) {
  const result = await render(
    <ThemeProvider>
      <ToastProvider>{ui}</ToastProvider>
    </ThemeProvider>,
  )
  await act(async () => {})
  return result
}

beforeEach(() => {
  mockInsert.mockResolvedValue({ error: null })
})

describe('motifs et cibles', () => {
  it('les motifs de la base ont tous un libellé et une aide', () => {
    expect(REPORT_REASON_ORDER.length).toBeGreaterThan(5)
    for (const reason of REPORT_REASON_ORDER) {
      expect(REPORT_REASONS[reason].label).toBeTruthy()
      expect(REPORT_REASONS[reason].hint).toBeTruthy()
    }
    expect(isReportReason('spam')).toBe(true)
    expect(isReportReason('n_importe_quoi')).toBe(false)
    expect(isReportTargetType('post')).toBe(true)
    expect(isReportTargetType('ville')).toBe(false)
  })

  it('le message de blocage explique ce qui change', () => {
    expect(blockConfirmMessage()).toMatch(/\S/)
  })
})

describe('submitReport', () => {
  it('envoie seulement cible, motif et détail (nettoyé)', async () => {
    await expect(submitReport({ targetType: 'post', targetId: 'p1', reason: 'spam', details: '   ' }, 'moi')).resolves.toEqual({ status: 'sent' })
    expect(mockInsert).toHaveBeenCalledWith('reports', { target_type: 'post', target_id: 'p1', reason: 'spam', details: null })
  })

  it('doublon (reports_once_per_target) : statut « duplicate », pas une erreur', async () => {
    mockInsert.mockResolvedValueOnce({ error: { code: '23505', message: 'duplicate key value violates unique constraint "reports_once_per_target"' } })
    await expect(submitReport({ targetType: 'comment', targetId: 'c1', reason: 'haine' }, 'moi')).resolves.toEqual({ status: 'duplicate' })
  })

  it('on ne se signale pas soi-même', async () => {
    await expect(submitReport({ targetType: 'profile', targetId: 'moi', reason: 'spam' }, 'moi')).resolves.toEqual({
      status: 'error',
      message: SELF_REPORT_MESSAGE,
    })
    expect(mockInsert).not.toHaveBeenCalled()
  })

  it('autre erreur : message en français', async () => {
    mockInsert.mockRejectedValueOnce(new TypeError('Network request failed'))
    const result = await submitReport({ targetType: 'post', targetId: 'p1', reason: 'spam' }, 'moi')
    expect(result.status).toBe('error')
  })

  it('normalizeDetails et isDuplicateReport', () => {
    expect(normalizeDetails(undefined)).toBeNull()
    expect(normalizeDetails('  oui  ')).toBe('oui')
    expect(normalizeDetails('x'.repeat(900))).toHaveLength(500)
    expect(isDuplicateReport({ code: '23505' })).toBe(true)
    expect(isDuplicateReport({ message: 'violates reports_once_per_target' })).toBe(true)
    expect(isDuplicateReport({ code: '42501' })).toBe(false)
    expect(isDuplicateReport(null)).toBe(false)
  })
})

describe('ReportForm', () => {
  it('demande un motif, puis envoie et confirme', async () => {
    await renderForm(<ReportForm targetType="post" targetId="p1" targetLabel="le post de Lina" onClose={() => {}} />)
    expect(screen.getByLabelText('Pourquoi signales-tu le post de Lina ?')).toBeOnTheScreen()

    await fireEvent.press(screen.getByTestId('report-submit'))
    expect(screen.getByText('Choisis la raison qui correspond le mieux.')).toBeOnTheScreen()
    expect(mockInsert).not.toHaveBeenCalled()

    await fireEvent.press(screen.getByTestId('report-reason-arnaque'))
    expect(screen.getByTestId('report-reason-arnaque')).toBeChecked()
    await fireEvent.changeText(screen.getByTestId('report-details'), 'Demande un virement')
    await fireEvent.press(screen.getByTestId('report-submit'))
    expect(mockInsert).toHaveBeenCalledWith('reports', { target_type: 'post', target_id: 'p1', reason: 'arnaque', details: 'Demande un virement' })
    expect(await screen.findByTestId('report-sent')).toBeOnTheScreen()
  })

  it('doublon : message gentil, pas d’erreur', async () => {
    mockInsert.mockResolvedValueOnce({ error: { code: '23505', message: 'reports_once_per_target' } })
    const onClose = jest.fn()
    await renderForm(<ReportForm targetType="profile" targetId="autre" onClose={onClose} />)
    await fireEvent.press(screen.getByTestId('report-reason-spam'))
    await fireEvent.press(screen.getByTestId('report-submit'))
    expect(await screen.findByTestId('report-duplicate')).toBeOnTheScreen()
    expect(screen.getByText(DUPLICATE_REPORT_MESSAGE)).toBeOnTheScreen()
    await fireEvent.press(screen.getByRole('button', { name: 'Fermer' }))
    expect(onClose).toHaveBeenCalled()
  })
})
