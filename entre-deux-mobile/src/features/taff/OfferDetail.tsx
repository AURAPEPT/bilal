/**
 * Détail d'une offre (/taff/[id]) : tout le contenu, « Je suis intéressé·e », lien externe
 * (https:// seulement, navigateur intégré), « Je postule, je le suis » (crée la candidature dans
 * Mon suivi), favori, partage, signaler ou supprimer. Comme /taff/[id] du site.
 */
import { useQueryClient } from '@tanstack/react-query'
import { Stack, useRouter } from 'expo-router'
import Building2 from 'lucide-react-native/icons/building-2'
import CalendarClock from 'lucide-react-native/icons/calendar-clock'
import ClipboardCheck from 'lucide-react-native/icons/clipboard-check'
import ClipboardPlus from 'lucide-react-native/icons/clipboard-plus'
import CloudOff from 'lucide-react-native/icons/cloud-off'
import Ellipsis from 'lucide-react-native/icons/ellipsis'
import ExternalLink from 'lucide-react-native/icons/external-link'
import MapPin from 'lucide-react-native/icons/map-pin'
import Phone from 'lucide-react-native/icons/phone'
import SearchX from 'lucide-react-native/icons/search-x'
import Share2 from 'lucide-react-native/icons/share-2'
import Star from 'lucide-react-native/icons/star'
import Wallet from 'lucide-react-native/icons/wallet'
import { useState } from 'react'
import { Pressable, RefreshControl, StyleSheet, View } from 'react-native'
import { findByOffer } from '@/features/suivi/store'
import { useSuivi } from '@/features/suivi/useSuivi'
import { formatShortDate } from '@/features/posts/format'
import { MemberText } from '@/features/posts/MemberText'
import { useNow } from '@/features/posts/useNow'
import { openExternal } from '@/lib/links'
import { humanizeError } from '@/shared/errors'
import { offerEmployerLabel, offerExpiryText } from '@/shared/offers/rules'
import type { OfferView } from '@/shared/offers/types'
import { radii, space, useTheme } from '@/theme'
import { Button, Card, ContractBadge, EmptyState, IconButton, Screen, Skeleton, Text } from '@/ui'
import { expiresSoon } from './format'
import { useOffer } from './hooks'
import { InterestButton } from './InterestButton'
import { offerKeys } from './keys'
import { SafetyNotice } from './Notices'
import { MetaLine } from './OfferCard'
import { useOfferActions } from './useOfferActions'

/** Paramètres de « Je postule, je le suis » (pré-remplissage de la candidature). */
export function applicationParamsFromOffer(offer: Pick<OfferView, 'id' | 'title' | 'company' | 'contract' | 'url'>) {
  return {
    offerId: offer.id,
    title: offer.title,
    company: offer.company ?? '',
    contract: offer.contract,
    url: offer.url ?? '',
  }
}

export function OfferDetailScreen({ offerId }: { offerId: string }) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const query = useOffer(offerId)
  const [refreshing, setRefreshing] = useState(false)

  const refresh = async () => {
    setRefreshing(true)
    try {
      await queryClient.invalidateQueries({ queryKey: offerKeys.detail(offerId) })
    } finally {
      setRefreshing(false)
    }
  }

  if (query.data) {
    return (
      <Screen title="Offre" largeTitle={false} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />} testID="offer-detail">
        <OfferDetailContent offer={query.data} onDeleted={() => router.back()} />
      </Screen>
    )
  }

  if (query.isPending) {
    return (
      <Screen title="Offre" largeTitle={false}>
        <Card>
          <View accessible accessibilityLabel="Chargement de l’offre">
            <Skeleton width={90} height={22} radius="pill" />
          </View>
          <Skeleton width="85%" height={28} />
          <Skeleton width="60%" />
          <Skeleton height={120} />
        </Card>
      </Screen>
    )
  }

  if (query.isError) {
    return (
      <Screen title="Offre" largeTitle={false}>
        <EmptyState
          icon={CloudOff}
          title="Impossible de charger l’offre"
          message={humanizeError(query.error)}
          action={{ label: 'Réessayer', onPress: () => void query.refetch(), variant: 'secondary' }}
        />
      </Screen>
    )
  }

  return (
    <Screen title="Offre introuvable" largeTitle={false}>
      <EmptyState
        icon={SearchX}
        title="Cette offre n’existe pas (ou plus)"
        message="Elle a peut-être expiré ou été supprimée. D’autres bons plans t’attendent."
        action={{ label: 'Voir les bons plans', onPress: () => router.navigate('/taff') }}
        testID="offer-not-found"
      />
    </Screen>
  )
}

