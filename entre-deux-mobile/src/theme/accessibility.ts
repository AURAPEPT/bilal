/**
 * Réglages d'accessibilité d'iOS suivis en direct (Réglages > Accessibilité) :
 * - « Réduire les animations » → squelettes immobiles, transitions coupées ;
 * - « Réduire la transparence » → les surfaces « verre » deviennent opaques ;
 * - « Augmenter le contraste » (couleurs système plus foncées) → idem, plus bordures marquées.
 *
 * Sur le web et Android, les réglages propres à iOS valent `false`.
 */
import { useEffect, useState } from 'react'
import { AccessibilityInfo, Platform } from 'react-native'

type FlagEvent = 'reduceMotionChanged' | 'reduceTransparencyChanged' | 'darkerSystemColorsChanged'

function useAccessibilityFlag(read: () => Promise<boolean>, event: FlagEvent, iosOnly: boolean): boolean {
  const supported = !iosOnly || Platform.OS === 'ios'
  const [enabled, setEnabled] = useState(false)
  useEffect(() => {
    if (!supported) return
    let active = true
    read()
      .then((value) => {
        if (active) setEnabled(value)
      })
      .catch(() => {})
    const subscription = AccessibilityInfo.addEventListener(event, (value: boolean) => setEnabled(value))
    return () => {
      active = false
      subscription.remove()
    }
  }, [read, event, supported])
  return supported && enabled
}

const readReduceMotion = () => AccessibilityInfo.isReduceMotionEnabled()
const readReduceTransparency = () => AccessibilityInfo.isReduceTransparencyEnabled()
const readDarkerColors = () => AccessibilityInfo.isDarkerSystemColorsEnabled()

/** « Réduire les animations ». */
export function useReduceMotion(): boolean {
  return useAccessibilityFlag(readReduceMotion, 'reduceMotionChanged', false)
}

/** « Réduire la transparence » (iOS). */
export function useReduceTransparency(): boolean {
  return useAccessibilityFlag(readReduceTransparency, 'reduceTransparencyChanged', true)
}

/** « Augmenter le contraste » (iOS : couleurs système plus foncées). */
export function useIncreaseContrast(): boolean {
  return useAccessibilityFlag(readDarkerColors, 'darkerSystemColorsChanged', true)
}
