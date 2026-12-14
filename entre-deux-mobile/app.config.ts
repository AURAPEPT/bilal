/**
 * Configuration Expo de l'appli Entre-Deux (iPhone).
 *
 * Lue par Expo CLI et EAS Build. Les variables viennent de `.env` en local (chargé
 * automatiquement par Expo CLI) ou de l'environnement EAS (voir docs/SETUP.md).
 *
 * Volontairement absents :
 * - `ios.config.usesNonExemptEncryption` / `ITSAppUsesNonExemptEncryption` : la réponse à la
 *   question d'export (chiffrement) appartient à l'éditeur. App Store Connect la posera au
 *   premier envoi (voir docs/SETUP.md, « Chiffrement »).
 * - `UIDesignRequiresCompatibility` : l'appli adopte le design système d'iOS 26+ (Liquid Glass).
 */
import type { ConfigContext, ExpoConfig } from 'expo/config'

const BUNDLE_ID = process.env.APP_BUNDLE_ID?.trim() || 'fr.entredeux.app'
const GOOGLE_IOS_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim() ?? ''
const EAS_PROJECT_ID = process.env.EAS_PROJECT_ID?.trim() ?? ''

/** Couleurs de la marque (src/theme/tokens.ts) reprises ici : app.config ne passe pas par Metro. */
const NIGHT = '#0e0d22'
const CREAM = '#fbf7f0'

/**
 * Schéma d'URL inversé attendu par Google Sign-In sur iOS :
 * `123-abc.apps.googleusercontent.com` → `com.googleusercontent.apps.123-abc`.
 * Renvoie `null` si l'identifiant est absent ou mal formé : le plugin n'est alors pas ajouté
 * et le bouton Google est masqué dans l'appli (voir src/lib/auth/google.ts).
 */
export function googleIosUrlScheme(iosClientId: string): string | null {
  const match = /^([\w-]+)\.apps\.googleusercontent\.com$/.exec(iosClientId)
  return match ? `com.googleusercontent.apps.${match[1]}` : null
}

const googleUrlScheme = googleIosUrlScheme(GOOGLE_IOS_CLIENT_ID)

/**
 * Liens universels (CROISSANCE) : droit « Associated Domains » `applinks:<hôte>` pour le site,
 * seulement si EXPO_PUBLIC_SITE_URL est en https sur un vrai nom de domaine (jamais localhost,
 * une adresse IP ou un nom local). Sinon : aucun droit, l'appli garde le schéma entredeux://.
 * Format : « Entries must follow the format applinks:<fully qualified domain>[:port number] »
 * (https://docs.expo.dev/versions/latest/config/app/, `ios.associatedDomains`, SDK 58, lu le
 * 11/12/2026) ; Apple : « Don’t include path and query components or a trailing slash »
 * (https://developer.apple.com/documentation/xcode/supporting-associated-domains).
 * Le site sert le fichier correspondant : entre-deux-app/src/app/.well-known/.
 */
export function associatedDomainsFor(siteUrl: string | undefined): string[] | undefined {
  let url: URL
  try {
    url = new URL(siteUrl?.trim() ?? '')
  } catch {
    return undefined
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
  if (url.protocol !== 'https:' || local) return undefined
  return [`applinks:${url.host.toLowerCase()}`]
}

const ASSOCIATED_DOMAINS = associatedDomainsFor(process.env.EXPO_PUBLIC_SITE_URL)

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'Entre-Deux',
  slug: 'entre-deux',
  scheme: 'entredeux',
  version: '1.0.0',
  orientation: 'portrait',
  userInterfaceStyle: 'automatic',
  icon: './assets/icon.png',
  ios: {
    bundleIdentifier: BUNDLE_ID,
    supportsTablet: false,
    usesAppleSignIn: true,
    ...(ASSOCIATED_DOMAINS ? { associatedDomains: ASSOCIATED_DOMAINS } : {}),
    // Variantes PNG (iOS 18+ pour sombre et teintée). Un dossier `.icon` fait avec Icon
    // Composer peut les remplacer plus tard (voir docs/SETUP.md, « Icône »).
    icon: {
      light: './assets/icon.png',
      dark: './assets/icon-dark.png',
      tinted: './assets/icon-tinted.png',
    },
    infoPlist: {
      // Appli en français : les contrôles système (bouton « Se connecter avec Apple »,
      // feuilles, boutons des alertes) suivent la langue déclarée par l'appli.
      CFBundleDevelopmentRegion: 'fr',
      CFBundleLocalizations: ['fr'],
    },
    // API « à raison déclarée » utilisées par les dépendances (relevé dans leurs
    // PrivacyInfo.xcprivacy, contrôlé par __tests__/privacy-manifest.test.ts).
    // Les données collectées se déclarent dans App Store Connect (voir docs/SETUP.md).
    privacyManifests: {
      NSPrivacyAccessedAPITypes: [
        {
          NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryFileTimestamp',
          NSPrivacyAccessedAPITypeReasons: ['C617.1', '0A2A.1', '3B52.1'],
        },
        {
          NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryUserDefaults',
          NSPrivacyAccessedAPITypeReasons: ['CA92.1'],
        },
        {
          NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryDiskSpace',
          NSPrivacyAccessedAPITypeReasons: ['E174.1', '85F4.1'],
        },
        {
          NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategorySystemBootTime',
          NSPrivacyAccessedAPITypeReasons: ['35F9.1'],
        },
      ],
    },
  },
  web: {
    bundler: 'metro',
    output: 'single',
    favicon: './assets/favicon.png',
  },
  plugins: [
    'expo-router',
    'expo-apple-authentication',
    ...(googleUrlScheme
      ? [['@react-native-google-signin/google-signin', { iosUrlScheme: googleUrlScheme }] satisfies [string, unknown]]
      : []),
    ['expo-secure-store', { faceIDPermission: false }],
    [
      'expo-image-picker',
      {
        photosPermission:
          'Entre-Deux ouvre tes photos seulement quand tu choisis une image ou une vidéo à publier, ou ta photo de profil.',
        cameraPermission:
          'Entre-Deux utilise l’appareil photo seulement quand tu prends une photo ou une vidéo à publier.',
        microphonePermission:
          'Entre-Deux utilise le micro seulement pour le son des vidéos que tu filmes.',
      },
    ],
    ['expo-video', { supportsBackgroundPlayback: false, supportsPictureInPicture: false }],
    // Rappels de relance (Mon suivi) : notifications LOCALES programmées sur l'appareil.
    // Pas de push en v1 : pas d'entitlement `aps-environment` (enableRemoteNotifications: false).
    // iOS n'exige aucun texte d'autorisation pour les notifications (la fenêtre est celle du
    // système) : l'appli explique le rappel AVANT de demander (docs/FONCTIONNALITES.md §4.1).
    ['expo-notifications', { enableRemoteNotifications: false }],
    'expo-font',
    'expo-web-browser',
    [
      'expo-splash-screen',
      {
        image: './assets/splash-icon.png',
        imageWidth: 200,
        resizeMode: 'contain',
        backgroundColor: CREAM,
        dark: { image: './assets/splash-icon.png', backgroundColor: NIGHT },
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
  },
  extra: {
    ...(EAS_PROJECT_ID ? { eas: { projectId: EAS_PROJECT_ID } } : {}),
  },
})
