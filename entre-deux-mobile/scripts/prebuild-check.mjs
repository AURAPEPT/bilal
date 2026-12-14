#!/usr/bin/env node
/*
 * Vérifie que le projet iOS natif se génère, puis supprime ios/ (jamais commité :
 * EAS Build le régénère à chaque build).
 *
 *   npm run prebuild:check
 *
 * Contrôles sur le projet généré :
 *   - cycle de vie par scènes (UIApplicationSceneManifest + SceneDelegate) : requis pour
 *     qu'une appli compilée avec Xcode 27 se lance sur iOS 27 (voir docs/SETUP.md) ;
 *   - cible de déploiement iOS ;
 *   - droit « Se connecter avec Apple » ;
 *   - notifications locales seulement (expo-notifications sans push : pas d'aps-environment) ;
 *   - schémas d'URL (entredeux, et Google si l'identifiant iOS est fourni) ;
 *   - liens universels : droit `com.apple.developer.associated-domains` avec `applinks:<hôte>`
 *     seulement si EXPO_PUBLIC_SITE_URL est en https sur un vrai domaine, absent sinon
 *     (même règle que `associatedDomainsFor` dans app.config.ts) ;
 *   - textes de permission en français, manifeste de confidentialité, icônes clair/sombre/teinté ;
 *   - absence de ITSAppUsesNonExemptEncryption et de UIDesignRequiresCompatibility.
 *
 * `expo prebuild` réécrit le script npm « ios » de package.json : le fichier est restauré.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const iosDir = join(root, 'ios')
const packageJsonPath = join(root, 'package.json')

const failures = []
const notes = []

/**
 * EXPO_PUBLIC_SITE_URL telle que `expo prebuild` la voit : environnement du système, sinon
 * fichiers .env du projet (chargés par Expo CLI, sans écraser le système). @expo/env est la
 * bibliothèque qu'Expo CLI utilise pour cela ; à défaut, on garde l'environnement du système.
 */
async function projectSiteUrl() {
  if (process.env.EXPO_PUBLIC_SITE_URL !== undefined) return process.env.EXPO_PUBLIC_SITE_URL
  try {
    const { parseProjectEnv } = await import('@expo/env')
    return parseProjectEnv(root, { silent: true }).env.EXPO_PUBLIC_SITE_URL
  } catch {
    return undefined
  }
}

/** Copie de `associatedDomainsFor` (app.config.ts) : l'hôte attendu, ou null (aucun droit). */
function expectedAppLinksHost(siteUrl) {
  let url
  try {
    url = new URL(siteUrl?.trim() ?? '')
  } catch {
    return null
  }
  const host = url.hostname.toLowerCase()
  const local =
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    /^\d{1,3}(\.\d{1,3}){3}$/.test(host) ||
    host.includes(':') ||
    host.startsWith('[') ||
    !host.includes('.')
  return url.protocol === 'https:' && !local ? url.host.toLowerCase() : null
}

const appLinksHost = expectedAppLinksHost(await projectSiteUrl())

function check(condition, ok, ko) {
  if (condition) notes.push(`OK  ${ok}`)
  else failures.push(`KO  ${ko}`)
}

const packageJson = readFileSync(packageJsonPath, 'utf8')
if (existsSync(iosDir)) rmSync(iosDir, { recursive: true, force: true })

