/**
 * Date relative en français, mise à jour toute seule (« il y a 5 minutes », « 3 h »).
 * VoiceOver lit toujours la version longue.
 * Propriétaire : MOBILE-FIL.
 */
import { Text, type TextProps } from '@/ui'
import { formatRelative } from './format'
import { useNow } from './useNow'

export type RelativeTimeProps = Omit<TextProps, 'children' | 'variant'> & {
  date: string
  /** `long` (défaut) : « il y a 5 minutes » ; `compact` : « 5 min » (lu en version longue). */
  mode?: 'long' | 'compact'
}

export function RelativeTime({ date, mode = 'long', ...rest }: RelativeTimeProps) {
  const now = useNow()
  const text = formatRelative(date, now, mode)
  const spoken = mode === 'compact' ? formatRelative(date, now, 'long') : text
  return (
    <Text variant="meta" accessibilityLabel={spoken} {...rest}>
      {text}
    </Text>
  )
}
