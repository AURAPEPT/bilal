import { describe, expect, it, jest } from '@jest/globals'
import { ApiError } from '../api'
import { queryKeys, shouldRetry } from '../query'

jest.mock('../supabase', () => ({ supabase: {} }))

describe('shouldRetry', () => {
  it('réessaie au plus deux fois les erreurs passagères', () => {
    const network = new ApiError('network_error', 'Réseau')
    expect(shouldRetry(0, network)).toBe(true)
    expect(shouldRetry(1, network)).toBe(true)
    expect(shouldRetry(2, network)).toBe(false)
  })

  it('ne réessaie pas une erreur définitive', () => {
    expect(shouldRetry(0, new ApiError('forbidden', 'Non', 403))).toBe(false)
    expect(shouldRetry(0, { code: '42501', message: 'permission denied' })).toBe(false)
    expect(shouldRetry(0, { status: 404 })).toBe(false)
  })
})

describe('queryKeys', () => {
  it('produit des clés hiérarchiques (invalidation par préfixe)', () => {
    expect(queryKeys.me.profile('u1').slice(0, queryKeys.me.all.length)).toEqual([...queryKeys.me.all])
    expect(queryKeys.posts.detail('p1')).not.toEqual(queryKeys.posts.detail('p2'))
  })
})
