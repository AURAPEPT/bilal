import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { act, fireEvent, render, screen } from '@testing-library/react-native'
import { Alert, Linking } from 'react-native'
import { ThemeProvider } from '@/theme'
import { callSupportNumber } from '../call'
import { EMERGENCY_LINES, FIL_SANTE_JEUNES_CHAT, LISTENING_LINES, SUPPORT_LINES, SUPPORT_VERIFIED_ON, supportUri } from '../lines'
import { SupportCard, supportVerifiedLabel } from '../SupportCard'

const mockOpenExternal = jest.fn<(url: string) => Promise<void>>(async () => undefined)
jest.mock('@/lib/links', () => ({
  ...jest.requireActual<typeof import('@/lib/links')>('@/lib/links'),
  openExternal: (url: string) => mockOpenExternal(url),
}))

const openURL = jest.spyOn(Linking, 'openURL')
const alert = jest.spyOn(Alert, 'alert')

beforeEach(() => {
  openURL.mockReset().mockResolvedValue(undefined)
  alert.mockReset().mockImplementation(() => undefined)
})

describe('liste des numéros', () => {
  it('chaque ligne a une source officielle en https, une date de lecture et un numéro en chiffres', () => {
    for (const line of SUPPORT_LINES) {
      expect(line.source).toMatch(/^https:\/\//)
      expect(line.verifiedAt).toBe(SUPPORT_VERIFIED_ON)
      expect(line.number).toMatch(/^\d{2,10}$/)
      expect(line.display.replace(/\s/g, '')).toBe(line.number)
      expect(line.cost).toMatch(/gratuit/i)
    }
    expect(FIL_SANTE_JEUNES_CHAT.url).toMatch(/^https:\/\/www\.filsantejeunes\.com\//)
  })

  it('les numéros vérifiés le 11 décembre 2026', () => {
    expect(LISTENING_LINES.map((line) => line.number)).toEqual(['0800235236', '3114'])
    expect(EMERGENCY_LINES.map((line) => `${line.channel}:${line.number}`)).toEqual(['tel:15', 'tel:112', 'sms:114'])
  })
})

describe('appel en un geste', () => {
  it('n’accepte que les numéros de la liste, avec leur canal', () => {
    expect(supportUri('3114')).toBe('tel:3114')
    expect(supportUri('0800235236')).toBe('tel:0800235236')
    expect(supportUri('114', 'sms')).toBe('sms:114')
    expect(supportUri('114')).toBeNull()
    expect(supportUri('0612345678')).toBeNull()
    expect(supportUri('3114;0612345678')).toBeNull()
    expect(supportUri('')).toBeNull()
  })

  it('ouvre tel: pour un numéro autorisé, refuse les autres sans rien ouvrir', async () => {
    await expect(callSupportNumber('3114')).resolves.toBe('opened')
    expect(openURL).toHaveBeenCalledWith('tel:3114')
    openURL.mockClear()
    await expect(callSupportNumber('0899000000')).resolves.toBe('refused')
    expect(openURL).not.toHaveBeenCalled()
  })

  it('sans téléphone : « failed », sans lever', async () => {
    openURL.mockRejectedValue(new Error('pas de téléphone'))
    await expect(callSupportNumber('15')).resolves.toBe('failed')
  })
})

describe('SupportCard', () => {
  it('complète : lignes, horaires, tchat, urgences, date de vérification', async () => {
    await render(
      <ThemeProvider>
        <SupportCard />
      </ThemeProvider>,
    )
    expect(screen.getByText('Besoin de parler ?')).toBeTruthy()
    expect(screen.getByText('Tous les jours, de 9 h à 23 h · Anonyme et gratuit')).toBeTruthy()
    expect(screen.getByText(supportVerifiedLabel())).toBeTruthy()
    expect(supportVerifiedLabel()).toBe('Numéros vérifiés le 11 décembre 2026 sur les sites officiels.')

    await fireEvent.press(screen.getByTestId('support-call-3114'))
    await act(async () => {})
    expect(openURL).toHaveBeenCalledWith('tel:3114')

    await fireEvent.press(screen.getByTestId('support-call-114'))
    await act(async () => {})
    expect(openURL).toHaveBeenCalledWith('sms:114')

    await fireEvent.press(screen.getByTestId('support-chat'))
    expect(mockOpenExternal).toHaveBeenCalledWith(FIL_SANTE_JEUNES_CHAT.url)
  })

  it('compacte : deux boutons d’appel et les urgences ; échec → numéro affiché', async () => {
    openURL.mockRejectedValue(new Error('pas de téléphone'))
    await render(
      <ThemeProvider>
        <SupportCard compact />
      </ThemeProvider>,
    )
    expect(screen.queryByTestId('support-chat')).toBeNull()
    await fireEvent.press(screen.getByTestId('support-call-fil-sante-jeunes'))
    await act(async () => {})
    expect(openURL).toHaveBeenCalledWith('tel:0800235236')
    expect(alert).toHaveBeenCalledWith('Fil Santé Jeunes', 'Compose le 0 800 235 236 depuis un téléphone.')
    expect(screen.getByTestId('support-call-112')).toBeTruthy()
  })
})
