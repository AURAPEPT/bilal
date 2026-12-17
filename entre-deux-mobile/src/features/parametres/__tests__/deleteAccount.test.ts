// Propriétaire : MOBILE-SOCIAL
import { describe, expect, it, jest } from '@jest/globals'
import type { DeleteAccountInput } from '@/lib/api'
import { DELETE_MESSAGES, confirmationMatches, hasAppleIdentity, normalizeConfirmation, runAccountDeletion, type DeleteAccountDeps } from '../deleteAccount'

function deps(overrides: Partial<DeleteAccountDeps> = {}) {
  const calls: string[] = []
  const deleteAccount = jest.fn(async (input: DeleteAccountInput) => {
    calls.push(`delete:${input.confirmation}:${input.appleAuthorizationCode ?? '-'}`)
    return { deleted: true as const }
  })
  const value: DeleteAccountDeps = {
    platform: 'ios',
    requestAppleCode: jest.fn(async () => {
      calls.push('apple')
      return 'code-apple'
    }),
    deleteAccount,
    clearDeviceData: jest.fn(async () => {
      calls.push('clear')
    }),
    signOut: jest.fn(async () => {
      calls.push('signout')
    }),
    ...overrides,
  }
  return { deps: value, calls, deleteAccount }
}

const emailUser = { identities: [{ provider: 'email' }] }
const appleUser = { identities: [{ provider: 'email' }, { provider: 'apple' }] }

describe('confirmation par le pseudo', () => {
  it('ignore espaces, majuscules et « @ » initial (comme le serveur)', () => {
    expect(normalizeConfirmation('  @Lina_B ')).toBe('lina_b')
    expect(confirmationMatches('@LINA_B', 'lina_b')).toBe(true)
    expect(confirmationMatches('lina', 'lina_b')).toBe(false)
    expect(confirmationMatches('', '')).toBe(false)
  })

  it('pseudo faux : rien n’est envoyé', async () => {
    const { deps: d, calls } = deps()
    const result = await runAccountDeletion({ confirmation: 'autre', username: 'lina_b', user: emailUser }, d)
    expect(result).toEqual({ ok: false, error: DELETE_MESSAGES.wrongConfirmation })
    expect(calls).toEqual([])
  })
})

describe('compte Apple', () => {
  it('détecte le fournisseur apple (identities ou app_metadata.providers)', () => {
    expect(hasAppleIdentity(appleUser)).toBe(true)
    expect(hasAppleIdentity(emailUser)).toBe(false)
    expect(hasAppleIdentity({ identities: [], app_metadata: { providers: ['google', 'apple'] } })).toBe(true)
    expect(hasAppleIdentity(null)).toBe(false)
  })

  it('iOS : redemande une connexion Apple et envoie authorizationCode, puis nettoie et déconnecte', async () => {
    const { deps: d, calls } = deps()
    const result = await runAccountDeletion({ confirmation: ' Lina_B', username: 'lina_b', user: appleUser }, d)
    expect(result).toEqual({ ok: true })
    expect(calls).toEqual(['apple', 'delete:lina_b:code-apple', 'clear', 'signout'])
  })

  it('autorisation Apple annulée : rien n’est supprimé', async () => {
    const { deps: d, calls } = deps({ requestAppleCode: async () => null })
    const result = await runAccountDeletion({ confirmation: 'lina_b', username: 'lina_b', user: appleUser }, d)
    expect(result).toEqual({ ok: false, error: DELETE_MESSAGES.appleCancelled, cancelled: true })
    expect(calls).toEqual([])
  })

  it('compte e-mail, ou hors iOS : pas de demande Apple', async () => {
    const ios = deps()
    await runAccountDeletion({ confirmation: 'lina_b', username: 'lina_b', user: emailUser }, ios.deps)
    expect(ios.calls).toEqual(['delete:lina_b:-', 'clear', 'signout'])

    const web = deps({ platform: 'web' })
    await runAccountDeletion({ confirmation: 'lina_b', username: 'lina_b', user: appleUser }, web.deps)
    expect(web.calls[0]).toBe('delete:lina_b:-')
  })
})

describe('erreurs du serveur', () => {
  it('message de l’ApiError affiché tel quel ; session gardée', async () => {
    const apiError = Object.assign(new Error('Le pseudo ne correspond pas à ton compte.'), { name: 'ApiError' })
    const { deps: d, calls } = deps({
      deleteAccount: async () => {
        throw apiError
      },
    })
    const result = await runAccountDeletion({ confirmation: 'lina_b', username: 'lina_b', user: emailUser }, d)
    expect(result).toEqual({ ok: false, error: 'Le pseudo ne correspond pas à ton compte.' })
    expect(calls).not.toContain('signout')
  })

  it('autre erreur : message humanisé (jamais le texte technique)', async () => {
    const { deps: d } = deps({
      deleteAccount: async () => {
        throw new TypeError('Network request failed')
      },
    })
    const result = await runAccountDeletion({ confirmation: 'lina_b', username: 'lina_b', user: emailUser }, d)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).not.toContain('Network request failed')
  })

  it('un échec du nettoyage local n’empêche pas la déconnexion', async () => {
    const { deps: d, calls } = deps({
      clearDeviceData: async () => {
        throw new Error('stockage')
      },
    })
    const result = await runAccountDeletion({ confirmation: 'lina_b', username: 'lina_b', user: emailUser }, d)
    expect(result).toEqual({ ok: true })
    expect(calls).toContain('signout')
  })
})
