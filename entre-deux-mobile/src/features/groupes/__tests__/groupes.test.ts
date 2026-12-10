// Propriétaire : MOBILE-SOCIAL
import { describe, expect, it, jest } from '@jest/globals'
import { leaveDescription, memberPermissions, multiLine, singleLine, validateCommunityInput, withMembership } from '../api'

jest.mock('@/lib/supabase', () => ({ supabase: {} }))

const ME = '11111111-1111-4111-8111-111111111111'
const OTHER = '22222222-2222-4222-8222-222222222222'

describe('droits sur un membre (comme member-list du site)', () => {
  it('propriétaire : nommer / retirer admin, exclure tout le monde sauf soi', () => {
    expect(memberPermissions({ role: 'owner', userId: ME }, { user_id: OTHER, role: 'member' })).toEqual({ promote: true, demote: false, exclude: true })
    expect(memberPermissions({ role: 'owner', userId: ME }, { user_id: OTHER, role: 'admin' })).toEqual({ promote: false, demote: true, exclude: true })
    expect(memberPermissions({ role: 'owner', userId: ME }, { user_id: ME, role: 'owner' })).toEqual({ promote: false, demote: false, exclude: false })
  })

  it('admin : exclure seulement les membres simples ; membre : rien', () => {
    expect(memberPermissions({ role: 'admin', userId: ME }, { user_id: OTHER, role: 'member' }).exclude).toBe(true)
    expect(memberPermissions({ role: 'admin', userId: ME }, { user_id: OTHER, role: 'admin' }).exclude).toBe(false)
    expect(memberPermissions({ role: 'admin', userId: ME }, { user_id: OTHER, role: 'owner' }).exclude).toBe(false)
    expect(memberPermissions({ role: 'member', userId: ME }, { user_id: OTHER, role: 'member' })).toEqual({ promote: false, demote: false, exclude: false })
  })
})

describe('création d’un groupe', () => {
  it('nom, adresse (format et adresses réservées) et description', () => {
    expect(validateCommunityInput({ name: ' ', slug: 'ok-slug', description: '', visibility: 'public' })).toEqual({ name: 'Donne un nom à ton groupe.' })
    expect(validateCommunityInput({ name: 'Groupe', slug: 'Pas Bon', description: '', visibility: 'public' }).slug).toMatch(/3 à 40 caractères/)
    expect(validateCommunityInput({ name: 'Groupe', slug: 'nouveau', description: '', visibility: 'public' }).slug).toMatch(/réservée/)
    expect(validateCommunityInput({ name: 'Groupe', slug: 'membres', description: '', visibility: 'private' }).slug).toMatch(/réservée/)
    expect(validateCommunityInput({ name: 'Groupe', slug: 'prepa-lyon', description: 'x'.repeat(301), visibility: 'public' }).description).toMatch(/300/)
    expect(validateCommunityInput({ name: 'Prépa Lyon', slug: 'prepa-lyon', description: 'Pour réviser', visibility: 'public' })).toEqual({})
  })

  it('textes nettoyés : caractères de contrôle retirés, retours à la ligne gardés', () => {
    expect(singleLine('  Prépa\u0000  Lyon\n ')).toBe('Prépa Lyon')
    expect(multiLine('a\r\nb\n\n\n\nc\u0007')).toBe('a\nb\n\nc')
  })
})

describe('situation et départ', () => {
  const row = { id: 'c', slug: 'prepa-lyon', name: 'Prépa', description: '', visibility: 'public' as const, member_count: 3, created_at: '', avatar_path: null }

  it('withMembership : rôle seulement pour une adhésion active', () => {
    expect(withMembership(row, { community_id: 'c', status: 'active', role: 'admin' })).toMatchObject({ my_status: 'active', my_role: 'admin' })
    expect(withMembership(row, { community_id: 'c', status: 'pending', role: 'member' })).toMatchObject({ my_status: 'pending', my_role: null })
    expect(withMembership(row, undefined)).toMatchObject({ my_status: null, my_role: null })
  })

  it('leaveDescription comme le site', () => {
    expect(leaveDescription({ my_role: 'member', visibility: 'public', member_count: 1 })).toMatch(/dernière personne/)
    expect(leaveDescription({ my_role: 'owner', visibility: 'public', member_count: 4 })).toMatch(/propriété passera/)
    expect(leaveDescription({ my_role: 'member', visibility: 'private', member_count: 4 })).toMatch(/refaire une demande/)
    expect(leaveDescription({ my_role: 'member', visibility: 'public', member_count: 4 })).toMatch(/rejoindre à nouveau/)
  })
})
