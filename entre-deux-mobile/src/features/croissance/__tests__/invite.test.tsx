import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { act, fireEvent, render, screen } from '@testing-library/react-native'
import { Share } from 'react-native'
import { ThemeProvider } from '@/theme'
import { ToastProvider } from '@/ui'
import { INVITE_MESSAGE, INVITE_TITLE, inviteContent, inviteFriends, inviteUrl } from '../invite'
import { InviteFriendsButton } from '../InviteFriendsButton'

jest.mock('react-native-safe-area-context', () => jest.requireActual<{ default: unknown }>('react-native-safe-area-context/jest/mock').default)

const shareSpy = jest.spyOn(Share, 'share')

beforeEach(() => {
  shareSpy.mockReset()
  shareSpy.mockResolvedValue({ action: 'sharedAction', activityType: undefined })
})

describe('message d’invitation', () => {
  it('court, au tutoiement, sans promesse ni chiffre', () => {
    expect(INVITE_MESSAGE.length).toBeLessThanOrEqual(140)
    expect(INVITE_MESSAGE).toMatch(/Viens/)
    expect(INVITE_MESSAGE).not.toMatch(/\d/)
    expect(INVITE_MESSAGE).not.toMatch(/\bvous\b/i)
  })

  it('adresse nue du site : aucun paramètre de traçage, aucun chemin', () => {
    expect(inviteUrl('https://entre-deux.test')).toBe('https://entre-deux.test/')
    expect(inviteUrl('https://entre-deux.test/fil?utm_source=app&ref=moi#x')).toBe('https://entre-deux.test/')
    expect(inviteUrl('http://localhost:3000')).toBe('http://localhost:3000/')
    expect(inviteUrl('javascript:alert(1)')).toBeNull()
    expect(inviteUrl('pas une adresse')).toBeNull()
    expect(inviteUrl(null)).toBeNull()
    // Valeur par défaut : EXPO_PUBLIC_SITE_URL (jest.setup.ts).
    expect(inviteUrl()).toBe('https://entre-deux.test/')
  })

  it('iOS : lien à part (aperçu) ; ailleurs : lien dans le message', () => {
    expect(inviteContent('https://entre-deux.test/', 'ios')).toEqual({ title: INVITE_TITLE, message: INVITE_MESSAGE, url: 'https://entre-deux.test/' })
    expect(inviteContent('https://entre-deux.test/', 'android')).toEqual({ title: INVITE_TITLE, message: `${INVITE_MESSAGE}\nhttps://entre-deux.test/` })
  })
})

describe('inviteFriends', () => {
  it('ouvre la feuille de partage avec l’adresse du site', async () => {
    await expect(inviteFriends()).resolves.toBe(true)
    expect(shareSpy).toHaveBeenCalledTimes(1)
    const [content, options] = shareSpy.mock.calls[0]
    expect(JSON.stringify(content)).toContain('https://entre-deux.test/')
    expect(JSON.stringify(content)).not.toMatch(/utm_|ref=|\?/)
    expect(options).toEqual({ subject: INVITE_TITLE })
  })

  it('ne lève jamais : un échec du partage renvoie false', async () => {
    shareSpy.mockRejectedValueOnce(new Error('feuille indisponible'))
    await expect(inviteFriends()).resolves.toBe(false)
  })
})

describe('InviteFriendsButton', () => {
  it('bouton accessible qui ouvre le partage', async () => {
    await render(
      <ThemeProvider>
        <ToastProvider>
          <InviteFriendsButton />
        </ToastProvider>
      </ThemeProvider>,
    )
    await act(async () => {})
    const button = screen.getByRole('button', { name: 'Inviter des potes' })
    await fireEvent.press(button)
    await act(async () => {})
    expect(shareSpy).toHaveBeenCalledTimes(1)
  })
})
