/**
 * « Ma semaine » : envois de la semaine (lundi → dimanche), objectif réglable, message
 * encourageant. Pas de rouge, pas de « en retard » : on montre ce qui est fait.
 */
import Minus from 'lucide-react-native/icons/minus'
import Plus from 'lucide-react-native/icons/plus'
import { StyleSheet, View } from 'react-native'
import { radii, space, useTheme } from '@/theme'
import { Card, IconButton, Text } from '@/ui'
import { formatDay, weekBounds } from './dates'
import { WEEKLY_GOAL } from './store'
import { goalLabel, sentLabel, weekMessage, weekProgress } from './week'

export type WeekCardProps = {
  count: number
  goal: number
  now: Date
  onChangeGoal: (goal: number) => void
}

export function WeekCard({ count, goal, now, onChangeGoal }: WeekCardProps) {
  const { colors } = useTheme()
  const progress = weekProgress(count, goal)
  const { start, end } = weekBounds(now)
  return (
    <Card testID="suivi-week">
      <View style={styles.titleRow}>
        <Text variant="heading">Ma semaine</Text>
        <Text variant="meta">
          {formatDay(start, now)} – {formatDay(end, now)}
        </Text>
      </View>
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={`${sentLabel(count)}. ${goalLabel(goal)}.`}
        accessibilityValue={{ min: 0, max: goal, now: Math.min(count, goal) }}
        style={styles.progressBlock}
      >
        <Text variant="title" style={styles.count}>
          {count}
          <Text variant="heading" tone="muted">
            {' '}
            / {goal}
          </Text>
        </Text>
        <View style={[styles.track, { backgroundColor: colors.surface2 }]}>
          <View style={[styles.fill, { width: `${Math.round(progress * 100)}%`, backgroundColor: progress >= 1 ? colors.success : colors.accent }]} />
        </View>
        <Text variant="meta" tone="ink">
          {sentLabel(count)}
        </Text>
      </View>
      <Text variant="body" accessibilityLiveRegion="polite">
        {weekMessage(count, goal)}
      </Text>
      <View style={styles.goalRow}>
        <Text variant="bodyStrong" style={styles.goalText}>
          {goalLabel(goal)}
        </Text>
        <IconButton
          icon={Minus}
          variant="filled"
          accessibilityLabel="Baisser l’objectif"
          disabled={goal <= WEEKLY_GOAL.min}
          onPress={() => onChangeGoal(goal - 1)}
          testID="suivi-goal-minus"
        />
        <IconButton
          icon={Plus}
          variant="filled"
          accessibilityLabel="Augmenter l’objectif"
          disabled={goal >= WEEKLY_GOAL.max}
          onPress={() => onChangeGoal(goal + 1)}
          testID="suivi-goal-plus"
        />
      </View>
    </Card>
  )
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', flexWrap: 'wrap', gap: space[2] },
  progressBlock: { gap: space[2] },
  count: { fontVariant: ['tabular-nums'] },
  track: { height: 10, borderRadius: radii.pill, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radii.pill },
  goalRow: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  goalText: { flex: 1 },
})
