/**
 * Demande d'avis App Store « au bon moment » (embauche, objectif de la semaine atteint, premier
 * post publié), avec des règles LOCALES en plus de celles du système.
 *
 * Contrat (docs/handoff/V1_1.md § 4) : `maybeAskForReview(moment)`, appelée par SUIVI et COMMU.
 * Ne lève jamais d'erreur ; renvoie `true` seulement si la demande a été transmise au système.
 * Propriétaire : CROISSANCE.
 *
 * Ce que garantissent les API (sources lues le 11/12/2026) :
 * - Apple, `AppStore.requestReview(in:)` / `SKStoreReviewController.requestReview(in:)`
 *   (https://developer.apple.com/documentation/storekit/appstore/requestreview(in:)-1q8qs,
 *   https://developer.apple.com/documentation/storekit/skstorereviewcontroller/requestreview(in:),
 *   https://developer.apple.com/documentation/storekit/requestreviewaction) :
 *   « App Store policy governs the actual display of a rating and review request view » ;
 *   sans avis déjà laissé sur l'appareil, StoreKit l'affiche « a maximum of three times within a
 *   365-day period » ; l'appel « may not present an alert », donc « don't call it in response to
 *   a button tap or other user action » ; en développement la fenêtre s'affiche toujours, et
 *   l'appel « has no effect » dans une appli distribuée par TestFlight.
 *   → Aucune garantie d'affichage : `true` veut dire « demandé », pas « affiché ».
 * - App Review Guidelines, règle 5.6.1 (https://developer.apple.com/app-store/review/guidelines/) :
 *   « Use the provided API to prompt users to review your app […] we will disallow custom review
 *   prompts. » → pas de fenêtre maison avant la fenêtre d'Apple, pas de question préalable.
 * - expo-store-review ~58.0.3 (https://docs.expo.dev/versions/latest/sdk/storereview/, page du
 *   SDK 58) : `isAvailableAsync()` « On iOS, it will resolve to `true` unless the app is
 *   distributed through TestFlight », « On Web, it will resolve to `false` » ; `requestReview()`
 *   « In ideal circumstances this will open a native modal ». Le module iOS (lu dans
 *   node_modules/expo-store-review/ios/StoreReviewModule.swift) appelle
 *   `AppStore.requestReview(in:)` sur iOS 16+ et lève une erreur s'il n'y a pas de scène au
 *   premier plan. Sans module natif, la fonction JS ouvrirait `ios.appStoreUrl` : on ne l'appelle
 *   donc qu'après `isAvailableAsync()`, et l'appli ne déclare pas `appStoreUrl`.
 *
 * Règles locales (AsyncStorage, par appareil, pas par compte) :
 * - jamais avant 3 jours depuis la première ouverture enregistrée (`recordFirstOpen`) ;
 * - au plus une demande tous les 120 jours ;
 * - jamais sur le web.
 */
import AsyncStorage from '@react-native-async-storage/async-storage'
import * as StoreReview from 'expo-store-review'
import { Platform } from 'react-native'

export type ReviewMoment = 'hired' | 'goal_met' | 'first_post'

export const REVIEW_MOMENTS: readonly ReviewMoment[] = ['hired', 'goal_met', 'first_post']

/** Clés locales (appareil). Valeurs : horodatage en millisecondes, en texte. */
export const FIRST_OPEN_KEY = 'entre-deux:croissance:premiere-ouverture:v1'
export const LAST_REVIEW_ASK_KEY = 'entre-deux:croissance:derniere-demande-avis:v1'

const DAY_MS = 24 * 60 * 60 * 1000
export const MIN_DAYS_SINCE_FIRST_OPEN = 3
export const MIN_DAYS_BETWEEN_ASKS = 120

export type ReviewState = { firstOpenAt: number | null; lastAskAt: number | null }

/** Lit un horodatage enregistré ; `null` s'il est absent ou illisible. */
export function parseTimestamp(raw: string | null | undefined): number | null {
  if (!raw || !/^\d{1,15}$/.test(raw)) return null
  const value = Number(raw)
  return Number.isSafeInteger(value) && value > 0 ? value : null
}

/**
 * Règles locales, fonction pure. Prudente : une première ouverture inconnue, ou une date dans le
 * futur (horloge changée), interdit la demande.
 */
export function canAskForReview(state: ReviewState, now: number): boolean {
  if (state.firstOpenAt === null) return false
  if (now - state.firstOpenAt < MIN_DAYS_SINCE_FIRST_OPEN * DAY_MS) return false
  if (state.lastAskAt !== null && now - state.lastAskAt < MIN_DAYS_BETWEEN_ASKS * DAY_MS) return false
  return true
}

async function readState(): Promise<ReviewState> {
  const [firstOpen, lastAsk] = await Promise.all([AsyncStorage.getItem(FIRST_OPEN_KEY), AsyncStorage.getItem(LAST_REVIEW_ASK_KEY)])
  return { firstOpenAt: parseTimestamp(firstOpen), lastAskAt: parseTimestamp(lastAsk) }
}

/**
 * Enregistre la première ouverture si elle ne l'est pas encore (sans écraser une date valide).
 * Appelée à l'affichage du fil (écran d'arrivée après connexion). Ne lève jamais d'erreur.
 */
export async function recordFirstOpen(now: number = Date.now()): Promise<void> {
  try {
    if (parseTimestamp(await AsyncStorage.getItem(FIRST_OPEN_KEY)) !== null) return
    await AsyncStorage.setItem(FIRST_OPEN_KEY, String(now))
  } catch {
    // Stockage indisponible : on réessaiera à la prochaine ouverture.
  }
}

let inFlight = false

/**
 * Demande un avis si les règles locales le permettent. À appeler juste APRÈS un moment positif,
 * jamais en réponse directe à un bouton « Noter l'appli » (doc d'Apple citée plus haut).
 * Renvoie `true` si la demande a été transmise à iOS (qui décide seul de l'afficher).
 */
export async function maybeAskForReview(moment: ReviewMoment, now: number = Date.now()): Promise<boolean> {
  if (Platform.OS === 'web' || !REVIEW_MOMENTS.includes(moment) || inFlight) return false
  inFlight = true
  try {
    const state = await readState()
    if (state.firstOpenAt === null) {
      // Première ouverture jamais enregistrée : on commence à compter maintenant.
      await recordFirstOpen(now)
      return false
    }
    if (!canAskForReview(state, now)) return false
    if (!(await StoreReview.isAvailableAsync())) return false
    // Enregistrée APRÈS l'appel : une demande refusée par iOS (pas de scène au premier plan)
    // ne consomme pas les 120 jours.
    await StoreReview.requestReview()
    await AsyncStorage.setItem(LAST_REVIEW_ASK_KEY, String(now)).catch(() => undefined)
    return true
  } catch {
    return false
  } finally {
    inFlight = false
  }
}
