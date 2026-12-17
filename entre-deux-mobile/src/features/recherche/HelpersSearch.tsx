/**
 * Écran « Qui peut m'aider ? » : choix d'un sujet (pastilles, choix unique), ville facultative,
 * puis les membres qui proposent un coup de pouce, comme /amis/entraide du site.
 * Propriétaire : COMMU (v1.1).
 */
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import HandHeart from 'lucide-react-native/icons/hand-heart'
import MapPin from 'lucide-react-native/icons/map-pin'
import PenLine from 'lucide-react-native/icons/pen-line'
import SearchX from 'lucide-react-native/icons/search-x'
import { useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native'
import { useAuth } from '@/lib/auth'
import { HELP_TOPICS, HELP_TOPIC_LABELS, formatHelpTopics, type HelpTopic, type HelperResult } from '@/shared/profiles/types'
import { MIN_TOUCH, radii, space, useTheme } from '@/theme'
import { Avatar, Chip, EmptyState, Screen, Text, TextField } from '@/ui'
import { describeError } from '../posts/errors'
import { helperKeys, searchHelpers } from './helpers'
import { normalizeSearchQuery } from './search'
import { useDebouncedValue } from './useDebouncedValue'

function HelperRow({ helper }: { helper: HelperResult }) {
  const router = useRouter()
  const { colors } = useTheme()
  const details = [helper.job_search, helper.city].filter(Boolean).join(' · ')
  const topics = formatHelpTopics(helper.help_topics)
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${helper.display_name}, @${helper.username}${details ? `, ${details}` : ''}. Peut aider pour : ${topics}`}
      accessibilityHint="Ouvre son profil"
      onPress={() => router.push({ pathname: '/u/[username]', params: { username: helper.username } })}
      style={({ pressed }) => [styles.row, pressed ? { backgroundColor: colors.surface2 } : null]}
      testID={`helper-${helper.username}`}
    >
      <Avatar uri={helper.avatar_url} name={helper.display_name} seed={helper.username} size={48} />
      <View style={styles.rowText}>
        <Text variant="bodyStrong" numberOfLines={1}>
          {helper.display_name}
        </Text>
        <Text variant="meta" numberOfLines={1}>
          @{helper.username}
          {details ? ` · ${details}` : ''}
        </Text>
        <Text variant="meta" tone="accent" numberOfLines={2}>
          Peut aider pour : {topics}
        </Text>
      </View>
    </Pressable>
  )
}

export function HelpersSearch({ initialTopic = null, initialCity = '' }: { initialTopic?: HelpTopic | null; initialCity?: string }) {
  const router = useRouter()
  const { colors } = useTheme()
  const { user } = useAuth()
  const viewerId = user?.id ?? ''
  const [topic, setTopic] = useState<HelpTopic | null>(initialTopic)
  const [cityInput, setCityInput] = useState(initialCity)
  const city = normalizeSearchQuery(useDebouncedValue(cityInput))

  const results = useQuery({
    queryKey: helperKeys.search(topic ?? 'cv', city),
    queryFn: () => searchHelpers(topic ?? 'cv', city, viewerId),
    enabled: topic !== null && viewerId !== '',
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  })

  let body
  if (topic === null) {
    body = <EmptyState icon={HandHeart} title="Choisis un sujet" message="CV, entretien, démarches… Tu verras qui peut te filer un coup de main." testID="helpers-hint" />
  } else if (results.isPending) {
    body = <ActivityIndicator color={colors.muted} accessibilityLabel="Recherche…" style={styles.pad} />
  } else if (results.isError && !results.data) {
    body = <EmptyState title="La recherche n’a pas marché" message={describeError(results.error)} action={{ label: 'Réessayer', onPress: () => void results.refetch(), variant: 'secondary' }} />
  } else if ((results.data ?? []).length === 0) {
    body = (
      <EmptyState
        icon={SearchX}
        title={city ? `Personne pour l’instant à « ${city} »` : 'Personne pour l’instant sur ce sujet'}
        message="Pose ta question dans le fil : quelqu’un saura sûrement t’aider."
        action={{ label: 'Poser ma question', icon: PenLine, onPress: () => router.navigate({ pathname: '/poster', params: { category: 'discut' } }) }}
        testID="helpers-empty"
      />
    )
  } else {
    const list = results.data ?? []
    body = (
      <View accessibilityLiveRegion="polite" testID="helpers-results">
        <Text variant="meta" style={styles.count}>
          {list.length} {list.length > 1 ? 'personnes peuvent' : 'personne peut'} t’aider pour « {HELP_TOPIC_LABELS[topic]} »
          {city ? ` à « ${city} »` : ''}
        </Text>
        {list.map((helper) => (
          <HelperRow key={helper.id} helper={helper} />
        ))}
      </View>
    )
  }

  return (
    <Screen title="Qui peut m’aider ?" largeTitle={false} contentStyle={styles.content} testID="screen-entraide">
      <Text tone="muted">Des membres proposent un coup de pouce. Choisis un sujet, et ta ville si tu veux.</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel="Sujet" style={styles.chips}>
        {HELP_TOPICS.map((value) => (
          <Chip
            key={value}
            role="radio"
            label={HELP_TOPIC_LABELS[value]}
            selected={topic === value}
            tone="accent"
            onPress={() => setTopic(value)}
            testID={`helpers-topic-${value}`}
          />
        ))}
      </View>
      {topic !== null ? (
        <TextField
          label="Ta ville"
          optional
          icon={MapPin}
          value={cityInput}
          onChangeText={setCityInput}
          placeholder="Lyon"
          maxLength={50}
          autoComplete="off"
          textContentType="addressCity"
          returnKeyType="search"
          status={results.isFetching && !results.isPending ? 'Recherche…' : undefined}
        />
      ) : null}
      {body}
    </Screen>
  )
}

const styles = StyleSheet.create({
  content: { gap: space[4], paddingBottom: space[10] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  pad: { paddingVertical: space[6] },
  count: { marginBottom: space[1] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3], minHeight: MIN_TOUCH + 12, paddingVertical: space[2], borderRadius: radii.field },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
})
