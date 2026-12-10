/**
 * Bandeau « compte suspendu » (fil, Poster), textes du site (src/app/(app)/fil/page.tsx).
 * Propriétaire : MOBILE-FIL.
 */
import { StyleSheet, View } from 'react-native'
import { radii, space, useTheme } from '@/theme'
import { Text } from '@/ui'
import { formatShortDate } from './format'

/** Convention du site : suspension définitive = année 9999 (src/lib/moderation/dates.ts du site). */
export function isPermanentSuspension(until: string): boolean {
  const date = new Date(until)
  return !Number.isNaN(date.getTime()) && date.getUTCFullYear() >= 9999
}

export function suspensionMessage(until: string, now: number = Date.now()): string {
  const head = isPermanentSuspension(until)
    ? 'Ton compte est suspendu définitivement : tu ne peux plus publier.'
    : `Ton compte est suspendu jusqu’au ${formatShortDate(new Date(until), now)} : tu ne peux pas publier pour l’instant.`
  return `${head} Tu peux toujours lire la décision dans l’espace Modération et télécharger tes données.`
}

export function SuspensionNotice({ until }: { until: string }) {
  const { colors } = useTheme()
  return (
    <View style={[styles.box, { backgroundColor: colors.warningSoft, borderColor: colors.line }]} accessibilityRole="summary" testID="suspension-notice">
      <Text variant="bodyStrong" tone="warning">
        {suspensionMessage(until)}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  box: { borderRadius: radii.card, borderWidth: 1, paddingHorizontal: space[4], paddingVertical: space[3] },
})
