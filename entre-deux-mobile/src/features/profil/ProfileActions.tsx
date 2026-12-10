/**
 * Actions sur un profil, selon la relation (comme ProfileActions du site) :
 * - soi-même : « Modifier mon profil » (/parametres/profil, écran de SOCIAL) ;
 * - aucun lien : « Ajouter en ami » ; demande envoyée : « Demande envoyée » (annuler) ;
 *   demande reçue : « Accepter » / « Refuser » ; amis : « Message » + « Amis » (retirer, bloquer) ;
 * - menu « ⋯ » : signaler le profil, bloquer.
 * « Message » : `useStartConversation()` de SOCIAL (src/features/messages/startConversation.ts).
 * Propriétaire : MOBILE-FIL.
 */
import { useQueryClient } from '@tanstack/react-query'
import * as Haptics from 'expo-haptics'
import { useRouter } from 'expo-router'
import Check from 'lucide-react-native/icons/check'
import Clock from 'lucide-react-native/icons/clock'
import Ellipsis from 'lucide-react-native/icons/ellipsis'
import MessageCircle from 'lucide-react-native/icons/message-circle'
import Pencil from 'lucide-react-native/icons/pencil'
import UserPlus from 'lucide-react-native/icons/user-plus'
import Users from 'lucide-react-native/icons/users'
import X from 'lucide-react-native/icons/x'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { useAuth } from '@/lib/auth'
import { queryKeys } from '@/lib/query'
import type { FriendshipDetails, ProfileView } from '@/shared/profiles/types'
import { space } from '@/theme'
import { Button, IconButton, confirm, useActionSheet, useToast } from '@/ui'
import { useStartConversation } from '../messages/startConversation'
import { describeError } from '../posts/errors'
import { useBlockAction, useReportAction } from '../signalement/actions'
import { cancelFriendRequest, profileKeys, removeFriend, respondFriendRequest, sendFriendRequest } from './queries'

export type ProfileActionsProps = {
  profile: ProfileView
  relation: FriendshipDetails | null
  /** Après un blocage (le profil devient invisible : quitter l'écran). */
  onBlocked: () => void
}

export function ProfileActions({ profile, relation, onBlocked }: ProfileActionsProps) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const toast = useToast()
  const { user } = useAuth()
  const { showActionSheet } = useActionSheet()
  const report = useReportAction()
  const block = useBlockAction()
  const conversation = useStartConversation()
  const [pending, setPending] = useState<string | null>(null)
  const name = profile.display_name

  if (profile.is_me) {
    return (
      <Button
        label="Modifier mon profil"
        icon={Pencil}
        variant="secondary"
        onPress={() => router.push('/parametres/profil')}
        testID="profile-edit"
      />
    )
  }

  const viewerId = user?.id ?? ''
  const state = relation?.state ?? 'none'

  async function run(key: string, action: () => Promise<void>, success: string) {
    if (pending) return
    setPending(key)
    try {
      await action()
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {})
      toast.show({ message: success, tone: 'success' })
    } catch (error) {
      toast.show({ message: describeError(error), tone: 'danger' })
    } finally {
      setPending(null)
      void queryClient.invalidateQueries({ queryKey: profileKeys.relation(profile.id) })
      void queryClient.invalidateQueries({ queryKey: queryKeys.friends.all })
    }
  }

  const doBlock = () => {
    void block(profile.id, name).then((done) => {
      if (done) onBlocked()
    })
  }

  const openMore = () =>
    showActionSheet({
      title: name,
      actions: [
        { label: 'Signaler le profil', onPress: () => report({ type: 'profile', id: profile.id, label: `le profil de ${name}` }) },
        { label: `Bloquer ${name}`, destructive: true, onPress: doBlock },
      ],
    })

  const openFriendMenu = () =>
    showActionSheet({
      title: `${name} fait partie de tes amis`,
      actions: [
        {
          label: 'Retirer de mes amis',
          destructive: true,
          onPress: () => {
            void (async () => {
              const ok = await confirm({
                title: `Retirer ${name} de tes amis ?`,
                message: 'Cette personne ne sera pas prévenue. Vous pourrez redevenir ami·es plus tard.',
                confirmLabel: 'Retirer',
                destructive: true,
              })
              if (ok) await run('remove', () => removeFriend(viewerId, profile.id), `${name} ne fait plus partie de tes amis`)
            })()
          },
        },
        { label: `Bloquer ${name}`, destructive: true, onPress: doBlock },
      ],
    })

  return (
    <View style={styles.row} testID="profile-actions">
      {state === 'none' ? (
        <Button
          label="Ajouter en ami"
          icon={UserPlus}
          loading={pending === 'add'}
          onPress={() => void run('add', () => sendFriendRequest(viewerId, profile.id), 'Demande envoyée')}
          testID="profile-add-friend"
        />
      ) : null}

      {state === 'pending_sent' ? (
        <Button
          label="Demande envoyée"
          icon={Clock}
          variant="secondary"
          loading={pending === 'cancel'}
          accessibilityHint="Ouvre le choix pour annuler la demande"
          onPress={() =>
            showActionSheet({
              title: `Demande envoyée à ${name}`,
              actions: [{ label: 'Annuler la demande', destructive: true, onPress: () => void run('cancel', () => cancelFriendRequest(viewerId, profile.id), 'Demande annulée') }],
              cancelLabel: 'Garder la demande',
            })
          }
          testID="profile-request-sent"
        />
      ) : null}

      {state === 'pending_received' && relation?.friendshipId ? (
        <>
          <Button
            label="Accepter"
            icon={Check}
            loading={pending === 'accept'}
            disabled={pending !== null && pending !== 'accept'}
            onPress={() => void run('accept', () => respondFriendRequest(relation.friendshipId ?? '', true), `Toi et ${name}, vous êtes ami·es`)}
            testID="profile-accept"
          />
          <Button
            label="Refuser"
            icon={X}
            variant="secondary"
            loading={pending === 'decline'}
            disabled={pending !== null && pending !== 'decline'}
            onPress={() => void run('decline', () => respondFriendRequest(relation.friendshipId ?? '', false), 'Demande refusée')}
          />
        </>
      ) : null}

      {state === 'friends' ? (
        <>
          <Button
            label="Message"
            icon={MessageCircle}
            loading={conversation.pending}
            onPress={() => void conversation.start(profile.id)}
            testID="profile-message"
          />
          <Button label="Amis" icon={Users} variant="secondary" onPress={openFriendMenu} accessibilityHint="Retirer de tes amis ou bloquer" testID="profile-friends" />
        </>
      ) : null}

      <IconButton icon={Ellipsis} variant="filled" accessibilityLabel={`Plus d’options pour ${name}`} onPress={openMore} testID="profile-more" />
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space[2] },
})
