import { describe, expect, it } from '@jest/globals'
import { redirectSystemPath } from '../../../../app/+native-intent'
import { isForeignSchemeLink, resolveIncomingLink, siteAuthority } from '../links'

const SITE = 'https://entre-deux.test' // EXPO_PUBLIC_SITE_URL de jest.setup.ts
const POST = '0b6f5d1e-6c4f-4a57-9d7e-1f2a3b4c5d6e'
const OFFER = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d'

describe('siteAuthority', () => {
  it('hôte (et port) d’une adresse https seulement', () => {
    expect(siteAuthority('https://entre-deux.test')).toBe('entre-deux.test')
    expect(siteAuthority('https://Entre-Deux.TEST/')).toBe('entre-deux.test')
    expect(siteAuthority('https://entre-deux.test:8443')).toBe('entre-deux.test:8443')
    expect(siteAuthority('http://entre-deux.test')).toBeNull()
    expect(siteAuthority('https://entre-deux.test/sous-dossier')).toBeNull()
    expect(siteAuthority('')).toBeNull()
    expect(siteAuthority(null)).toBeNull()
  })
})

describe('resolveIncomingLink : liste blanche', () => {
  it.each([
    [`https://entre-deux.test/post/${POST}`, `/post/${POST}`],
    [`https://entre-deux.test/taff/${OFFER}`, `/taff/${OFFER}`],
    ['https://entre-deux.test/u/bilal_93', '/u/bilal_93'],
    ['https://entre-deux.test/groupes/prepa-entretiens-lyon', '/groupes/prepa-entretiens-lyon'],
    [`entredeux://post/${POST}`, `/post/${POST}`],
    [`entredeux:///taff/${OFFER}`, `/taff/${OFFER}`],
    ['entredeux://u/bilal_93', '/u/bilal_93'],
    ['entredeux://groupes/cuisine-paris', '/groupes/cuisine-paris'],
    [`/post/${POST}`, `/post/${POST}`],
  ])('%s → %s', (input, expected) => {
    expect(resolveIncomingLink(input, SITE)).toBe(expected)
  })

  it('paramètres et ancre ignorés, une barre finale tolérée', () => {
    expect(resolveIncomingLink(`https://entre-deux.test/post/${POST}?utm_source=x&next=/admin#top`, SITE)).toBe(`/post/${POST}`)
    expect(resolveIncomingLink('https://entre-deux.test/u/bilal_93/', SITE)).toBe('/u/bilal_93')
    expect(resolveIncomingLink('entredeux://u/bilal_93?redirect=https://evil.example', SITE)).toBe('/u/bilal_93')
  })

  it('majuscules ramenées en minuscules (comme le site), schéma et hôte insensibles à la casse', () => {
    expect(resolveIncomingLink(`HTTPS://ENTRE-DEUX.TEST/post/${POST.toUpperCase()}`, SITE)).toBe(`/post/${POST}`)
    expect(resolveIncomingLink('EntreDeux://u/Bilal_93', SITE)).toBe('/u/bilal_93')
  })
})

