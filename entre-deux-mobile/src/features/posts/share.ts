/**
 * Partage d'un post : feuille de partage native d'iOS (`Share.share`), lien vers la page du post
 * sur le site (docs/FONCTIONNALITES.md §4.3). Copier le texte : expo-clipboard.
 * Propriétaire : MOBILE-FIL.
 */
import * as Clipboard from 'expo-clipboard'
import { Platform, Share } from 'react-native'
import { envResult } from '@/lib/env'

/** Adresse publique d'un post sur le site, ou null si la configuration manque. */
export function postWebUrl(postId: string, siteUrl: string | null = envResult.ok ? envResult.env.siteUrl : null): string | null {
  return siteUrl ? `${siteUrl}/post/${encodeURIComponent(postId)}` : null
}

/** Ouvre la feuille de partage. Renvoie faux si le lien n'a pas pu être construit. */
export async function sharePost(postId: string, authorName?: string): Promise<boolean> {
  const url = postWebUrl(postId)
  if (!url) return false
  const title = authorName ? `Post de ${authorName} sur Entre-Deux` : 'Un post sur Entre-Deux'
  // iOS : `url` donne l'aperçu du lien ; ailleurs, le lien passe dans le message.
  await Share.share(Platform.OS === 'ios' ? { url, title } : { message: url, title }, { subject: title }).catch(() => null)
  return true
}

export async function copyText(text: string): Promise<boolean> {
  try {
    return await Clipboard.setStringAsync(text)
  } catch {
    return false
  }
}
