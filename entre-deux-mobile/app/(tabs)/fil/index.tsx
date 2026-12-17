// Propriétaire : MOBILE-FIL
/**
 * Fil : posts des membres (RPC `feed_page`, pagination par curseur), filtre par catégorie,
 * « Astuce du jour », tirer pour rafraîchir, recherche (posts, membres, groupes) dans la barre de
 * recherche NATIVE de l'en-tête (`Stack.SearchBar` d'Expo Router 58, `headerSearchBarOptions`).
 * Garde <TabHeaderActions /> (cloche + Mon espace) ; le premier élément défilant est la liste
 * (grand titre qui se réduit).
 * v1.1 (CROISSANCE) : carte « Premiers pas » en tête de liste (src/features/croissance) et
 * enregistrement de la première ouverture (règles de la demande d'avis, review.ts).
 */
import { Stack, useRouter } from 'expo-router'
import { useEffect, useMemo, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { TabHeaderActions } from '@/features/coquille/TabHeaderActions'
import { FirstStepsCard } from '@/features/croissance/FirstStepsCard'
import { recordFirstOpen } from '@/features/croissance/review'
import { CategoryFilter } from '@/features/fil/CategoryFilter'
import { FeedEmpty } from '@/features/fil/FeedEmpty'
import { pickTipOfTheDay } from '@/features/fil/tipOfTheDay'
import { flattenPages } from '@/features/posts/cache'
import type { PostScope } from '@/features/posts/keys'
import { PostList } from '@/features/posts/PostList'
import { SuspensionNotice } from '@/features/posts/SuspensionNotice'
import { usePostPages } from '@/features/posts/usePostPages'
import { useNow } from '@/features/posts/useNow'
import { SearchResults } from '@/features/recherche/SearchResults'
import { useDebouncedValue } from '@/features/recherche/useDebouncedValue'
import { useAuth } from '@/lib/auth'
import type { PostCategory } from '@/shared/posts/types'
import { space, useTheme } from '@/theme'

export default function FilTab() {
  const router = useRouter()
  const { colors } = useTheme()
  const { profile, isSuspended } = useAuth()
  const [category, setCategory] = useState<PostCategory | undefined>(undefined)
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebouncedValue(search.trim())
  const searching = search.trim().length > 0

  const scope = useMemo<PostScope>(() => (category ? { kind: 'feed', category } : { kind: 'feed' }), [category])
  const pages = usePostPages(scope)
  const now = useNow()
  const tipId = useMemo(() => pickTipOfTheDay(flattenPages(pages.data), now), [pages.data, now])

  // Première ouverture enregistrée sur l'appareil (aucune demande d'avis avant 3 jours).
  useEffect(() => {
    void recordFirstOpen()
  }, [])

  const header = (
    <View style={styles.header}>
      {isSuspended && profile?.suspended_until ? <SuspensionNotice until={profile.suspended_until} /> : null}
      <FirstStepsCard />
      <CategoryFilter
        value={category}
        onChange={setCategory}
        tipOfTheDayId={tipId}
        onOpenTip={(id) => router.push({ pathname: '/post/[id]', params: { id } })}
      />
    </View>
  )

  return (
    <>
      <TabHeaderActions />
      <Stack.SearchBar
        placeholder="Posts, membres, groupes"
        autoCapitalize="none"
        hideWhenScrolling={false}
        obscureBackground={false}
        cancelButtonText="Annuler"
        tintColor={colors.accentText}
        onChangeText={(event) => setSearch(event.nativeEvent.text)}
        onCancelButtonPress={() => setSearch('')}
        onClose={() => setSearch('')}
      />
      {searching ? (
        <SearchResults query={debouncedSearch} />
      ) : (
        <PostList scope={scope} header={header} empty={<FeedEmpty category={category} />} testID="fil-list" />
      )}
    </>
  )
}

const styles = StyleSheet.create({
  header: { gap: space[4] },
})
