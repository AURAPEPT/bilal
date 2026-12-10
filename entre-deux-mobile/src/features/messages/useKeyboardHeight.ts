// Propriétaire : MOBILE-SOCIAL
/**
 * Hauteur du clavier qui recouvre le bas de la fenêtre (iOS), pour garder la barre de saisie
 * d'une conversation juste au-dessus. Suit l'animation du clavier (coupée avec « Réduire les
 * animations »). Ailleurs qu'iOS : 0 (le système redimensionne la fenêtre).
 */
import { useEffect, useState } from 'react'
import { Dimensions, Keyboard, LayoutAnimation, Platform, type KeyboardEvent } from 'react-native'
import { useReduceMotion } from '@/theme'

/** Partie de la fenêtre cachée par le clavier. */
export function keyboardOverlap(event: Pick<KeyboardEvent, 'endCoordinates'>, windowHeight: number): number {
  return Math.max(0, Math.round(windowHeight - event.endCoordinates.screenY))
}

export function useKeyboardHeight(): number {
  const reduceMotion = useReduceMotion()
  const [height, setHeight] = useState(0)
  useEffect(() => {
    if (Platform.OS !== 'ios') return
    const subscription = Keyboard.addListener('keyboardWillChangeFrame', (event) => {
      if (!reduceMotion && event.duration) {
        LayoutAnimation.configureNext({ duration: event.duration, update: { type: LayoutAnimation.Types.keyboard, duration: event.duration } })
      }
      setHeight(keyboardOverlap(event, Dimensions.get('window').height))
    })
    return () => subscription.remove()
  }, [reduceMotion])
  return height
}
