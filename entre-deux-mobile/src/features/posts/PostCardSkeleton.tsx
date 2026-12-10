/**
 * Squelette d'une carte de post pendant le chargement (pulsation coupée avec « Réduire les
 * animations », masqué pour VoiceOver : le chargement est annoncé par un texte).
 * Propriétaire : MOBILE-FIL.
 */
import { StyleSheet, View } from 'react-native'
import { space } from '@/theme'
import { Card, Skeleton, Text } from '@/ui'

export function PostCardSkeleton() {
  return (
    <Card>
      <View style={styles.row}>
        <Skeleton width={44} height={44} radius={15} />
        <View style={styles.lines}>
          <Skeleton width="55%" height={14} />
          <Skeleton width="30%" height={12} />
        </View>
      </View>
      <Skeleton width={72} height={20} radius="pill" />
      <Skeleton width="100%" height={14} />
      <Skeleton width="85%" height={14} />
      <Skeleton width="60%" height={14} />
    </Card>
  )
}

/** Plusieurs squelettes + annonce « Chargement… » pour VoiceOver. */
export function PostListSkeleton({ count = 3, label = 'Chargement des posts…' }: { count?: number; label?: string }) {
  return (
    <View style={styles.list} testID="post-list-skeleton">
      <Text variant="meta" accessibilityLiveRegion="polite" style={styles.hidden}>
        {label}
      </Text>
      {Array.from({ length: count }, (_, index) => (
        <PostCardSkeleton key={index} />
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  lines: { flex: 1, gap: space[2] },
  list: { gap: space[4] },
  hidden: { position: 'absolute', width: 1, height: 1, opacity: 0 },
})