function OfferDetailContent({ offer, onDeleted }: { offer: OfferView; onDeleted: () => void }) {
  const router = useRouter()
  const { colors } = useTheme()
  const now = useNow()
  const actions = useOfferActions()
  const suivi = useSuivi()
  const tracked = findByOffer(suivi.data, offer.id)
  const favorite = actions.isFavorite(offer.id)
  const employer = offerEmployerLabel(offer.company, offer.contract)
  const soon = expiresSoon(offer.expires_at, now)
  const author = offer.author

  const openMenu = () => actions.openMenu(offer, { onDeleted })
  const track = () => {
    if (tracked) router.push({ pathname: '/taff/candidature', params: { id: tracked.id } })
    else router.push({ pathname: '/taff/candidature', params: applicationParamsFromOffer(offer) })
  }

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () => <IconButton icon={Ellipsis} accessibilityLabel="Options de l’offre" onPress={openMenu} testID="offer-detail-menu" />,
        }}
      />
      <Card>
        <View style={styles.badges}>
          <ContractBadge contract={offer.contract} />
          {offer.is_mine ? <Text eyebrow>Ton offre</Text> : null}
        </View>
        <Text variant="title">{offer.title}</Text>
        <View style={styles.meta}>
          {employer ? (
            <MetaLine icon={Building2} label={offer.contract === 'interim' ? 'Agence d’intérim' : 'Employeur'}>
              {employer}
            </MetaLine>
          ) : null}
          {offer.city ? (
            <MetaLine icon={MapPin} label="Ville">
              {offer.city}
            </MetaLine>
          ) : null}
          {offer.salary ? (
            <MetaLine icon={Wallet} label="Salaire" strong>
              {offer.salary}
            </MetaLine>
          ) : null}
        </View>

        {offer.description ? <MemberText text={offer.description} style={styles.description} /> : null}

        {offer.contact ? (
          <View style={[styles.contact, { backgroundColor: colors.surface2 }]}>
            <Phone color={colors.muted} size={16} aria-hidden />
            <Text variant="meta" tone="ink" style={styles.flex}>
              <Text variant="meta" tone="ink" style={styles.bold}>
                Comment postuler :{' '}
              </Text>
              <MemberText text={offer.contact} variant="meta" tone="ink" />
            </Text>
          </View>
        ) : null}

        <View style={styles.dates}>
          <View style={styles.line}>
            <CalendarClock color={colors.muted} size={16} aria-hidden />
            <Text variant="meta" style={styles.flex}>
              Publiée le {formatShortDate(new Date(offer.created_at), now)}
              {author ? (
                <>
                  {' · par '}
                  <Text
                    variant="meta"
                    tone="ink"
                    accessibilityRole="link"
                    onPress={() => router.push({ pathname: '/u/[username]', params: { username: author.username } })}
                    style={styles.bold}
                  >
                    {author.display_name}
                  </Text>
                </>
              ) : null}
            </Text>
          </View>
          <Text variant="meta" tone={soon ? 'warning' : 'muted'} style={soon ? styles.bold : null}>
            {offerExpiryText(formatShortDate(new Date(offer.expires_at), now))}
          </Text>
        </View>

        <View style={[styles.footer, { borderTopColor: colors.line }]}>
          <InterestButton offer={offer} />
        </View>

        {offer.url && offer.url_domain ? (
          <Pressable
            onPress={() => void openExternal(offer.url ?? '')}
            accessibilityRole="link"
            accessibilityLabel={`Voir sur ${offer.url_domain}`}
            accessibilityHint="Site externe, ouvert dans le navigateur intégré"
            style={({ pressed }) => [styles.external, { backgroundColor: pressed ? colors.accentSoft : 'transparent', borderColor: colors.line }]}
            testID="offer-external-link"
          >
            <Text variant="bodyStrong" tone="accent">
              Voir sur {offer.url_domain}
            </Text>
            <ExternalLink color={colors.accentText} size={18} aria-hidden />
          </Pressable>
        ) : null}
      </Card>

      <Button
        label={tracked ? 'Dans ton suivi : voir la candidature' : 'Je postule, je le suis'}
        icon={tracked ? ClipboardCheck : ClipboardPlus}
        variant={tracked ? 'secondary' : 'primary'}
        accessibilityHint={tracked ? undefined : 'Ajoute cette offre à Mon suivi, avec l’entreprise, le poste et le lien.'}
        onPress={track}
        block
        testID="offer-track"
      />
      <View style={styles.row}>
        <Button
          label={favorite ? 'Dans tes favoris' : 'Favori'}
          icon={Star}
          variant="secondary"
          onPress={() => void actions.toggleFavorite(offer)}
          style={styles.flex}
          testID="offer-detail-favorite"
        />
        <Button label="Partager" icon={Share2} variant="secondary" onPress={() => void actions.share(offer)} style={styles.flex} />
      </View>

      <SafetyNotice onReport={offer.is_mine ? undefined : () => actions.report(offer)} />
    </>
  )
}

const styles = StyleSheet.create({
  badges: { flexDirection: 'row', alignItems: 'center', gap: space[2], flexWrap: 'wrap' },
  meta: { gap: space[1] },
  description: { marginTop: space[1] },
  contact: { flexDirection: 'row', alignItems: 'flex-start', gap: space[2], borderRadius: radii.field, padding: space[3] },
  dates: { gap: space[1] },
  line: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space[3] },
  external: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space[2],
    borderRadius: radii.pill,
    borderWidth: 1,
    paddingHorizontal: space[4],
  },
  row: { flexDirection: 'row', gap: space[3] },
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
})
