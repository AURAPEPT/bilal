import 'server-only'

import type { User } from '@supabase/supabase-js'
import { revokeAppleAuthorization, type AppleCredentials, type AppleRevokeOutcome } from './apple-jwt'

/*
 * Révocation facultative des jetons « Se connecter avec Apple » à la suppression d'un compte.
 *
 * Exigence Apple (actualité développeurs du 24/05/2022, « Account deletion requirement starts
 * June 30 ») : « If your app offers Sign in with Apple, you'll need to use the Sign in with
 * Apple REST API to revoke user tokens when deleting an account. »
 *
 * Active seulement si APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY et APPLE_CLIENT_IDS sont
 * posées (serveur uniquement, jamais NEXT_PUBLIC_). Au mieux : la suppression du compte
 * n'échoue jamais à cause d'Apple, et le résultat est journalisé sans aucun identifiant.
 */

export function getAppleCredentials(): AppleCredentials | null {
  const teamId = process.env.APPLE_TEAM_ID?.trim()
  const keyId = process.env.APPLE_KEY_ID?.trim()
  const privateKey = process.env.APPLE_PRIVATE_KEY?.trim()
  const clientIds = (process.env.APPLE_CLIENT_IDS ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)
  if (!teamId || !keyId || !privateKey || clientIds.length === 0) return null
  return { teamId, keyId, privateKey, clientIds }
}

/** Identifiant Apple (« sub ») lié au compte, ou null si le compte n'est pas lié à Apple. */
export function appleSubject(user: User): string | null {
  const identity = user.identities?.find((item) => item.provider === 'apple')
  if (!identity) return null
  const sub = identity.identity_data?.sub
  if (typeof sub === 'string' && sub) return sub
  return identity.id || null
}

export type AppleRevocationPlan = { credentials: AppleCredentials; code: string; sub: string }

/**
 * Prépare la révocation AVANT la suppression du compte (les identités disparaissent avec lui).
 * Null si aucun code, configuration absente ou compte non lié à Apple.
 */
export function planAppleRevocation(user: User, code: string | null | undefined): AppleRevocationPlan | null {
  if (!code) return null
  const sub = appleSubject(user)
  if (!sub) return null
  const credentials = getAppleCredentials()
  if (!credentials) {
    console.warn('[apple] révocation ignorée : variables APPLE_* absentes.')
    return null
  }
  return { credentials, code, sub }
}

/** Révoque au mieux (ne lève jamais). Journalise le seul résultat, sans identifiant. */
export async function runAppleRevocation(plan: AppleRevocationPlan): Promise<AppleRevokeOutcome> {
  let outcome: AppleRevokeOutcome = 'failed'
  try {
    outcome = await revokeAppleAuthorization({
      credentials: plan.credentials,
      authorizationCode: plan.code,
      expectedSub: plan.sub,
    })
  } catch {
    outcome = 'failed'
  }
  if (outcome === 'revoked') console.info('[apple] jeton révoqué après suppression de compte.')
  else console.warn(`[apple] révocation non effectuée (${outcome}).`)
  return outcome
}
