/**
 * Carte d'une offre : badge de contrat, titre, employeur, ville, salaire, date, nombre
 * d'intéressé·es, « Je suis intéressé·e », favori, menu (appui long ou « … »).
 * Comme OfferCard du site (src/components/taff/offer-card.tsx), version liste.
 */
import { useRouter } from 'expo-router'
import Building2 from 'lucide-react-native/icons/building-2'
import Ellipsis from 'lucide-react-native/icons/ellipsis'
import MapPin from 'lucide-react-native/icons/map-pin'
import Star from 'lucide-react-native/icons/star'
import Wallet from 'lucide-react-native/icons/wallet'
import type { LucideIcon } from 'lucide-react-native'
import { memo } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { RelativeTime } from '@/features/posts/RelativeTime'
import { CONTRACT_LABELS } from '@/shared/labels'
import { offerEmployerLabel } from '@/shared/offers/rules'
import type { OfferView } from '@/shared/offers/types'
import { MIN_TOUCH, radii, space, useTheme } from '@/theme'
import { Card, ContractBadge, IconButton, Text } from '@/ui'
import { InterestButton } from './InterestButton'

export type OfferCardProps = {
  offer: OfferView
  favorite: boolean
  onToggleFavorite: (offer: OfferView) => void
  onOpenMenu: (offer: OfferView) => void
}

export function MetaLine({ icon: Icon, label, children, strong = false }: { icon: LucideIcon; label: string; children: string; strong?: boolean }) {
  const { colors } = useTheme()
  return (
    <View style={styles.metaLine} accessible accessibilityLabel={`${label} : ${children}`}>
      <Icon color={colors.muted} size={16} aria-hidden />
      <Text variant="meta" tone={strong ? 'ink' : 'muted'} style={styles.shrink}>
        {children}
      </Text>
    </View>
  )
}

/** Libellé lu par VoiceOver pour la carte. */
export function offerCardLabel(offer: Pick<OfferView, 'title' | 'contract' | 'company' | 'city' | 'is_mine'>): string {
  return [offer.title, CONTRACT_LABELS[offer.contract], offer.company, offer.city, offer.is_mine ? 'ton offre' : null].filter(Boolean).join(', ')
}

function OfferCardBase({ offer, favorite, onToggleFavorite, onOpenMenu }: OfferCardProps) {
  const router = useRouter()
  const { colors } = useTheme()
  const employer = offerEmployerLabel(offer.company, offer.contract)
  const open = () => router.push({ pathname: '/taff/[id]', params: { id: offer.id } })

  return (
    <Card padded={false} testID={`offer-${offer.id}`}>
      <Pressable
        onPress={open}
        onLongPress={() => onOpenMenu(offer)}
        delayLongPress={350}
        accessibilityRole="button"
        accessibilityLabel={offerCardLabel(offer)}
        accessibilityHint="Ouvre l’offre. Appui long : options."
        style={({ pressed }) => [styles.main, pressed ? { backgroundColor: colors.surface2 } : null]}
      >
        <View style={styles.badges}>
          <ContractBadge contract={offer.contract} />
          {offer.is_mine ? (
            <Text eyebrow accessibilityElementsHidden>
              Ton offre
            </Text>
          ) : null}
        </View>
        <Text variant="heading" accessibilityRole="none">
          {offer.title}
        </Text>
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
        <View style={styles.dateRow}>
          <Text variant="meta">Publiée </Text>
          <RelativeTime date={offer.created_at} />
        </View>
      </Pressable>

      <View style={[styles.footer, { borderTopColor: colors.line }]}>
        <View style={styles.shrink}>
          <InterestButton offer={offer} />
        </View>
        <View style={styles.actions}>
          <Pressable
            onPress={() => onToggleFavorite(offer)}
            accessibilityRole="togglebutton"
            accessibilityLabel="Favori"
            accessibilityHint="Garde l’offre sur ton téléphone."
            accessibilityState={{ checked: favorite }}
            testID={`offer-favorite-${offer.id}`}
            hitSlop={4}
            style={({ pressed }) => [styles.iconButton, pressed ? { backgroundColor: colors.surface2 } : null]}
          >
            <Star color={favorite ? colors.accentText : colors.muted} fill={favorite ? colors.accentText : 'transparent'} size={22} aria-hidden />
          </Pressable>
          <IconButton icon={Ellipsis} accessibilityLabel={`Options de l’offre ${offer.title}`} onPress={() => onOpenMenu(offer)} testID={`offer-menu-${offer.id}`} />
        </View>
      </View>
    </Card>
  )
}

export const OfferCard = memo(OfferCardBase)

const styles = StyleSheet.create({
  main: { padding: space[4], gap: space[2] },
  badges: { flexDirection: 'row', alignItems: 'center', gap: space[2], flexWrap: 'wrap' },
  meta: { gap: space[1] },
  metaLine: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  dateRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space[2],
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space[3],
    paddingVertical: space[2],
  },
  actions: { flexDirection: 'row', alignItems: 'center' },
  iconButton: { width: MIN_TOUCH, height: MIN_TOUCH, borderRadius: radii.pill, alignItems: 'center', justifyContent: 'center' },
  shrink: { flexShrink: 1 },
})
