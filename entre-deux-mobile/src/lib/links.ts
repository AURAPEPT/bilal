/**
 * Liens vers le site (pages légales, aide) ouverts dans le navigateur intégré
 * (expo-web-browser : SFSafariViewController sur iPhone). `https://` uniquement.
 */
import * as WebBrowser from 'expo-web-browser'
import { Linking, Platform } from 'react-native'
import { envResult } from './env'

/** Pages du site utilisées par l'appli (mêmes chemins que le site). */
export const SITE_PAGES = {
  cgu: '/cgu',
  confidentialite: '/confidentialite',
  mentionsLegales: '/mentions-legales',
  regles: '/regles',
  cookies: '/cookies',
} as const

export type SitePage = keyof typeof SITE_PAGES

export function siteUrl(page: SitePage): string | null {
  return envResult.ok ? `${envResult.env.siteUrl}${SITE_PAGES[page]}` : null
}

/** Adresse acceptée (https://, ou http://localhost en développement), sinon null. */
export function allowedExternalUrl(url: string): string | null {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return null
  }
  const local = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1'
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && local)) return null
  return url
}

/**
 * Ouvre une adresse choisie par l'éditeur (pages du site, liens officiels des Outils) dans le
 * navigateur intégré. Refuse tout ce qui n'est pas https:// (sauf localhost en développement).
 */
export async function openExternal(url: string): Promise<void> {
  if (!allowedExternalUrl(url)) return
  if (Platform.OS === 'web') {
    await Linking.openURL(url)
    return
  }
  await WebBrowser.openBrowserAsync(url, {
    presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET,
    dismissButtonStyle: 'close',
  })
}

/**
 * Ouvre une adresse écrite par un membre (lien dans un post, lien d'une offre, lien noté dans Mon
 * suivi) dans Safari, hors de l'appli : on quitte clairement Entre-Deux, et l'appli n'offre pas
 * de navigation web libre (questionnaire d'âge d'Apple, « Unrestricted Web Access »,
 * docs/APP_STORE.md § 4). Mêmes règles d'adresse que `openExternal`.
 */
export async function openInSafari(url: string): Promise<void> {
  if (!allowedExternalUrl(url)) return
  await Linking.openURL(url).catch(() => undefined)
}

export async function openSitePage(page: SitePage): Promise<void> {
  const url = siteUrl(page)
  if (url) await openExternal(url)
}

/** Écrire au contact (règle 1.2 de l'App Store). */
export async function openContactEmail(subject?: string): Promise<void> {
  if (!envResult.ok) return
  const query = subject ? `?subject=${encodeURIComponent(subject)}` : ''
  await Linking.openURL(`mailto:${envResult.env.contactEmail}${query}`)
}
