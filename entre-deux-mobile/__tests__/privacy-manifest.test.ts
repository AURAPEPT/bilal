/// <reference types="node" />
/*
 * Le manifeste de confidentialité de l'appli (app.config.ts, ios.privacyManifests) doit couvrir
 * chaque « API à raison déclarée » que les dépendances natives déclarent dans leur propre
 * PrivacyInfo.xcprivacy. Ce test relit ces fichiers dans node_modules (paquets qui ont du code iOS,
 * dépendances transitives comprises) : si une dépendance ajoutée avec `npx expo install` en apporte
 * une nouvelle, il échoue et dit laquelle ajouter.
 */
import { describe, expect, it } from '@jest/globals'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { ConfigContext, ExpoConfig } from 'expo/config'

const root = join(__dirname, '..')

type Declared = { file: string; type: string; reasons: string[] }

function findManifests(dir: string, depth = 0): string[] {
  if (depth > 6 || !existsSync(dir)) return []
  const found: string[] = []
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'android' || name.startsWith('.')) continue
    const path = join(dir, name)
    if (name === 'PrivacyInfo.xcprivacy') found.push(path)
    else if (statSync(path).isDirectory()) found.push(...findManifests(path, depth + 1))
  }
  return found
}

function parse(file: string): Declared[] {
  const xml = readFileSync(file, 'utf8')
  return xml
    .split('<key>NSPrivacyAccessedAPIType</key>')
    .slice(1)
    .map((chunk) => {
      const type = /<string>([^<]+)<\/string>/.exec(chunk)?.[1] ?? ''
      const reasonsBlock = /<key>NSPrivacyAccessedAPITypeReasons<\/key>\s*<array>([\s\S]*?)<\/array>/.exec(chunk)?.[1] ?? ''
      const reasons = [...reasonsBlock.matchAll(/<string>([^<]+)<\/string>/g)].map((m) => m[1])
      return { file: file.slice(root.length + 1), type, reasons }
    })
}

/** Paquets de node_modules qui ont du code iOS (dépendances transitives comprises, comme l'autolinking). */
function nativePackages(): string[] {
  const modules = join(root, 'node_modules')
  const packages = readdirSync(modules).flatMap((name) =>
    name.startsWith('@') ? readdirSync(join(modules, name)).map((sub) => join(modules, name, sub)) : [join(modules, name)],
  )
  return packages.filter(
    (dir) => existsSync(join(dir, 'ios')) || (existsSync(dir) && statSync(dir).isDirectory() && readdirSync(dir).some((f) => f.endsWith('.podspec'))),
  )
}

describe('manifeste de confidentialité', () => {
  const declared = nativePackages().flatMap((dir) => findManifests(dir)).flatMap(parse)

  const config = (require('../app.config') as { default: (ctx: ConfigContext) => ExpoConfig }).default({
    config: {},
  } as ConfigContext)
  const covered = new Map<string, Set<string>>()
  for (const entry of config.ios?.privacyManifests?.NSPrivacyAccessedAPITypes ?? []) {
    covered.set(entry.NSPrivacyAccessedAPIType, new Set(entry.NSPrivacyAccessedAPITypeReasons))
  }

  it('trouve les manifestes des dépendances natives', () => {
    expect(declared.length).toBeGreaterThan(0)
  })

  it('couvre chaque API et chaque raison déclarées par les dépendances', () => {
    const missing = declared.flatMap(({ file, type, reasons }) =>
      reasons.filter((reason) => !covered.get(type)?.has(reason)).map((reason) => `${type} ${reason} (${file})`),
    )
    expect(missing).toEqual([])
  })
})