try {
  const result = spawnSync('npx', ['expo', 'prebuild', '-p', 'ios', '--no-install'], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, CI: '1' },
  })
  if (result.status !== 0) {
    console.error(`\nexpo prebuild a échoué (code ${result.status}).`)
    process.exitCode = 1
  } else {
    const appDirName = readdirSync(iosDir).find((name) => existsSync(join(iosDir, name, 'Info.plist')))
    if (!appDirName) throw new Error('Info.plist introuvable dans ios/')
    const appDir = join(iosDir, appDirName)
    const plist = readFileSync(join(appDir, 'Info.plist'), 'utf8')
    const pbxproj = readFileSync(join(iosDir, `${appDirName}.xcodeproj`, 'project.pbxproj'), 'utf8')
    const entitlementsFile = readdirSync(appDir).find((name) => name.endsWith('.entitlements'))
    const entitlements = entitlementsFile ? readFileSync(join(appDir, entitlementsFile), 'utf8') : ''
    const iconContents = readFileSync(
      join(appDir, 'Images.xcassets', 'AppIcon.appiconset', 'Contents.json'),
      'utf8',
    )

    check(
      plist.includes('<key>UIApplicationSceneManifest</key>') &&
        plist.includes('.SceneDelegate</string>') &&
        existsSync(join(appDir, 'SceneDelegate.swift')),
      'cycle de vie par scènes (UIApplicationSceneManifest + SceneDelegate.swift)',
      'cycle de vie par scènes absent : une appli compilée avec Xcode 27 ne se lancera pas sur iOS 27',
    )
    const targets = [...new Set([...pbxproj.matchAll(/IPHONEOS_DEPLOYMENT_TARGET = ([\d.]+);/g)].map((m) => m[1]))]
    check(targets.length === 1, `cible de déploiement iOS ${targets.join(', ')}`, `cibles de déploiement multiples : ${targets.join(', ')}`)
    check(
      entitlements.includes('com.apple.developer.applesignin'),
      'droit « Se connecter avec Apple »',
      'droit com.apple.developer.applesignin absent',
    )
    check(
      !entitlements.includes('aps-environment') && !plist.includes('<string>remote-notification</string>'),
      'notifications locales seulement (pas de droit aps-environment ni de mode remote-notification)',
      'droit aps-environment ou mode remote-notification présent : la v1 n’envoie pas de push',
    )
    check(plist.includes('<string>entredeux</string>'), 'schéma d’URL entredeux', 'schéma d’URL entredeux absent')
    if (appLinksHost) {
      const domains = /<key>com\.apple\.developer\.associated-domains<\/key>\s*<array>([\s\S]*?)<\/array>/.exec(entitlements)?.[1] ?? ''
      const values = [...domains.matchAll(/<string>([^<]*)<\/string>/g)].map((m) => m[1])
      check(
        values.length === 1 && values[0] === `applinks:${appLinksHost}`,
        `liens universels : droit associated-domains = applinks:${appLinksHost}`,
        `droit associated-domains attendu « applinks:${appLinksHost} », trouvé : ${JSON.stringify(values)}`,
      )
    } else {
      check(
        !entitlements.includes('com.apple.developer.associated-domains'),
        'pas de droit associated-domains (EXPO_PUBLIC_SITE_URL absente, en http ou locale : schéma entredeux:// seulement)',
        'droit associated-domains présent alors que EXPO_PUBLIC_SITE_URL n’est pas une adresse https publique',
      )
    }
    const googleScheme = /com\.googleusercontent\.apps\.[\w-]+/.exec(plist)?.[0]
    notes.push(
      googleScheme
        ? `OK  schéma d’URL Google ${googleScheme}`
        : '--  pas de schéma d’URL Google (EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID absent : bouton Google masqué)',
    )
    for (const key of ['NSPhotoLibraryUsageDescription', 'NSCameraUsageDescription', 'NSMicrophoneUsageDescription']) {
      const text = new RegExp(`<key>${key}</key>\\s*<string>([^<]*)</string>`).exec(plist)?.[1] ?? ''
      check(text.startsWith('Entre-Deux '), `${key} en français`, `${key} absent ou pas en français : « ${text} »`)
    }
    check(
      existsSync(join(appDir, 'PrivacyInfo.xcprivacy')),
      'manifeste de confidentialité PrivacyInfo.xcprivacy',
      'PrivacyInfo.xcprivacy absent',
    )
    check(
      iconContents.includes('"dark"') && iconContents.includes('"tinted"'),
      'icônes clair, sombre et teinté',
      'variantes d’icône sombre/teintée absentes',
    )
    check(
      !plist.includes('ITSAppUsesNonExemptEncryption'),
      'ITSAppUsesNonExemptEncryption non défini (décision de l’éditeur)',
      'ITSAppUsesNonExemptEncryption ne doit pas être défini par le socle',
    )
    check(
      !plist.includes('UIDesignRequiresCompatibility'),
      'UIDesignRequiresCompatibility non défini',
      'UIDesignRequiresCompatibility ne doit pas être défini',
    )
  }
} catch (error) {
  failures.push(`KO  ${error instanceof Error ? error.message : String(error)}`)
} finally {
  rmSync(iosDir, { recursive: true, force: true })
  writeFileSync(packageJsonPath, packageJson)
}

console.log('\nContrôle du projet iOS généré :')
for (const line of [...notes, ...failures]) console.log(`  ${line}`)
console.log('ios/ supprimé, package.json restauré.')
if (failures.length > 0) process.exitCode = 1
