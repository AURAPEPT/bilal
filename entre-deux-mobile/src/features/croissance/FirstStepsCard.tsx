/**
 * Carte « Premiers pas », en haut du fil : 5 étapes cochées au fur et à mesure, chacune ouvre
 * le bon écran. « Masquer » est mémorisé par compte. Quand tout est fait : un petit bravo (une
 * seule fois) avec un retour haptique léger, puis la carte disparaît.
 * Logique : ./firstSteps.ts ; données : ./useFirstSteps.ts. Propriétaire : CROISSANCE.
 *
 * Haptique : `Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)` (« A collision between
 * small, light user interface elements »), https://docs.expo.dev/versions/latest/sdk/haptics/
 * (SDK 58, lu le 11/12/2026). Sans effet sur le web ; une erreur est ignorée.
 */
import * as Haptics from 'expo-haptics'
import { useFocusEffect, useRouter } from 'expo-router'
import Check from 'lucide-react-native/icons/check'
import ChevronRight from 'lucide-react-native/icons/chevron-right'
import PartyPopper from 'lucide-react-native/icons/party-popper'
import { useCallback, useEffect, useState } from 'react'
import { Platform, Pressable, StyleSheet, View } from 'react-native'
import { MIN_TOUCH, radii, space, useTheme } from '@/theme'
import { Button, Card, Text } from '@/ui'
import { cardMode, encouragement, progressLabel, type FirstStep } from './firstSteps'
import { useFirstSteps } from './useFirstSteps'

function hapticLight(): void {
  if (Platform.OS === 'web') return
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined)
}

export function FirstStepsCard() {
  const router = useRouter()
  const { colors } = useTheme()
  const { ready, progress, prefs, savePrefs, refresh } = useFirstSteps()
  const mode = ready && progress ? cardMode(progress, prefs) : 'none'

  // Retour sur le fil (après avoir posté, rejoint un groupe…) : on relit les comptages.
  useFocusEffect(
    useCallback(() => {
      refresh()
    }, [refresh]),
  )

  // Le bravo reste affiché pendant cette visite, même une fois noté comme vu.
  const [bravoVisible, setBravoVisible] = useState(false)
  const [bravoClosed, setBravoClosed] = useState(false)
  if (mode === 'bravo' && !bravoVisible && !bravoClosed) setBravoVisible(true)

  useEffect(() => {
    if (mode === 'steps' && !prefs.sawIncomplete) savePrefs({ sawIncomplete: true })
  }, [mode, prefs.sawIncomplete, savePrefs])

  useEffect(() => {
    if (!bravoVisible || prefs.celebrated) return
    hapticLight()
    savePrefs({ celebrated: true })
  }, [bravoVisible, prefs.celebrated, savePrefs])

  if (bravoVisible) {
    return (
      <Card testID="first-steps-bravo">
        <View style={styles.bravoRow}>
          <View style={[styles.bravoIcon, { backgroundColor: colors.successSoft }]}>
            <PartyPopper color={colors.success} size={22} aria-hidden />
          </View>
          <View style={styles.fill}>
            <Text variant="heading">Bravo, tes premiers pas sont faits</Text>
            <Text tone="muted">Tu es bien installé·e. La suite, c’est avec les autres.</Text>
          </View>
        </View>
        <Button
          label="Fermer"
          variant="secondary"
          size="sm"
          onPress={() => {
            setBravoVisible(false)
            setBravoClosed(true)
          }}
          testID="first-steps-bravo-close"
        />
      </Card>
    )
  }

  if (mode !== 'steps' || !progress) return null

  const open = (step: FirstStep) => {
    if (step.tab) router.navigate(step.href)
    else router.push(step.href)
  }
  const summary = progressLabel(progress.done, progress.total)

  return (
    <Card testID="first-steps">
      <View style={styles.headerRow}>
        <View style={styles.fill}>
          <Text variant="heading">Tes premiers pas</Text>
          <Text tone="muted" variant="meta" testID="first-steps-summary">
            {summary}
          </Text>
        </View>
        <Button
          label="Masquer"
          variant="ghost"
          size="sm"
          accessibilityHint="Cache cette carte. Elle ne reviendra pas."
          onPress={() => savePrefs({ hidden: true })}
          testID="first-steps-hide"
        />
      </View>

      {/* Barre décorative : la progression est lue dans le texte au-dessus. */}
      <View style={[styles.track, { backgroundColor: colors.surface2 }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <View style={[styles.bar, { backgroundColor: colors.accent, width: `${(progress.done / progress.total) * 100}%` }]} />
      </View>

      <Text tone="muted">{encouragement(progress.done, progress.total)}</Text>

      <View>
        {progress.steps.map((step) => (
          <Pressable
            key={step.id}
            accessibilityRole="button"
            accessibilityLabel={`${step.label}, ${step.done ? 'fait' : 'à faire'}`}
            accessibilityHint={step.hint}
            onPress={() => open(step)}
            testID={`first-steps-${step.id}`}
            style={({ pressed }) => [styles.step, pressed && { backgroundColor: colors.surface2 }]}
          >
            <View
              style={[
                styles.check,
                step.done ? { backgroundColor: colors.success, borderColor: colors.success } : { borderColor: colors.lineStrong },
              ]}
            >
              {step.done ? <Check color={colors.surface} size={16} strokeWidth={3} aria-hidden /> : null}
            </View>
            <Text style={styles.fill} tone={step.done ? 'muted' : 'ink'} variant={step.done ? 'body' : 'bodyStrong'}>
              {step.label}
            </Text>
            <ChevronRight color={colors.muted} size={18} aria-hidden />
          </Pressable>
        ))}
      </View>
    </Card>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  headerRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space[2] },
  track: { height: 8, borderRadius: radii.sticker, overflow: 'hidden' },
  bar: { height: 8, borderRadius: radii.sticker },
  step: { flexDirection: 'row', alignItems: 'center', gap: space[3], minHeight: MIN_TOUCH, paddingVertical: space[2], borderRadius: 12 },
  check: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  bravoRow: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  bravoIcon: { width: 44, height: 44, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
})
