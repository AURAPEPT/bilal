// Propriétaire : MOBILE-SOCIAL
/**
 * Suppression du compte (pure, dépendances injectées pour les tests) :
 * 1. Le pseudo tapé doit correspondre (mêmes règles que le serveur : espaces, majuscules et « @ »
 *    initial ignorés).
 * 2. Compte « Se connecter avec Apple » sur iOS : nouvelle autorisation Apple pour obtenir un
 *    `authorizationCode`, que le serveur utilise pour révoquer les jetons Apple (règle 5.1.1(v)
 *    de l'App Store). Annulée : rien n'est supprimé.
 * 3. POST /api/v1/account/delete. 4. Nettoyage de l'appareil (suivi de candidatures), puis
 *    déconnexion locale (la session n'existe plus côté serveur).
 */
import type { DeleteAccountInput } from '@/lib/api'
import { humanizeError } from '@/shared/errors'

export const DELETE_MESSAGES = {
  wrongConfirmation: 'Le pseudo ne correspond pas. Tape-le exactement, sans faute.',
  appleCancelled: 'Pour supprimer un compte créé avec Apple, confirme d’abord avec Apple. Rien n’a été supprimé.',
} as const

/** Pseudo de confirmation normalisé, comme parseDeleteConfirmation du site. */
export function normalizeConfirmation(value: string): string {
  return value.trim().toLowerCase().slice(0, 40).replace(/^@/, '')
}

export function confirmationMatches(value: string, username: string): boolean {
  return username.length > 0 && normalizeConfirmation(value) === username
}

type IdentityLike = { provider?: string | null }
type UserLike = { identities?: IdentityLike[] | null; app_metadata?: { provider?: unknown; providers?: unknown } | null }

/** Le compte est (aussi) lié à « Se connecter avec Apple ». */
export function hasAppleIdentity(user: UserLike | null | undefined): boolean {
  if (!user) return false
  if (user.identities?.some((identity) => identity.provider === 'apple')) return true
  const providers = user.app_metadata?.providers
  return Array.isArray(providers) && providers.includes('apple')
}

export type DeleteAccountDeps = {
  platform: string
  requestAppleCode: () => Promise<string | null>
  deleteAccount: (input: DeleteAccountInput) => Promise<{ deleted: true }>
  /** Données propres à l'appareil (suivi de candidatures…). Les erreurs sont ignorées. */
  clearDeviceData: () => Promise<void>
  signOut: () => Promise<void>
}

export type DeleteAccountOutcome = { ok: true } | { ok: false; error: string; cancelled?: boolean }

export async function runAccountDeletion(
  input: { confirmation: string; username: string; user: UserLike | null | undefined },
  deps: DeleteAccountDeps,
): Promise<DeleteAccountOutcome> {
  if (!confirmationMatches(input.confirmation, input.username)) return { ok: false, error: DELETE_MESSAGES.wrongConfirmation }

  let appleAuthorizationCode: string | undefined
  if (deps.platform === 'ios' && hasAppleIdentity(input.user)) {
    const code = await deps.requestAppleCode()
    if (!code) return { ok: false, error: DELETE_MESSAGES.appleCancelled, cancelled: true }
    appleAuthorizationCode = code
  }

  try {
    await deps.deleteAccount({ confirmation: normalizeConfirmation(input.confirmation), ...(appleAuthorizationCode ? { appleAuthorizationCode } : {}) })
  } catch (error) {
    // ApiError : message déjà en français (celui du serveur) ; sinon, message humanisé.
    const apiMessage = error instanceof Error && error.name === 'ApiError' ? error.message : ''
    return { ok: false, error: apiMessage || humanizeError(error) }
  }

  await deps.clearDeviceData().catch(() => undefined)
  await deps.signOut().catch(() => undefined)
  return { ok: true }
}
