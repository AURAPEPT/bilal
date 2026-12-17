/// <reference types="node" />
import { describe, expect, it, jest } from '@jest/globals'
import { createHash } from 'node:crypto'
import { createAppleNonce, sha256Hex } from '../nonce'

// expo-crypto est natif : on le remplace par l'implémentation de Node pour vérifier le calcul.
jest.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  CryptoEncoding: { HEX: 'hex' },
  digestStringAsync: async (_algorithm: string, value: string) => require('node:crypto').createHash('sha256').update(value).digest('hex'),
  getRandomBytes: (size: number) => new Uint8Array(require('node:crypto').randomBytes(size)),
}))

describe('nonce Apple', () => {
  it('SHA-256 hexadécimal (vecteur connu)', async () => {
    await expect(sha256Hex('abc')).resolves.toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  })

  it('nonce brut de 64 caractères hexadécimaux, haché pour Apple', async () => {
    const nonce = await createAppleNonce()
    expect(nonce.raw).toMatch(/^[0-9a-f]{64}$/)
    expect(nonce.hashed).toBe(createHash('sha256').update(nonce.raw).digest('hex'))
    expect(nonce.hashed).not.toBe(nonce.raw)
  })

  it('change à chaque connexion', async () => {
    const [a, b] = await Promise.all([createAppleNonce(), createAppleNonce()])
    expect(a.raw).not.toBe(b.raw)
  })
})
