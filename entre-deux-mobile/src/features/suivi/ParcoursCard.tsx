/**
 * « Mon parcours » : candidatures envoyées, entretiens obtenus, réponses reçues, série de
 * semaines à l'objectif. Calculé sur le téléphone (stats.ts) ; messages bienveillants, jamais de
 * reproche (une semaine à zéro n'est pas un échec).
 */
import { useMemo } from 'react'
import { StyleSheet, View } from 'react-native'
import { radii, space, useTheme } from '@/theme'
import { Card, Text } from '@/ui'
import { parcoursMessage, parcoursStats, responsesMessage, weeksLabel, type ParcoursStats } from './stats'
import type { SuiviData } from './store'

export type ParcoursTile = { id: string; value: string; label: string; accessibilityLabel: string }

/** Tuiles affichées (valeur, libellé, phrase lue par VoiceOver). */
export function parcoursTiles(stats: ParcoursStats): ParcoursTile[] {
  const sentLabel = stats.sent > 1 ? 'candidatures envoyées' : 'candidature envoyée'
  const interviewLabel = stats.interviews > 1 ? 'entretiens obtenus' : 'entretien obtenu'
  return [
    { id: 'sent', value: String(stats.sent), label: sentLabel, accessibilityLabel: `${stats.sent} ${sentLabel}` },
    { id: 'interviews', value: String(stats.interviews), label: interviewLabel, accessibilityLabel: `${stats.interviews} ${interviewLabel}` },
    {
      id: 'responses',
      value: `${stats.responses}/${stats.sent}`,
      label: 'réponses reçues',
      accessibilityLabel: `${stats.responses} ${stats.responses > 1 ? 'réponses reçues' : 'réponse reçue'} sur ${stats.sent} ${stats.sent > 1 ? 'candidatures envoyées' : 'candidature envoyée'}`,
    },
    {
      id: 'streak',
      value: weeksLabel(stats.currentStreak),
      label: 'série actuelle',
      accessibilityLabel: `Série actuelle : ${weeksLabel(stats.currentStreak)} à ton objectif`,
    },
    {
      id: 'best',
      value: weeksLabel(stats.bestStreak),
      label: 'meilleure série',
      accessibilityLabel: `Meilleure série : ${weeksLabel(stats.bestStreak)} à ton objectif`,
    },
  ]
}

export function ParcoursCard({ data, now }: { data: SuiviData; now: Date }) {
  const { colors } = useTheme()
  const stats = useMemo(() => parcoursStats(data, now), [data, now])
  const responses = responsesMessage(stats)
  return (
    <Card testID="suivi-parcours">
      <Text variant="heading">Mon parcours</Text>
      <View style={styles.tiles}>
        {parcoursTiles(stats).map((tile) => (
          <View key={tile.id} accessible accessibilityLabel={tile.accessibilityLabel} style={[styles.tile, { backgroundColor: colors.surface2 }]} testID={`parcours-${tile.id}`}>
            <Text variant="heading" style={styles.value}>
              {tile.value}
            </Text>
            <Text variant="meta">{tile.label}</Text>
          </View>
        ))}
      </View>
      <Text variant="body">{parcoursMessage(stats)}</Text>
      {responses ? <Text variant="meta" tone="ink">{responses}</Text> : null}
      <Text variant="micro" tone="muted">
        Une série, ce sont des semaines d’affilée où tu atteins ton objectif ({data.weeklyGoal} par semaine). Calculé sur ce téléphone, rien n’est partagé.
      </Text>
    </Card>
  )
}

const styles = StyleSheet.create({
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  tile: { flexGrow: 1, flexBasis: '45%', borderRadius: radii.field, padding: space[3], gap: 2 },
  value: { fontVariant: ['tabular-nums'] },
})
