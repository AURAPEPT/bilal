/// <reference types="node" />
import { describe, expect, it } from '@jest/globals'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { MEMBER_ROUTES, TAB_NAMES } from '../routes'

const APP_DIR = join(__dirname, '../../../../app')

function routeFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) return routeFiles(full)
    return /\.tsx?$/.test(name) ? [relative(APP_DIR, full).split(sep).join('/').replace(/\.tsx?$/, '')] : []
  })
}

const files = routeFiles(APP_DIR)

/** Écrans hors espace membre, ou protégés par leur groupe. `+native-intent` : pas un écran (liens entrants, CROISSANCE). */
const OUTSIDE = new Set(['_layout', 'index', '+not-found', 'bienvenue', '+native-intent'])

describe('routes de l’espace membre', () => {
  it('chaque écran de la pile racine est déclaré dans MEMBER_ROUTES (donc protégé)', () => {
    const rootScreens = files.filter((f) => !f.startsWith('(auth)/') && !f.startsWith('(tabs)/') && !OUTSIDE.has(f))
    const declared = MEMBER_ROUTES.map((r) => r.name).filter((name) => name !== '(tabs)')
    expect([...rootScreens].sort()).toEqual([...declared].sort())
  })

  it('chaque onglet a sa pile et son écran racine, dans l’ordre de la barre', () => {
    for (const tab of TAB_NAMES) {
      expect(files).toContain(`(tabs)/${tab}/_layout`)
      expect(files).toContain(`(tabs)/${tab}/index`)
    }
    const layout = readFileSync(join(APP_DIR, '(tabs)/_layout.tsx'), 'utf8')
    const order = [...layout.matchAll(/<NativeTabs\.Trigger\s+name="(\w+)"/g)].map((m) => m[1])
    expect(order).toEqual([...TAB_NAMES])
    // Un seul onglet mis en avant (iOS 27) : Poster.
    expect(layout.match(/name="\w+" prominent/g)).toEqual(['name="poster" prominent'])
  })

  it('chaque écran provisoire nomme son agent propriétaire', () => {
    for (const route of MEMBER_ROUTES.filter((r) => r.owner !== 'MOBILE-SOCLE')) {
      const source = readFileSync(join(APP_DIR, `${route.name}.tsx`), 'utf8')
      expect(source.startsWith(`// Propriétaire : ${route.owner}`)).toBe(true)
    }
  })
})
