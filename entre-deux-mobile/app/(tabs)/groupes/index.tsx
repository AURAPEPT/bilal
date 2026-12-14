// Propriétaire : MOBILE-SOCIAL
/**
 * Groupes : « Mes groupes » (membre ou demande envoyée) et « Découvrir » (groupes publics les plus
 * suivis, recherche par nom), comme /groupes du site. Bouton « Créer un groupe ».
 * Garde <TabHeaderActions /> (cloche + Mon espace) et le défilement en premier enfant.
 * v1.1 (CROISSANCE) : « Inviter des potes » dans les états vides (aucun groupe, rien à découvrir).
 */
import { Stack, useRouter } from 'expo-router'
import Compass from 'lucide-react-native/icons/compass'
import Plus from 'lucide-react-native/icons/plus'
import Search from 'lucide-react-native/icons/search'
import UsersRound from 'lucide-react-native/icons/users-round'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Platform, RefreshControl, StyleSheet, View } from 'react-native'
import { TabHeaderActions } from '@/features/coquille/TabHeaderActions'
import { InviteFriendsButton } from '@/features/croissance/InviteFriendsButton'
import type { Community } from '@/features/groupes/api'
import { useDiscoverCommunities, useMyCommunities } from '@/features/groupes/hooks'
import { GroupRow } from '@/features/groupes/ui'
import { normalizeSearch } from '@/features/messages/format'
import { HeaderActions } from '@/features/messages/ui/HeaderActions'
import { humanizeError } from '@/shared/errors'
import { space } from '@/theme'
import { Button, Card, Divider, EmptyState, Screen, Skeleton, Text, TextField, useToast } from '@/ui'

function RowsSkeleton({ label }: { label: string }) {
  return (
    <View accessible accessibilityLabel={label}>
      <Card padded style={styles.skeleton}>
      {[0, 1, 2].map((i) => (
        <View key={i} style={styles.skeletonRow}>
          <Skeleton width={48} height={48} radius={16} />
          <View style={styles.skeletonTexts}>
            <Skeleton width="50%" height={16} />
            <Skeleton width="80%" height={14} />
          </View>
        </View>
      ))}
      </Card>
    </View>
  )
}

function GroupList({ items, onOpen }: { items: Community[]; onOpen: (community: Community) => void }) {
  return (
    <Card padded={false} style={styles.list}>
      {items.map((community, index) => (
        <View key={community.id}>
          {index > 0 ? <Divider inset={space[4] + 48 + space[3]} /> : null}
          <GroupRow community={community} onPress={onOpen} />
        </View>
      ))}
    </Card>
  )
}

function Section({ title, children, status }: { title: string; children: ReactNode; status?: string }) {
  return (
    <View style={styles.section}>
      <Text variant="heading">{title}</Text>
      {status ? (
        <Text variant="meta" accessibilityLiveRegion="polite">
          {status}
        </Text>
      ) : null}
      {children}
    </View>
  )
}

