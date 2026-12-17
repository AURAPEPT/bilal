/**
 * Variables d'environnement publiques de l'appli (EXPO_PUBLIC_*), lues et contrôlées une fois.
 *
 * Expo remplace `process.env.EXPO_PUBLIC_X` par sa valeur au moment de la compilation, à
 * condition d'écrire le nom en entier : d'où la liste explicite dans `envSource`.
 * Une variable manquante ou invalide n'arrête pas l'appli : app/_layout.tsx affiche un écran
 * d'erreur clair (`ConfigErrorScreen`) au lieu de planter.
 *
 * Doc : .env.example, docs/ARCHITECTURE.md §7, docs/SETUP.md.
 */

export type AppEnv = {
  /** URL du projet Supabase, sans « / » final. */
  supabaseUrl: string
  /** Clé publique `anon` du projet Supabase. */
  supabaseAnonKey: string
  /** Adresse du site, sans « / » final : API /api/v1 et pages légales. */
  siteUrl: string
  /** Contact affiché dans Paramètres (règle 1.2 de l'App Store). */
  contactEmail: string
  /** Connexion Google : null si l'un des deux identifiants manque (bouton masqué). */
  google: { iosClientId: string; webClientId: string } | null
}

export type EnvProblem = { name: string; reason: string }

export type EnvResult = { ok: true; env: AppEnv } | { ok: false; problems: EnvProblem[] }

export type EnvSource = Record<
  | 'EXPO_PUBLIC_SUPABASE_URL'
  | 'EXPO_PUBLIC_SUPABASE_ANON_KEY'
  | 'EXPO_PUBLIC_SITE_URL'
  | 'EXPO_PUBLIC_CONTACT_EMAIL'
  | 'EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID'
  | 'EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID',
  string | undefined
>

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '10.0.2.2'])
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const GOOGLE_CLIENT_ID_PATTERN = /^[\w-]+\.apps\.googleusercontent\.com$/

/**
 * URL https:// (http:// accepté pour une machine locale, ou pour tout hôte en développement).
 * Renvoie l'URL sans « / » final, ou un message d'erreur.
 */
function checkUrl(value: string, allowHttp: boolean): { url: string } | { error: string } {
  let parsed: URL
  try {
    parsed = new URL(value)
  } catch {
    return { error: 'adresse invalide' }
  }
  const isLocal = LOCAL_HOSTS.has(parsed.hostname)
  if (parsed.protocol === 'http:' && !(isLocal || allowHttp)) return { error: 'https:// obligatoire' }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return { error: 'https:// obligatoire' }
  if (parsed.search || parsed.hash) return { error: 'sans paramètre ni ancre' }
  return { url: value.replace(/\/+$/, '') }
}

/**
 * Lit et contrôle les variables. `allowHttp` : vrai en développement (`__DEV__`), pour viser une
 * pile Supabase locale depuis un téléphone du réseau local.
 */
export function readEnv(source: EnvSource, allowHttp = false): EnvResult {
  const problems: EnvProblem[] = []
  const text = (name: keyof EnvSource) => source[name]?.trim() ?? ''

  const required = (name: keyof EnvSource) => {
    const value = text(name)
    if (!value) problems.push({ name, reason: 'manquante' })
    return value
  }
  const url = (name: keyof EnvSource) => {
    const value = required(name)
    if (!value) return ''
    const checked = checkUrl(value, allowHttp)
    if ('error' in checked) {
      problems.push({ name, reason: checked.error })
      return ''
    }
    return checked.url
  }

  const supabaseUrl = url('EXPO_PUBLIC_SUPABASE_URL')
  const supabaseAnonKey = required('EXPO_PUBLIC_SUPABASE_ANON_KEY')
  const siteUrl = url('EXPO_PUBLIC_SITE_URL')
  const contactEmail = required('EXPO_PUBLIC_CONTACT_EMAIL')
  if (contactEmail && !EMAIL_PATTERN.test(contactEmail)) {
    problems.push({ name: 'EXPO_PUBLIC_CONTACT_EMAIL', reason: 'adresse e-mail invalide' })
  }

  const iosClientId = text('EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID')
  const webClientId = text('EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID')
  for (const [name, value] of [
    ['EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID', iosClientId],
    ['EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID', webClientId],
  ] as const) {
    if (value && !GOOGLE_CLIENT_ID_PATTERN.test(value)) {
      problems.push({ name, reason: 'doit finir par .apps.googleusercontent.com' })
    }
  }

  if (problems.length > 0) return { ok: false, problems }
  return {
    ok: true,
    env: {
      supabaseUrl,
      supabaseAnonKey,
      siteUrl,
      contactEmail,
      google: iosClientId && webClientId ? { iosClientId, webClientId } : null,
    },
  }
}

/** Valeurs intégrées à la compilation (noms écrits en entier : voir l'en-tête). */
export const envSource: EnvSource = {
  EXPO_PUBLIC_SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL,
  EXPO_PUBLIC_SUPABASE_ANON_KEY: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
  EXPO_PUBLIC_SITE_URL: process.env.EXPO_PUBLIC_SITE_URL,
  EXPO_PUBLIC_CONTACT_EMAIL: process.env.EXPO_PUBLIC_CONTACT_EMAIL,
  EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
  EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
}

/** Résultat du contrôle, calculé une fois au démarrage. */
export const envResult: EnvResult = readEnv(envSource, typeof __DEV__ !== 'undefined' && __DEV__)

/**
 * Variables contrôlées. Lève une erreur si la configuration est invalide : à n'appeler que sous
 * la garde de app/_layout.tsx (qui affiche l'écran d'erreur dans ce cas).
 */
export function getEnv(): AppEnv {
  if (!envResult.ok) {
    throw new Error(`Configuration incomplète : ${envResult.problems.map((p) => p.name).join(', ')}`)
  }
  return envResult.env
}
