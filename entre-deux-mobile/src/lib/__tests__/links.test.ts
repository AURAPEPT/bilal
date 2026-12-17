import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import * as WebBrowser from 'expo-web-browser'
import { Linking } from 'react-native'
import { allowedExternalUrl, openExternal, openInSafari } from '../links'

jest.mock('expo-web-browser', () => ({
  openBrowserAsync: jest.fn(async () => ({ type: 'opened' })),
  WebBrowserPresentationStyle: { PAGE_SHEET: 'pageSheet' },
}))

describe('liens externes', () => {
  let openURL: jest.SpiedFunction<typeof Linking.openURL>

  beforeEach(() => {
    jest.clearAllMocks()
    openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined)
  })

  it('n’accepte que https (et localhost en http)', () => {
    expect(allowedExternalUrl('https://www.francetravail.fr/')).toBe('https://www.francetravail.fr/')
    expect(allowedExternalUrl('http://localhost:3000/cgu')).toBe('http://localhost:3000/cgu')
    expect(allowedExternalUrl('http://exemple.fr')).toBeNull()
    expect(allowedExternalUrl('javascript:alert(1)')).toBeNull()
    expect(allowedExternalUrl('entredeux://post/1')).toBeNull()
    expect(allowedExternalUrl('pas une adresse')).toBeNull()
  })

  it('ouvre un lien de membre dans Safari, jamais dans le navigateur intégré', async () => {
    await openInSafari('https://exemple.fr/offre')
    expect(openURL).toHaveBeenCalledWith('https://exemple.fr/offre')
    expect(WebBrowser.openBrowserAsync).not.toHaveBeenCalled()
  })

  it('refuse les adresses interdites sans rien ouvrir', async () => {
    await openInSafari('javascript:alert(1)')
    await openInSafari('http://exemple.fr')
    await openExternal('tel:0600000000')
    expect(openURL).not.toHaveBeenCalled()
    expect(WebBrowser.openBrowserAsync).not.toHaveBeenCalled()
  })

  it('ne lève pas d’erreur si iOS refuse d’ouvrir le lien', async () => {
    openURL.mockRejectedValueOnce(new Error('refusé'))
    await expect(openInSafari('https://exemple.fr')).resolves.toBeUndefined()
  })
})
