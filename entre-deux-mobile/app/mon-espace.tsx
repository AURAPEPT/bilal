// Propriétaire : MOBILE-SOCIAL
/**
 * « Mon espace » : feuille native ouverte par l'avatar de l'en-tête (profil, amis, paramètres,
 * modération, thème, déconnexion). Version de départ posée par le socle (fonctionnelle) ;
 * MOBILE-SOCIAL la fait évoluer (docs/FONCTIONNALITES.md §6).
 * v1.1 (CROISSANCE) : ligne « Inviter des potes » (feuille de partage d'iOS, src/features/croissance).
 */
import HeartHandshake from 'lucide-react-native/icons/heart-handshake'
import LogOut from 'lucide-react-native/icons/log-out'
import Settings from 'lucide-react-native/icons/settings'
import Share2 from 'lucide-react-native/icons/share-2'
import ShieldCheck from 'lucide-react-native/icons/shield-check'
import UserRound from 'lucide-react-native/icons/user-round'
import { useRouter, type Href } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { useFriendRequests } from '@/features/amis/api'
import { INVITE_HINT, INVITE_LABEL, useInviteFriends } from '@/features/croissance/InviteFriendsButton'
import { useAuth } from '@/lib/auth'
import { THEME_PREFERENCE_LABELS, radii, space, useTheme, type ThemePreference } from '@/theme'
import { Avatar, Badge, Card, Divider, ListItem, Screen, SegmentedControl, Text, confirm } from '@/ui'

const THEME_OPTIONS = (['auto', 'dark', 'light'] as const).map((value) => ({ value, label: THEME_PREFERENCE_LABELS[value] }))

export default function MonEspace() {
  const router = useRouter()
  const { profile, isSuspended, signOut } = useAuth()
  const { preference, setPreference } = useTheme()
  const [signingOut, setSigningOut] = useState(false)
  const requests = useFriendRequests()
  const received = requests.data?.received.length ?? 0
  const invite = useInviteFriends()

  // La feuille se ferme, puis l'écran visé s'ouvre sur la pile racine.
  const go = (href: Href) => {
    router.back()
    router.push(href)
  }

  const onSignOut = async () => {
    const ok = await confirm({
      title: 'Te déconnecter ?',
      message: 'Tu pourras te reconnecter à tout moment avec le même compte.',
      confirmLabel: 'Me déconnecter',
      destructive: true,
    })
    if (!ok) return
    setSigningOut(true)
    await signOut()
  }

  const name = profile?.display_name ?? ''
  const username = profile?.username ?? ''

  return (
    <Screen largeTitle={false} contentStyle={styles.content}>
      <View style={styles.identity}>
        <Avatar path={profile?.avatar_path} name={name || 'Toi'} seed={username} size={64} />
        <View style={styles.identityText}>
          <Text variant="heading" numberOfLines={2}>
            {name}
          </Text>
          {username ? <Text variant="meta">@{username}</Text> : null}
        </View>
      </View>

      {isSuspended ? (
        <Card variant="flat">
          <Text variant="bodyStrong" tone="warning">
            Ton compte est suspendu pour le moment.
          </Text>
          <Text variant="meta">Tu peux lire, mais pas publier, commenter ni écrire. Le détail est dans « Modération ».</Text>
        </Card>
      ) : null}

      <Card padded={false} style={styles.list}>
        <ListItem
          icon={UserRound}
          title="Mon profil"
          onPress={username ? () => go({ pathname: '/u/[username]', params: { username } }) : undefined}
        />
        <Divider inset={52} />
        <ListItem
          icon={HeartHandshake}
          title="Mes amis"
          subtitle={received > 0 ? `${received} demande${received > 1 ? 's' : ''} reçue${received > 1 ? 's' : ''}` : undefined}
          trailing={received > 0 ? <Badge label={String(received)} tone="accent" variant="solid" /> : undefined}
          onPress={() => go(received > 0 ? { pathname: '/amis', params: { onglet: 'recues' } } : '/amis')}
        />
        <Divider inset={52} />
        <ListItem
          icon={Share2}
          title={INVITE_LABEL}
          subtitle="Envoie le lien d’Entre-Deux à qui tu veux"
          trailing={null}
          accessibilityHint={INVITE_HINT}
          onPress={() => void invite()}
          testID="mon-espace-inviter"
        />
        <Divider inset={52} />
        <ListItem icon={Settings} title="Paramètres" onPress={() => go('/parametres')} />
        <Divider inset={52} />
        <ListItem icon={ShieldCheck} title="Modération" subtitle="Décisions qui concernent ton compte" onPress={() => go('/moderation')} />
      </Card>

      <View style={styles.group}>
        <Text variant="bodyStrong" accessibilityRole="header">
          Thème
        </Text>
        <SegmentedControl<ThemePreference>
          options={THEME_OPTIONS}
          value={preference}
          onChange={setPreference}
          accessibilityLabel="Thème de l’appli"
        />
      </View>

      <Card padded={false} style={styles.list}>
        <ListItem
          icon={LogOut}
          title={signingOut ? 'Déconnexion…' : 'Me déconnecter'}
          destructive
          trailing={null}
          onPress={signingOut ? undefined : () => void onSignOut()}
          testID="mon-espace-deconnexion"
        />
      </Card>
    </Screen>
  )
}

const styles = StyleSheet.create({
  content: { gap: space[5], paddingTop: space[6] },
  identity: { flexDirection: 'row', alignItems: 'center', gap: space[4] },
  identityText: { flex: 1, gap: 2 },
  list: { overflow: 'hidden', borderRadius: radii.card },
  group: { gap: space[2] },
})
