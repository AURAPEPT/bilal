/**
 * Segment « Offres » de l'onglet Taff : liste paginée (curseur), recherche par mot et par ville
 * (délai pendant la frappe), filtre par contrat, tri, « Mes favoris » (sur le téléphone),
 * tirer pour rafraîchir. Comme /taff du site.
 *
 * Le FlatList est le premier élément de l'écran : le grand titre d'iOS se réduit au défilement.
 */
import { useRouter } from 'expo-router'
import BriefcaseBusiness from 'lucide-react-native/icons/briefcase-business'
import CloudOff from 'lucide-react-native/icons/cloud-off'
import MapPin from 'lucide-react-native/icons/map-pin'
import Plus from 'lucide-react-native/icons/plus'
import Search from 'lucide-react-native/icons/search'
import SearchX from 'lucide-react-native/icons/search-x'
import Star from 'lucide-react-native/icons/star'
import { useCallback, useMemo, useState, type ReactElement } from 'react'
import { ActivityIndicator, FlatList, RefreshControl, ScrollView, StyleSheet, View } from 'react-native'
import { humanizeError } from '@/shared/errors'
import { Constants } from '@/shared/database.types'
import { CONTRACT_LABELS, type ContractType } from '@/shared/labels'
import type { OfferSort, OfferView } from '@/shared/offers/types'
import { space, useTheme } from '@/theme'
import { Button, Card, Chip, EmptyState, Skeleton, Text, TextField } from '@/ui'
import { CONTRACT_COLOR } from '@/theme'
import { useFavorites, type FavoriteOffer } from './favorites'
import { useFavoriteOffers, useOffersList } from './hooks'
import { SafetyNotice } from './Notices'
import { OfferCard } from './OfferCard'
import { CITY_MAX, SEARCH_MAX, hasActiveFilters, matchesFilters, normalizeFilters } from './search'
import { useDebouncedValue } from './useDebouncedValue'
import { useOfferActions } from './useOfferActions'

type Row = { kind: 'offer'; offer: OfferView } | { kind: 'gone'; favorite: FavoriteOffer }

