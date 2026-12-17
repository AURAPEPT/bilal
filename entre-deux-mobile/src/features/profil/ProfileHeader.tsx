/**
 * En-tête d'un profil : avatar squircle, nom, pseudo, situation, bio, « cherche dans… », ville,
 * date d'arrivée, « Coups de pouce » (v1.1). Comme ProfileHeader du site (src/app/(app)/u/[username]/page.tsx).
 * Propriétaire : MOBILE-FIL.
 */
import type { LucideIcon } from 'lucide-react-native'
import Briefcase from 'lucide-react-native/icons/briefcase'
import CalendarDays from 'lucide-react-native/icons/calendar-days'
import MapPin from 'lucide-react-native/icons/map-pin'
import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import { PROFILE_STATUS_LABELS, type ProfileView } from '@/shared/profiles/types'
import { space, useTheme } from '@/theme'
import { Avatar, Badge, Text } from '@/ui'
import { formatMonthYear } from '../posts/format'
import { HelpTopics } from './HelpTopics'

function Fact({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: string }) {
  const { colors } = useTheme()
  return (
    <View style={styles.fact} accessible accessibilityLabel={`${label} ${children}`}>
      <Icon color={colors.muted} size={16} aria-hidden />
      <Text variant="meta" style={styles.factText}>
        {children}
      </Text>
    </View>
  )
}

export function ProfileHeader({ profile, actions }: { profile: ProfileView; actions?: ReactNode }) {
  const joined = new Date(profile.joined_at)
  return (
    <View style={styles.root} testID="profile-header">
      <View style={styles.identity}>
        <Avatar uri={profile.avatar_url} name={profile.display_name} seed={profile.username} size={88} decorative={false} />
        <View style={styles.names}>
          <Text variant="title">{profile.display_name}</Text>
          <Text variant="meta" numberOfLines={1}>
            @{profile.username}
          </Text>
          <Badge label={PROFILE_STATUS_LABELS[profile.status]} tone="accent" style={styles.badge} />
        </View>
      </View>

      {profile.bio ? (
        <Text selectable style={styles.bio}>
          {profile.bio}
        </Text>
      ) : null}

      <View style={styles.facts}>
        {profile.job_search ? (
          <Fact icon={Briefcase} label="Cherche dans :">
            {`Cherche dans : ${profile.job_search}`}
          </Fact>
        ) : null}
        {profile.city ? (
          <Fact icon={MapPin} label="Ville :">
            {profile.city}
          </Fact>
        ) : null}
        {!Number.isNaN(joined.getTime()) ? (
          <Fact icon={CalendarDays} label="">
            {`Membre depuis ${formatMonthYear(joined)}`}
          </Fact>
        ) : null}
      </View>

      <HelpTopics topics={profile.help_topics} isMe={profile.is_me} />

      {actions ? <View style={styles.actions}>{actions}</View> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  root: { gap: space[4], paddingTop: space[2] },
  identity: { flexDirection: 'row', alignItems: 'center', gap: space[4] },
  names: { flex: 1, minWidth: 0, gap: 2 },
  badge: { marginTop: space[1] },
  bio: { fontSize: 16, lineHeight: 24 },
  facts: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space[4], rowGap: space[2] },
  fact: { flexDirection: 'row', alignItems: 'center', gap: space[1] + 2, maxWidth: '100%' },
  factText: { flexShrink: 1 },
  actions: { marginTop: space[1] },
})
