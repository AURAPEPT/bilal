import { describe, expect, it } from '@jest/globals'
import { gateHref, resolveGate, type ProfileState } from '../gate'
import type { MyProfile } from '../profile'

const profile = (onboarded_at: string | null) => ({ onboarded_at }) as MyProfile
const ready = (p: MyProfile | null): ProfileState => ({ status: 'ready', profile: p })

describe('garde de session', () => {
  it.each([
    ['loading', { status: 'loading' }, 'loading'],
    ['signed-out', { status: 'loading' }, 'auth'],
    ['signed-out', ready(profile('2026-01-01')), 'auth'],
    ['signed-in', { status: 'loading' }, 'loading'],
    ['signed-in', { status: 'error' }, 'error'],
    ['signed-in', ready(null), 'error'],
    ['signed-in', ready(profile(null)), 'onboarding'],
    ['signed-in', ready(profile('2026-01-01T10:00:00Z')), 'app'],
  ] as const)('session %s + profil %j → %s', (auth, state, expected) => {
    expect(resolveGate(auth, state as ProfileState)).toBe(expected)
  })

  it('envoie chaque espace vers son premier écran', () => {
    expect(gateHref('auth')).toBe('/connexion')
    expect(gateHref('onboarding')).toBe('/bienvenue')
    expect(gateHref('app')).toBe('/fil')
    expect(gateHref('loading')).toBe('/')
    expect(gateHref('error')).toBe('/')
  })
})
