/**
 * « Inviter des potes » : feuille de partage native d'iOS (`Share.share` de React Native) avec un
 * message court et l'adresse du site. Aucun paramètre de traçage (pas d'utm, pas d'identifiant
 * de parrainage) : le lien est l'adresse nue du site.
 *
 * Contrat (docs/handoff/V1_1.md § 4) : `inviteFriends()`, utilisable par tous les agents.
 * Propriétaire : CROISSANCE.
 */
import { Platform, Share } from 'react-native'
import { envResult } from '@/lib/env'

/** Message d'invitation, au tutoiement, sans promesse. */
export const INVITE_MESSAGE =
  'Je suis sur Entre-Deux, un réseau entre jeunes qui cherchent du taff : tips, sorties, entraide. Viens, c’est gratuit.'

export const INVITE_TITLE = 'Viens sur Entre-Deux'

/**
 * Adresse partagée : la racine du site, sans chemin ni paramètre. `null` si la configuration
 * manque ou si l'adresse n'est pas en http(s).
 */
export function inviteUrl(siteUrl: string | null = envResult.ok ? envResult.env.siteUrl : null): string | null {
  if (!siteUrl) return null
  let parsed: URL
  try {
    parsed = new URL(siteUrl)
  } catch {
    return null
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null
  // `origin` : schéma + hôte (+ port), jamais de chemin, de paramètre ni d'ancre.
  return `${parsed.origin}/`
}

export type InviteContent = { title: string; message: string; url?: string }

/**
 * Contenu passé à `Share.share`. Sur iOS, `url` donne l'aperçu du lien et `message` le texte ;
 * ailleurs, l'adresse passe dans le message.
 */
export function inviteContent(url: string, os: typeof Platform.OS = Platform.OS): InviteContent {
  return os === 'ios'
    ? { title: INVITE_TITLE, message: INVITE_MESSAGE, url }
    : { title: INVITE_TITLE, message: `${INVITE_MESSAGE}\n${url}` }
}

/**
 * Ouvre la feuille de partage. Renvoie `true` si la feuille a pu s'ouvrir, `false` si le lien n'a
 * pas pu être construit ou si le partage a échoué. Ne lève jamais d'erreur.
 */
export async function inviteFriends(): Promise<boolean> {
  const url = inviteUrl()
  if (!url) return false
  try {
    await Share.share(inviteContent(url), { subject: INVITE_TITLE })
    return true
  } catch {
    return false
  }
}