describe('resolveIncomingLink : tout le reste → /', () => {
  it.each([
    // autre domaine, hôte qui ressemble
    [`https://evil.example/post/${POST}`],
    [`https://entre-deux.test.evil.example/post/${POST}`],
    [`https://evil-entre-deux.test/post/${POST}`],
    [`https://entre-deux.test@evil.example/post/${POST}`],
    [`https://evil.example@entre-deux.test/post/${POST}`],
    [`https://entre-deux.test./post/${POST}`],
    [`https://entre-deux.test:443/post/${POST}`],
    [`https://evil.example/entre-deux.test/post/${POST}`],
    [`//entre-deux.test/post/${POST}`],
    // http, autres schémas
    [`http://entre-deux.test/post/${POST}`],
    [`javascript://entre-deux.test/post/${POST}`],
    [`ftp://entre-deux.test/post/${POST}`],
    // chemins hors liste blanche
    ['https://entre-deux.test/'],
    ['https://entre-deux.test'],
    ['https://entre-deux.test/auth/callback?code=abc'],
    ['https://entre-deux.test/api/v1/account/delete'],
    ['https://entre-deux.test/confidentialite'],
    ['https://entre-deux.test/admin'],
    ['entredeux://parametres/compte'],
    ['entredeux://messages/0b6f5d1e-6c4f-4a57-9d7e-1f2a3b4c5d6e'],
    ['entredeux:///'],
    // sous-pages et pages réservées
    ['https://entre-deux.test/groupes/cuisine-paris/membres'],
    ['https://entre-deux.test/groupes/nouveau'],
    ['https://entre-deux.test/groupes/membres'],
    ['https://entre-deux.test/taff/nouveau'],
    [`https://entre-deux.test/post/${POST}/edit`],
    // identifiants invalides
    ['https://entre-deux.test/post/123'],
    ['https://entre-deux.test/u/ab'],
    ['https://entre-deux.test/u/un-tiret'],
    ['https://entre-deux.test/u/pseudo_beaucoup_trop_long_123'],
    ['https://entre-deux.test/groupes/a_b'],
    // traversée, encodage
    ['https://entre-deux.test/post/../parametres'],
    ['https://entre-deux.test/u/../../admin'],
    ['https://entre-deux.test/u/./bilal_93'],
    ['https://entre-deux.test/u/%2e%2e'],
    ['https://entre-deux.test/u/bilal%5F93'],
    ['https://entre-deux.test/u%2Fbilal_93'],
    ['entredeux://u/..%2Fadmin'],
    // caractères interdits
    ['https://entre-deux.test/u/bilal 93'],
    ['https://entre-deux.test/u/bilal\\93'],
    ['https://entre-deux.test/u/bilal\n93'],
    ['https://entre-deux.test/u/bilal​93'],
    // vide, trop long, pas une chaîne
    [''],
    ['   '],
    [`https://entre-deux.test/u/${'a'.repeat(3000)}`],
    ['n’importe quoi'],
  ])('%s → /', (input) => {
    expect(resolveIncomingLink(input, SITE)).toBe('/')
  })

  it('valeurs qui ne sont pas des chaînes', () => {
    expect(resolveIncomingLink(undefined, SITE)).toBe('/')
    expect(resolveIncomingLink(null, SITE)).toBe('/')
    expect(resolveIncomingLink(42, SITE)).toBe('/')
  })

  it('sans adresse https du site : aucun lien https accepté, le schéma de l’appli reste valable', () => {
    expect(resolveIncomingLink(`https://entre-deux.test/post/${POST}`, null)).toBe('/')
    expect(resolveIncomingLink('http://localhost:3000/u/bilal_93', 'http://localhost:3000')).toBe('/')
    expect(resolveIncomingLink('entredeux://u/bilal_93', null)).toBe('/u/bilal_93')
  })
})

describe('isForeignSchemeLink', () => {
  it('vrai pour les autres schémas (Google, client de développement), faux sinon', () => {
    expect(isForeignSchemeLink('com.googleusercontent.apps.123-abc:/oauth2redirect')).toBe(true)
    expect(isForeignSchemeLink('exp+entre-deux://expo-development-client/?url=x')).toBe(true)
    expect(isForeignSchemeLink('entredeux://u/bilal_93')).toBe(false)
    expect(isForeignSchemeLink('https://entre-deux.test/u/bilal_93')).toBe(false)
    expect(isForeignSchemeLink('http://entre-deux.test/u/bilal_93')).toBe(false)
    expect(isForeignSchemeLink('/u/bilal_93')).toBe(false)
    expect(isForeignSchemeLink(null)).toBe(false)
  })
})

describe('app/+native-intent : redirectSystemPath', () => {
  it('lien du site ou de l’appli → route ; démarrage normal → /', () => {
    expect(redirectSystemPath({ path: `https://entre-deux.test/post/${POST}`, initial: true })).toBe(`/post/${POST}`)
    expect(redirectSystemPath({ path: 'entredeux://groupes/cuisine-paris', initial: false })).toBe('/groupes/cuisine-paris')
    expect(redirectSystemPath({ path: 'entredeux:///', initial: true })).toBe('/')
    expect(redirectSystemPath({ path: 'https://evil.example/u/bilal_93', initial: false })).toBe('/')
  })

  it('autre schéma : / au démarrage, aucune navigation quand l’appli est ouverte', () => {
    expect(redirectSystemPath({ path: 'com.googleusercontent.apps.123-abc:/oauth2redirect', initial: true })).toBe('/')
    expect(redirectSystemPath({ path: 'com.googleusercontent.apps.123-abc:/oauth2redirect', initial: false })).toBeNull()
  })

  it('ne lève jamais, même avec une valeur inattendue', () => {
    expect(() => redirectSystemPath({ path: undefined as unknown as string, initial: true })).not.toThrow()
    expect(redirectSystemPath({ path: undefined as unknown as string, initial: true })).toBe('/')
  })
})
