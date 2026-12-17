/**
 * Petite célébration quand une candidature passe à « Embauché·e ! » : confettis (coupés si
 * « Réduire les animations » est actif), retour haptique de succès, et proposition facultative
 * de partager un tip dans le fil (contrat FIL : `/poster?category=tip&body=…`).
 *
 * À la fin de la célébration (« Plus tard » ou fermeture), demande d'avis App Store
 * `maybeAskForReview('hired')` (contrat CROISSANCE : décide seule, ne lève jamais). Pas de
 * demande si la personne part écrire un tip : on ne l'interrompt pas pendant qu'elle écrit
 * (COMMU demande l'avis après un premier post publié).
 */
import { useRouter } from 'expo-router'
import PartyPopper from 'lucide-react-native/icons/party-popper'
import { useEffect, useState } from 'react'
import { AccessibilityInfo, Animated, Easing, Modal, StyleSheet, View, useWindowDimensions } from 'react-native'
import { maybeAskForReview } from '@/features/croissance/review'
import { hapticSuccess } from '@/features/taff/haptics'
import { brand, radii, space, useReduceMotion, useTheme } from '@/theme'
import { Button, Sticker, Text } from '@/ui'

const CONFETTI_COLORS = [brand.coral, brand.sun, brand.mint, brand.sky, brand.lilac, brand.rose, brand.tangerine] as const
const CONFETTI_COUNT = 18

/** Texte prérempli du tip (modifiable dans Poster ; l'entreprise n'est pas citée par défaut). */
export function hiredTipBody(title: string): string {
  const job = title.trim().slice(0, 80)
  return job
    ? `Bonne nouvelle : je viens d’être embauché·e (${job}) ! Mon tip pour celles et ceux qui cherchent : `
    : 'Bonne nouvelle : je viens d’être embauché·e ! Mon tip pour celles et ceux qui cherchent : '
}

function Confetti() {
  const { width, height } = useWindowDimensions()
  const [pieces] = useState(() =>
    Array.from({ length: CONFETTI_COUNT }, (_, index) => ({
      progress: new Animated.Value(0),
      left: ((index * 37) % 100) / 100,
      delay: (index % 6) * 90,
      size: 8 + (index % 3) * 4,
      color: CONFETTI_COLORS[index % CONFETTI_COLORS.length],
      turns: index % 2 === 0 ? 1 : -1,
    })),
  )
  useEffect(() => {
    const animation = Animated.parallel(
      pieces.map((piece) =>
        Animated.timing(piece.progress, { toValue: 1, duration: 1800, delay: piece.delay, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      ),
    )
    animation.start()
    return () => animation.stop()
  }, [pieces])

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {pieces.map((piece, index) => (
        <Animated.View
          key={index}
          style={{
            position: 'absolute',
            top: -20,
            left: piece.left * (width - 20),
            width: piece.size,
            height: piece.size * 1.4,
            borderRadius: 3,
            backgroundColor: piece.color,
            opacity: piece.progress.interpolate({ inputRange: [0, 0.8, 1], outputRange: [1, 1, 0] }),
            transform: [
              { translateY: piece.progress.interpolate({ inputRange: [0, 1], outputRange: [0, height * 0.7] }) },
              { rotate: piece.progress.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${piece.turns * 540}deg`] }) },
            ],
          }}
        />
      ))}
    </View>
  )
}

export type CelebrationProps = {
  /** Poste décroché (repris dans le tip proposé). */
  jobTitle: string
  onClose: () => void
}

/** Ferme la célébration, puis tente la demande d'avis (fin d'un moment heureux). */
export function finishCelebration(onClose: () => void): void {
  onClose()
  void maybeAskForReview('hired')
}

/** Contenu de la célébration (dans une feuille ou en surimpression). */
export function CelebrationContent({ jobTitle, onClose }: CelebrationProps) {
  const router = useRouter()
  const reduceMotion = useReduceMotion()
  const { colors, shadows } = useTheme()

  useEffect(() => {
    hapticSuccess()
    AccessibilityInfo.announceForAccessibility('Embauché·e ! Félicitations.')
  }, [])

  const shareTip = () => {
    onClose()
    router.navigate({ pathname: '/poster', params: { category: 'tip', body: hiredTipBody(jobTitle) } })
  }

  const finish = () => finishCelebration(onClose)

  return (
    <View style={styles.wrapper} testID="celebration">
      {reduceMotion ? null : <Confetti />}
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.line, boxShadow: shadows.pop }]} accessibilityViewIsModal>
        <View style={[styles.icon, { backgroundColor: colors.accentSoft }]}>
          <PartyPopper color={colors.accentText} size={32} aria-hidden />
        </View>
        <Sticker label="Embauché·e !" color="mint" tilt={-4} style={styles.center} />
        <Text variant="title" align="center">
          Félicitations !
        </Text>
        <Text variant="body" tone="muted" align="center">
          Tu l’as fait. Savoure ce moment, tu l’as bien mérité.
        </Text>
        <Text variant="meta" align="center">
          Ce qui t’a aidé·e peut aider quelqu’un d’autre : tu veux partager un tip dans le fil ?
        </Text>
        <Button label="Partager un tip" onPress={shareTip} block testID="celebration-share-tip" />
        <Button label="Plus tard" variant="ghost" onPress={finish} block testID="celebration-later" />
      </View>
    </View>
  )
}

/** Célébration en surimpression (changement de statut depuis la liste). */
export function CelebrationModal({ visible, ...props }: CelebrationProps & { visible: boolean }) {
  const { colors } = useTheme()
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => finishCelebration(props.onClose)} statusBarTranslucent>
      <View style={[styles.backdrop, { backgroundColor: colors.overlay }]}>{visible ? <CelebrationContent {...props} /> : null}</View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'center', padding: space[4] },
  wrapper: { flex: 1, justifyContent: 'center' },
  card: { borderRadius: radii.card, borderWidth: 1, padding: space[6], gap: space[3], alignItems: 'stretch' },
  icon: { alignSelf: 'center', width: 64, height: 64, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  center: { alignSelf: 'center' },
})
