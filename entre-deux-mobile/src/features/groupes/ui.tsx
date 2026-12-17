// Propriétaire : MOBILE-SOCIAL
/** Éléments d'affichage des groupes : badges, ligne de liste, bandeau d'information. */
import type { LucideIcon } from 'lucide-react-native'
import ChevronRight from 'lucide-react-native/icons/chevron-right'
import Clock from 'lucide-react-native/icons/clock'
import Globe from 'lucide-react-native/icons/globe'
import Lock from 'lucide-react-native/icons/lock'
import { memo } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { ROLE_LABELS, VISIBILITY_HINTS, VISIBILITY_LABELS, membersLabel, type CommunitySummary, type CommunityVisibility } from '@/shared/communities/types'
import { MIN_TOUCH, radii, space, useTheme } from '@/theme'
import { Avatar, Badge, Text } from '@/ui'
import type { Community } from './api'

export function VisibilityBadge({ visibility }: { visibility: CommunitySummary['visibility'] }) {
  return <Badge label={VISIBILITY_LABELS[visibility]} tone={visibility === 'private' ? 'warning' : 'neutral'} icon={visibility === 'private' ? Lock : Globe} />
}

/** Ma situation : rôle (membre actif) ou demande envoyée. */
export function MembershipBadge({ community }: { community: Pick<CommunitySummary, 'my_status' | 'my_role'> }) {
  if (community.my_status === 'pending') return <Badge label="Demande envoyée" tone="neutral" icon={Clock} />
  if (community.my_status === 'active' && community.my_role) {
    return <Badge label={ROLE_LABELS[community.my_role]} tone={community.my_role === 'member' ? 'success' : 'accent'} />
  }
  return null
}

export function membershipText(community: Pick<CommunitySummary, 'my_status' | 'my_role'>): string | null {
  if (community.my_status === 'pending') return 'demande envoyée'
  if (community.my_status === 'active' && community.my_role) return ROLE_LABELS[community.my_role].toLowerCase()
  return null
}

export type GroupRowProps = { community: Community; onPress: (community: Community) => void }

export const GroupRow = memo(function GroupRow({ community, onPress }: GroupRowProps) {
  const { colors } = useTheme()
  const label = [community.name, VISIBILITY_LABELS[community.visibility], membersLabel(community.member_count), membershipText(community)]
    .filter(Boolean)
    .join(', ')
  return (
    <Pressable
      onPress={() => onPress(community)}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Ouvre le groupe."
      testID={`group-${community.slug}`}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surface2 }]}
    >
      <Avatar path={community.avatar_path} name={community.name} seed={community.slug} size={48} />
      <View style={styles.texts}>
        <Text variant="bodyStrong" numberOfLines={1}>
          {community.name}
        </Text>
        {community.description ? (
          <Text variant="meta" numberOfLines={2}>
            {community.description}
          </Text>
        ) : null}
        <View style={styles.badges}>
          <VisibilityBadge visibility={community.visibility} />
          <Text variant="meta">{membersLabel(community.member_count)}</Text>
          <MembershipBadge community={community} />
        </View>
      </View>
      <ChevronRight color={colors.muted} size={20} aria-hidden />
    </Pressable>
  )
})

/** Bandeau discret (icône + phrase), comme les encarts `bg-surface-2` du site. */
export function Notice({ icon: Icon, children }: { icon: LucideIcon; children: string }) {
  const { colors } = useTheme()
  return (
    <View style={[styles.notice, { backgroundColor: colors.surface2 }]} accessible accessibilityRole="text">
      <Icon color={colors.muted} size={18} aria-hidden />
      <Text variant="meta" style={styles.noticeText}>
        {children}
      </Text>
    </View>
  )
}

const VISIBILITY_OPTIONS: { value: CommunityVisibility; icon: LucideIcon }[] = [
  { value: 'public', icon: Globe },
  { value: 'private', icon: Lock },
]

/** « Qui peut voir le groupe ? » : Public / Privé (cartes à choix unique). */
export function VisibilityChoice({ value, onChange, disabled }: { value: CommunityVisibility; onChange: (value: CommunityVisibility) => void; disabled?: boolean }) {
  const { colors } = useTheme()
  return (
    <View style={styles.choice} accessibilityRole="radiogroup" accessibilityLabel="Qui peut voir le groupe ?">
      <Text variant="bodyStrong">Qui peut voir le groupe ?</Text>
      {VISIBILITY_OPTIONS.map((option) => {
        const checked = value === option.value
        const Icon = option.icon
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            disabled={disabled}
            accessibilityRole="radio"
            accessibilityState={{ checked, disabled }}
            accessibilityLabel={VISIBILITY_LABELS[option.value]}
            accessibilityHint={VISIBILITY_HINTS[option.value]}
            testID={`visibility-${option.value}`}
            style={({ pressed }) => [
              styles.option,
              { borderColor: checked ? colors.ink : colors.lineStrong, backgroundColor: checked || pressed ? colors.surface2 : 'transparent' },
            ]}
          >
            <View style={[styles.radio, { borderColor: checked ? colors.accent : colors.lineStrong }]}>
              {checked ? <View style={[styles.radioDot, { backgroundColor: colors.accent }]} /> : null}
            </View>
            <View style={styles.optionTexts}>
              <View style={styles.optionTitle}>
                <Icon color={colors.ink} size={16} aria-hidden />
                <Text variant="bodyStrong">{VISIBILITY_LABELS[option.value]}</Text>
              </View>
              <Text variant="meta">{VISIBILITY_HINTS[option.value]}</Text>
            </View>
          </Pressable>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  choice: { gap: space[2] },
  option: { flexDirection: 'row', alignItems: 'flex-start', gap: space[3], borderWidth: 1.5, borderRadius: radii.field, padding: space[3], minHeight: MIN_TOUCH + 12 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
  optionTexts: { flex: 1, gap: 2 },
  optionTitle: { flexDirection: 'row', alignItems: 'center', gap: space[1] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3], paddingHorizontal: space[4], paddingVertical: space[3], minHeight: MIN_TOUCH + 20 },
  texts: { flex: 1, gap: 4 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space[2] },
  notice: { flexDirection: 'row', alignItems: 'center', gap: space[2], borderRadius: radii.card, paddingHorizontal: space[4], paddingVertical: space[3] },
  noticeText: { flex: 1 },
})
