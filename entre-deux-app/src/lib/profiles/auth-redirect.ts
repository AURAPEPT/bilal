/*
 * Redirections et erreurs de connexion (propriétaire : agent COMPTES). Isomorphe.
 */

/** Destination par défaut après connexion. */
export const DEFAULT_AFTER_LOGIN = '/fil'

const FAKE_ORIGIN = 'https://entre-deux.invalid'

/**
 * Chemin interne sûr pour `?next=` : commence par « / » (pas « // » ni « /\ »), sans
 * caractère de contrôle, reste sur le site et ne vise pas les routes de connexion.
 * Sinon `fallback` (défaut : /fil). Empêche toute redirection ouverte.
 */
export function safeNextPath(value: unknown, fallback: string = DEFAULT_AFTER_LOGIN): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 1024) return fallback
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return fallback
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i)
    if (code < 0x20 || code === 0x7f) return fallback
  }
  let url: URL
  try {
    url = new URL(value, FAKE_ORIGIN)
  } catch {
    return fallback
  }
  // La normalisation peut produire « //hôte » (« /.//hôte », « /%2e//hôte ») : refusé.
  if (url.origin !== FAKE_ORIGIN || /^[/\\]{2}/.test(url.pathname)) return fallback
  const path = `${url.pathname}${url.search}${url.hash}`
  if (url.pathname === '/connexion' || url.pathname.startsWith('/auth/') || url.pathname === '/auth') return fallback
  return path
}

/** Codes d'erreur affichés sur /connexion (`?error=`). Jamais de texte venu de l'extérieur. */
export const LOGIN_ERROR_MESSAGES = {
  lien: 'Ce lien de connexion a expiré ou a déjà servi. Demande-en un nouveau ci-dessous.',
  appareil:
    'La connexion a été interrompue. Ouvre le lien sur le même téléphone ou le même navigateur que celui où tu l’as demandé, ou demande-en un nouveau.',
  annule: 'Connexion annulée. Tu peux réessayer quand tu veux.',
  indisponible: 'Ce mode de connexion n’est pas disponible pour l’instant. Essaie un autre moyen ci-dessous.',
  compte: 'Ce compte ne peut pas se connecter pour l’instant. Écris-nous si tu penses que c’est une erreur.',
  connexion: 'La connexion n’a pas abouti. Réessaie dans un instant.',
  session: 'Ta session a expiré. Reconnecte-toi pour continuer.',
} as const

export type LoginErrorCode = keyof typeof LOGIN_ERROR_MESSAGES

export function isLoginErrorCode(value: unknown): value is LoginErrorCode {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(LOGIN_ERROR_MESSAGES, value)
}

/** Erreur Supabase Auth (code) ou paramètre d'erreur OAuth → code affichable. */
export function loginErrorFromAuth(code: string | null | undefined): LoginErrorCode {
  switch (code) {
    case 'otp_expired':
    case 'otp_disabled':
      return code === 'otp_expired' ? 'lien' : 'indisponible'
    case 'flow_state_expired':
    case 'flow_state_not_found':
    case 'bad_code_verifier':
    case 'pkce_code_verifier_not_found':
      return 'appareil'
    case 'access_denied':
    case 'user_cancelled_login':
    case 'user_cancelled_authorize':
      return 'annule'
    case 'user_banned':
      return 'compte'
    case 'provider_disabled':
    case 'oauth_provider_not_supported':
    case 'email_provider_disabled':
    case 'signup_disabled':
      return 'indisponible'
    default:
      return 'connexion'
  }
}