export default function GroupesTab() {
  const router = useRouter()
  const toast = useToast()
  const [input, setInput] = useState('')
  const [query, setQuery] = useState('')
  const [pulling, setPulling] = useState(false)

  // Recherche lancée 300 ms après la dernière frappe.
  useEffect(() => {
    const timer = setTimeout(() => setQuery(input.trim().slice(0, 60)), 300)
    return () => clearTimeout(timer)
  }, [input])

  const mine = useMyCommunities()
  const discover = useDiscoverCommunities(query)

  const myGroups = useMemo(() => {
    const list = mine.data ?? []
    if (!query) return list
    const needle = normalizeSearch(query)
    return list.filter((c) => normalizeSearch(c.name).includes(needle))
  }, [mine.data, query])

  // Sans recherche, « Découvrir » ne repropose pas les groupes dont on fait déjà partie.
  const discovered = useMemo(() => {
    const list = discover.data ?? []
    return query ? list : list.filter((c) => c.my_status === null)
  }, [discover.data, query])

  const open = useCallback((community: Community) => router.push({ pathname: '/groupes/[slug]', params: { slug: community.slug } }), [router])
  const create = useCallback(() => router.push('/groupes/nouveau'), [router])

  const onRefresh = useCallback(async () => {
    setPulling(true)
    const [a, b] = await Promise.all([mine.refetch(), discover.refetch()])
    setPulling(false)
    const failed = a.isError ? a.error : b.isError ? b.error : null
    if (failed) toast.show({ message: humanizeError(failed), tone: 'danger' })
  }, [discover, mine, toast])

  const clearSearch = () => {
    setInput('')
    setQuery('')
  }

  let mineContent: ReactNode
  if (mine.isPending) mineContent = <RowsSkeleton label="Chargement de tes groupes" />
  else if (mine.isError)
    mineContent = (
      <EmptyState
        icon={UsersRound}
        title="Tes groupes n’ont pas pu s’afficher"
        message={humanizeError(mine.error)}
        action={{ label: 'Réessayer', onPress: () => void mine.refetch() }}
      />
    )
  else if (myGroups.length > 0) mineContent = <GroupList items={myGroups} onOpen={open} />
  else if (!query)
    mineContent = (
      <View style={styles.emptyWithInvite}>
        <EmptyState
          icon={UsersRound}
          title="Tu n’as rejoint aucun groupe"
          message="Les groupes réunissent des gens qui cherchent la même chose que toi. Tu peux aussi y faire venir tes potes."
        />
        <InviteFriendsButton variant="secondary" testID="invite-friends-mine" />
      </View>
    )

  let discoverContent: ReactNode
  if (discover.isPending) discoverContent = <RowsSkeleton label="Chargement des groupes à découvrir" />
  else if (discover.isError)
    discoverContent = (
      <EmptyState
        icon={Compass}
        title="Les groupes n’ont pas pu s’afficher"
        message={humanizeError(discover.error)}
        action={{ label: 'Réessayer', onPress: () => void discover.refetch() }}
      />
    )
  else if (discovered.length > 0) discoverContent = <GroupList items={discovered} onOpen={open} />
  else if (query)
    discoverContent = (
      <EmptyState
        icon={Search}
        title={`Aucun résultat pour « ${query} »`}
        message="Vérifie l’orthographe ou essaie un mot plus large."
        action={{ label: 'Effacer la recherche', variant: 'ghost', onPress: clearSearch }}
      />
    )
  else
    discoverContent = (
      <View style={styles.emptyWithInvite}>
        <EmptyState
          icon={Compass}
          title="Rien de nouveau à découvrir"
          message="Lance un groupe sur ce qui t’occupe en ce moment : ça prend une minute."
          action={{ label: 'Créer un groupe', icon: Plus, onPress: create }}
        />
        <InviteFriendsButton variant="ghost" testID="invite-friends-discover" />
      </View>
    )

  const status =
    query && discover.isSuccess
      ? discovered.length === 0
        ? undefined
        : `${discovered.length} groupe${discovered.length > 1 ? 's' : ''} public${discovered.length > 1 ? 's' : ''} pour « ${query} »`
      : undefined

  return (
    <>
      <TabHeaderActions />
      <HeaderActions
        placement="left"
        actions={[{ key: 'creer', label: 'Créer un groupe', sf: 'plus', icon: Plus, onPress: create }]}
      />
      {Platform.OS === 'ios' ? (
        <Stack.Screen
          options={{
            headerSearchBarOptions: {
              placeholder: 'Alternance, BTP, Lyon…',
              onChangeText: (event) => setInput(event.nativeEvent.text),
              onCancelButtonPress: clearSearch,
              hideWhenScrolling: true,
            },
          }}
        />
      ) : null}
      <Screen refreshControl={<RefreshControl refreshing={pulling} onRefresh={onRefresh} />} contentStyle={styles.content} testID="groupes-screen">
        <Text variant="meta">Retrouve des gens qui cherchent la même chose que toi.</Text>
        {Platform.OS !== 'ios' ? (
          <TextField
            label="Chercher un groupe"
            icon={Search}
            value={input}
            onChangeText={setInput}
            placeholder="Alternance, BTP, Lyon…"
            maxLength={60}
            autoCorrect={false}
            returnKeyType="search"
          />
        ) : null}
        {mineContent ? <Section title="Mes groupes">{mineContent}</Section> : null}
        <Section title={query ? 'Groupes publics' : 'Découvrir'} status={status}>
          {discoverContent}
        </Section>
        {!query ? <Button label="Créer un groupe" icon={Plus} variant="secondary" onPress={create} block /> : null}
      </Screen>
    </>
  )
}

const styles = StyleSheet.create({
  content: { gap: space[6], paddingBottom: space[8] },
  section: { gap: space[3] },
  list: { overflow: 'hidden' },
  skeleton: { gap: space[4] },
  skeletonRow: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  skeletonTexts: { flex: 1, gap: space[2] },
  emptyWithInvite: { alignItems: 'center', paddingBottom: space[4] },
})
