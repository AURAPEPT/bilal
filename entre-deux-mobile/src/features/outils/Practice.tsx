/**
 * « Entraîne-toi » : questions d'entretien en cartes à retourner (question → piste et exemple),
 * navigation précédente / suivante.
 *
 * Accessibilité : le contenu de la carte se lit normalement avec VoiceOver ; le bouton
 * « Voir une piste » / « Revoir la question » retourne la carte (état « déplié » annoncé), et
 * toucher la carte fait de même pour qui voit l'écran. Le retournement est une simple rotation,
 * coupée si « Réduire les animations » est actif. Rien n'est enregistré.
 */
import ChevronLeft from 'lucide-react-native/icons/chevron-left'
import ChevronRight from 'lucide-react-native/icons/chevron-right'
import RotateCcw from 'lucide-react-native/icons/rotate-ccw'
import { useState } from 'react'
import { AccessibilityInfo, Animated, Easing, Pressable, StyleSheet, View } from 'react-native'
import { hapticSelection } from '@/features/taff/haptics'
import { radii, space, useReduceMotion, useTheme } from '@/theme'
import { Button, Card, IconButton, Text } from '@/ui'
import { PRACTICE_QUESTIONS } from './practice'

export function Practice({ testID = 'practice' }: { testID?: string }) {
  const { colors } = useTheme()
  const reduceMotion = useReduceMotion()
  const [index, setIndex] = useState(0)
  const [flipped, setFlipped] = useState(false)
  // Valeur animée créée une fois (comme dans Celebration.tsx) : 0 = à plat, 1 = de profil.
  const [{ turn, rotateY }] = useState(() => {
    const value = new Animated.Value(0)
    return { turn: value, rotateY: value.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '90deg'] }) }
  })
  const total = PRACTICE_QUESTIONS.length
  const card = PRACTICE_QUESTIONS[index] ?? PRACTICE_QUESTIONS[0]
  if (!card) return null

  const flip = () => {
    const next = !flipped
    setFlipped(next)
    hapticSelection()
    if (next) AccessibilityInfo.announceForAccessibility('Piste de réponse affichée.')
    if (reduceMotion) return
    turn.setValue(1)
    Animated.timing(turn, { toValue: 0, duration: 240, easing: Easing.out(Easing.quad), useNativeDriver: true }).start()
  }

  const go = (delta: number) => {
    const next = Math.min(total - 1, Math.max(0, index + delta))
    if (next === index) return
    setIndex(next)
    setFlipped(false)
    turn.setValue(0)
    hapticSelection()
  }

  return (
    <Card testID={testID}>
      <View style={styles.titleRow}>
        <Text variant="heading" style={styles.flex}>
          Entraîne-toi
        </Text>
        <Text variant="meta" accessibilityLabel={`Question ${index + 1} sur ${total}`} accessibilityLiveRegion="polite" testID={`${testID}-position`}>
          {index + 1}/{total}
        </Text>
      </View>
      <Text variant="meta">Les questions qu’on te posera sûrement. Réponds à voix haute, puis retourne la carte.</Text>

      <Pressable accessible={false} onPress={flip} testID={`${testID}-card`}>
        <Animated.View
          style={[
            styles.card,
            { backgroundColor: flipped ? colors.surface2 : colors.accentSoft, borderColor: colors.line, transform: [{ perspective: 800 }, { rotateY }] },
          ]}
        >
          {flipped ? (
            <View style={styles.back}>
              <Text eyebrow>Piste</Text>
              <Text variant="body" testID={`${testID}-hint`}>
                {card.hint}
              </Text>
              <Text eyebrow>Exemple</Text>
              <Text variant="body" tone="muted" style={styles.example}>
                {card.example}
              </Text>
            </View>
          ) : (
            <View style={styles.front}>
              <Text eyebrow>Question {index + 1}</Text>
              <Text variant="title" testID={`${testID}-question`}>
                {card.question}
              </Text>
            </View>
          )}
        </Animated.View>
      </Pressable>

      <Button
        label={flipped ? 'Revoir la question' : 'Voir une piste'}
        icon={RotateCcw}
        variant="secondary"
        onPress={flip}
        block
        accessibilityHint={flipped ? 'Retourne la carte côté question.' : 'Retourne la carte : piste de réponse et exemple.'}
        testID={`${testID}-flip`}
      />
      <View style={styles.nav}>
        <IconButton icon={ChevronLeft} variant="filled" accessibilityLabel="Question précédente" disabled={index === 0} onPress={() => go(-1)} testID={`${testID}-previous`} />
        <Text variant="meta" align="center" style={styles.flex}>
          {flipped ? 'Adapte l’exemple à ton parcours.' : 'Prends ton temps.'}
        </Text>
        <IconButton icon={ChevronRight} variant="filled" accessibilityLabel="Question suivante" disabled={index === total - 1} onPress={() => go(1)} testID={`${testID}-next`} />
      </View>
    </Card>
  )
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  flex: { flex: 1 },
  card: { borderRadius: radii.card, borderWidth: 1, padding: space[5], minHeight: 180, justifyContent: 'center', backfaceVisibility: 'hidden' },
  front: { gap: space[3] },
  back: { gap: space[2] },
  example: { fontStyle: 'italic' },
  nav: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
})
