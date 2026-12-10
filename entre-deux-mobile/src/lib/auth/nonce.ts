/**
 * Nonce de « Se connecter avec Apple » (protection contre le rejeu du jeton).
 *
 * Apple reçoit l'empreinte SHA-256 (hexadécimale) du nonce et la recopie dans le jeton
 * d'identité ; Supabase reçoit le nonce BRUT, en calcule l'empreinte et vérifie qu'elle
 * correspond à celle du jeton. Doc : https://supabase.com/docs/guides/auth/social-login/auth-apple
 * (connexion native avec signInWithIdToken).
 */
import { CryptoDigestAlgorithm, CryptoEncoding, digestStringAsync, getRandomBytes } from 'expo-crypto'

export type AppleNonce = {
  /** À transmettre à Supabase (`signInWithIdToken({ nonce })`). */
  raw: string
  /** À transmettre à Apple (`signInAsync({ nonce })`). */
  hashed: string
}

/** Empreinte SHA-256 en hexadécimal minuscule. */
export function sha256Hex(value: string): Promise<string> {
  return digestStringAsync(CryptoDigestAlgorithm.SHA256, value, { encoding: CryptoEncoding.HEX })
}

/** Nonce aléatoire de 32 octets (64 caractères hexadécimaux) et son empreinte. */
export async function createAppleNonce(): Promise<AppleNonce> {
  const bytes = getRandomBytes(32)
  const raw = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return { raw, hashed: await sha256Hex(raw) }
}
