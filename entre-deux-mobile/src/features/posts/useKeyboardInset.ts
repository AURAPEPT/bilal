/**
 * Hauteur du clavier qui recouvre le bas de la fenêtre (iOS), pour garder une barre de saisie
 * juste au-dessus. Suit l'animation du clavier (coupée avec « Réduire les animations »).
 * Ailleurs qu'iOS : 0 (le système redimensionne la fenêtre).
 * Propriétaire : MOBILE-FIL.
 */
import { useEffect, useState } from 'react'
import { Dimensions, Keyboard, LayoutAnimation, Platform, type KeyboardEvent } from 'react-native'
import { useReduceMotion } from '@/theme'

/** Partie de la fenêtre cachée par le clavier (fonction pure, testée). */
export function keyboardOverlap(event: Pick<KeyboardEvent, 'endCoordinates'>, windowHeight: number): number {
  return Math.max(0, Math.round(windowHeight - event.endCoordinates.screenY))
}

export function useKeyboardInset(): number {
  const reduceMotion = useReduceMotion()
  const [inset, setInset] = useState(0)
  useEffect(() => {
    if (Platform.OS !== 'ios') return
    const subscription = Keyboard.addListener('keyboardWillChangeFrame', (event) => {
      if (!reduceMotion && event.duration) {
        LayoutAnimation.configureNext({
          duration: event.duration,
          update: { type: LayoutAnimation.Types.keyboard, duration: event.duration },
        })
      }
      setInset(keyboardOverlap(event, Dimensions.get('window').height))
    })
    return () => subscription.remove()
  }, [reduceMotion])
  return inset
}