export function OffersSegment({ header }: { header: ReactElement }) {
  const router = useRouter()
  const { colors } = useTheme()
  const [q, setQ] = useState('')
  const [city, setCity] = useState('')
  const [contract, setContract] = useState<ContractType | null>(null)
  const [sort, setSort] = useState<OfferSort>('recent')
  const [favoritesOnly, setFavoritesOnly] = useState(false)
  const [refreshing, setRefreshing] = useState(false)

  const debouncedQ = useDebouncedValue(q)
  const debouncedCity = useDebouncedValue(city)
  const filters = useMemo(
    () => normalizeFilters({ contract, q: debouncedQ, city: debouncedCity, sort }),
    [contract, debouncedQ, debouncedCity, sort],
  )

  const favorites = useFavorites()
  const favoriteIds = useMemo(() => favorites.items.map((item) => item.id), [favorites.items])
  const actions = useOfferActions()

  const list = useOffersList(filters, !favoritesOnly)
  const favoriteQuery = useFavoriteOffers(favoriteIds, favoritesOnly)

  const rows = useMemo<Row[]>(() => {
    if (!favoritesOnly) return (list.data?.pages ?? []).flatMap((page) => page.offers.map((offer) => ({ kind: 'offer' as const, offer })))
    const fetched = new Map((favoriteQuery.data ?? []).map((offer) => [offer.id, offer]))
    const result: Row[] = []
    for (const item of favorites.items) {
      const offer = fetched.get(item.id)
      if (offer) {
        if (matchesFilters(offer, filters)) result.push({ kind: 'offer', offer })
      } else if (favoriteQuery.isSuccess && matchesFilters({ ...item, title: item.title }, filters)) {
        result.push({ kind: 'gone', favorite: item })
      }
    }
    return result
  }, [favoritesOnly, list.data, favoriteQuery.data, favoriteQuery.isSuccess, favorites.items, filters])

  const active = favoritesOnly ? favoriteQuery : list
  const loading = favoritesOnly ? favoriteIds.length > 0 && favoriteQuery.isPending : list.isPending
  const filtered = hasActiveFilters(filters)

  const onRefresh = useCallback(async () => {
    setRefreshing(true)
    try {
      await active.refetch()
    } finally {
      setRefreshing(false)
    }
  }, [active])

  const clearFilters = () => {
    setQ('')
    setCity('')
    setContract(null)
  }

  const renderItem = useCallback(
    ({ item }: { item: Row }) =>
      item.kind === 'offer' ? (
        <OfferCard offer={item.offer} favorite={favorites.isFavorite(item.offer.id)} onToggleFavorite={actions.toggleFavorite} onOpenMenu={actions.openMenu} />
      ) : (
        <GoneFavorite favorite={item.favorite} onRemove={() => void favorites.remove(item.favorite.id)} />
      ),
    [actions.openMenu, actions.toggleFavorite, favorites],
  )

  const listHeader = (
    <View style={styles.header}>
      {header}
      <SafetyNotice />
      <Button label="Publier un bon plan" icon={Plus} variant="secondary" onPress={() => router.push('/taff/nouveau')} testID="offers-publish" />
      <View role="search" style={styles.search}>
        <TextField
          label="Poste ou entreprise"
          icon={Search}
          value={q}
          onChangeText={setQ}
          maxLength={SEARCH_MAX}
          placeholder="Ex. cariste, boulangerie"
          returnKeyType="search"
          autoCorrect={false}
          clearButtonMode="while-editing"
          testID="offers-search"
        />
        <TextField
          label="Ville"
          icon={MapPin}
          value={city}
          onChangeText={setCity}
          maxLength={CITY_MAX}
          placeholder="Ex. Lyon"
          returnKeyType="search"
          autoComplete="postal-address-locality"
          textContentType="addressCity"
          clearButtonMode="while-editing"
          testID="offers-city"
        />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} accessibilityLabel="Filtres des offres">
        <Chip
          label="Mes favoris"
          icon={Star}
          tone="accent"
          selected={favoritesOnly}
          onPress={() => setFavoritesOnly((value) => !value)}
          accessibilityHint="Affiche les offres gardées sur ton téléphone"
          testID="offers-favorites"
        />
        <Chip label="Tous les contrats" selected={contract === null} onPress={() => setContract(null)} testID="offers-contract-all" />
        {Constants.public.Enums.contract_type.map((value) => (
          <Chip
            key={value}
            label={CONTRACT_LABELS[value]}
            tone={CONTRACT_COLOR[value]}
            selected={contract === value}
            onPress={() => setContract(contract === value ? null : value)}
            testID={`offers-contract-${value}`}
          />
        ))}
      </ScrollView>
      {!favoritesOnly ? (
        <View style={styles.sortRow} accessibilityLabel="Ordre des offres">
          <Text variant="meta">Trier :</Text>
          <Chip label="Plus récentes" selected={sort === 'recent'} onPress={() => setSort('recent')} />
          <Chip label="Expirent bientôt" selected={sort === 'expiration'} onPress={() => setSort('expiration')} />
        </View>
      ) : null}
    </View>
  )

  let empty: ReactElement
  if (loading) {
    empty = (
      <View style={styles.list} accessibilityLabel="Chargement des offres" accessible>
        {[0, 1, 2].map((index) => (
          <Card key={index}>
            <Skeleton width={90} height={20} radius="pill" />
            <Skeleton width="80%" height={22} />
            <Skeleton width="55%" />
          </Card>
        ))}
      </View>
    )
  } else if (active.isError) {
    empty = (
      <EmptyState
        icon={CloudOff}
        title="Impossible de charger les offres"
        message={humanizeError(active.error)}
        action={{ label: 'Réessayer', onPress: () => void active.refetch(), variant: 'secondary' }}
      />
    )
  } else if (favoritesOnly && favoriteIds.length === 0) {
    empty = (
      <EmptyState
        icon={Star}
        title="Pas encore de favori"
        message="Touche l’étoile d’une offre pour la retrouver ici. Tes favoris restent sur ton téléphone."
        testID="offers-favorites-empty"
      />
    )
  } else if (filtered) {
    empty = (
      <EmptyState
        icon={SearchX}
        title="Aucun bon plan avec ces filtres"
        message="Élargis ta recherche ou repasse plus tard : de nouvelles offres arrivent souvent."
        action={{ label: 'Effacer les filtres', onPress: clearFilters, variant: 'secondary' }}
      />
    )
  } else {
    empty = (
      <EmptyState
        icon={BriefcaseBusiness}
        title="Pas encore de bon plan"
        message="Tu as repéré une offre sérieuse ? Partage-la : elle peut changer la semaine de quelqu’un."
        action={{ label: 'Publier un bon plan', icon: Plus, onPress: () => router.push('/taff/nouveau') }}
      />
    )
  }

  const footer = favoritesOnly ? null : list.isFetchingNextPage ? (
    <ActivityIndicator style={styles.footer} color={colors.muted} accessibilityLabel="Chargement de la suite" />
  ) : list.isFetchNextPageError ? (
    <View style={styles.footer}>
      <Text variant="meta" tone="danger" align="center" accessibilityLiveRegion="polite">
        {humanizeError(list.error)}
      </Text>
      <Button label="Réessayer" variant="secondary" onPress={() => void list.fetchNextPage()} style={styles.center} />
    </View>
  ) : rows.length > 0 && !list.hasNextPage ? (
    <Text variant="meta" align="center" style={styles.footer}>
      C’est tout pour l’instant. De nouveaux bons plans arrivent souvent.
    </Text>
  ) : null

  return (
    <FlatList
      data={rows}
      keyExtractor={(row) => (row.kind === 'offer' ? row.offer.id : `gone-${row.favorite.id}`)}
      renderItem={renderItem}
      ListHeaderComponent={listHeader}
      ListEmptyComponent={empty}
      ListFooterComponent={footer}
      ItemSeparatorComponent={Separator}
      onEndReached={() => {
        if (!favoritesOnly && list.hasNextPage && !list.isFetchingNextPage && !list.isFetchNextPageError) void list.fetchNextPage()
      }}
      onEndReachedThreshold={0.6}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.muted} />}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      automaticallyAdjustKeyboardInsets
      style={{ backgroundColor: colors.bg }}
      contentContainerStyle={styles.content}
      testID="offers-list"
    />
  )
}

function Separator() {
  return <View style={styles.separator} />
}

/** Favori dont l'offre a expiré, a été supprimée ou n'est plus visible. */
function GoneFavorite({ favorite, onRemove }: { favorite: FavoriteOffer; onRemove: () => void }) {
  return (
    <Card variant="flat">
      <Text variant="bodyStrong" tone="muted">
        {favorite.title}
      </Text>
      <Text variant="meta">Cette offre n’est plus disponible : elle a expiré ou a été retirée.</Text>
      <Button label="Retirer des favoris" variant="ghost" size="sm" onPress={onRemove} />
    </Card>
  )
}

const styles = StyleSheet.create({
  content: { padding: space[4], paddingBottom: space[10], flexGrow: 1 },
  header: { gap: space[4], marginBottom: space[4] },
  search: { gap: space[3] },
  chips: { gap: space[2], paddingRight: space[4] },
  sortRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space[2] },
  list: { gap: space[4] },
  separator: { height: space[4] },
  footer: { paddingVertical: space[6], gap: space[3] },
  center: { alignSelf: 'center' },
})
