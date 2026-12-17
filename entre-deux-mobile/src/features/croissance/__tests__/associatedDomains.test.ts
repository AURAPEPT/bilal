/// <reference types="node" />
import { describe, expect, it, jest } from '@jest/globals'
import type { ConfigContext, ExpoConfig } from 'expo/config'
import { associatedDomainsFor } from '../../../../app.config'

function load(siteUrl: string): ExpoConfig {
  const saved = { ...process.env }
  process.env.EXPO_PUBLIC_SITE_URL = siteUrl
  try {
    let config: ExpoConfig | undefined
    jest.isolateModules(() => {
      const mod = require('../../../../app.config') as { default: (ctx: ConfigContext) => ExpoConfig }
      config = mod.default({ config: {} } as ConfigContext)
    })
    return config!
  } finally {
    process.env = saved
  }
}

describe('associatedDomainsFor (liens universels)', () => {
  it('https sur un vrai domaine → applinks:<hôte>', () => {
    expect(associatedDomainsFor('https://entre-deux.fr')).toEqual(['applinks:entre-deux.fr'])
    expect(associatedDomainsFor('https://www.Entre-Deux.fr/')).toEqual(['applinks:www.entre-deux.fr'])
    expect(associatedDomainsFor('https://entre-deux.fr:8443')).toEqual(['applinks:entre-deux.fr:8443'])
  })

  it('http, localhost, adresse IP, nom local ou valeur absente → aucun droit', () => {
    for (const value of [
      'http://entre-deux.fr',
      'https://localhost:3000',
      'http://localhost:3000',
      'https://127.0.0.1',
      'https://192.168.1.20:3000',
      'https://[::1]',
      'https://mon-mac.local',
      'https://app.localhost',
      'https://intranet',
      '',
      'pas une adresse',
      undefined,
    ]) {
      expect(associatedDomainsFor(value)).toBeUndefined()
    }
  })

  it('app.config.ts : droit présent seulement avec une adresse https publique', () => {
    expect(load('https://entre-deux.fr').ios?.associatedDomains).toEqual(['applinks:entre-deux.fr'])
    expect(load('http://localhost:3000').ios).not.toHaveProperty('associatedDomains')
    // Variable vide (= absente pour associatedDomainsFor, testé avec undefined plus haut).
    expect(load('').ios).not.toHaveProperty('associatedDomains')
  })
})
