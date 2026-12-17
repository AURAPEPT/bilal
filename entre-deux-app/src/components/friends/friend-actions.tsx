'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Check, Clock, MessageCircle, UserMinus, UserPlus, Users, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/dialog'
import { DropdownMenu } from '@/components/ui/dropdown-menu'
import { IconButton } from '@/components/ui/icon-button'
import { useToast } from '@/components/ui/toast'
import {
  cancelFriendRequest,
  removeFriend,
  respondToFriendRequest,
  sendFriendRequest,
} from '@/lib/actions/friends'
import { startDirectMessage } from '@/lib/actions/messages'
import type { ActionResult } from '@/lib/actions/result'
import { humanizeError } from '@/lib/errors'
import type { MemberSearchResult, ProfileSummary } from '@/lib/profiles/types'

/**
 * Lance une Server Action (qui rafraîchit la page côté serveur) et affiche le résultat en toast.
 * Renvoie `true` si l'action a réussi.
 */
export function useFriendAction() {
  const [pending, startTransition] = useTransition()
  const toast = useToast()
  const run = (action: () => Promise<ActionResult<unknown>>, success?: string, onSuccess?: () => void) =>
    new Promise<boolean>((resolve) => {
      startTransition(async () => {
        let result: ActionResult<unknown>
        try {
          result = await action()
        } catch (error) {
          result = { ok: false, error: humanizeError(error) }
        }
        if (!result.ok) {
          toast.error(result.error)
          resolve(false)
          return
        }
        if (success) toast.success(success)
        onSuccess?.()
        resolve(true)
      })
    })
  return { pending, run }
}

/** Ouvre (ou crée) la conversation privée puis y emmène. */
export function useOpenConversation() {
  const router = useRouter()
  const toast = useToast()
  const [pending, startTransition] = useTransition()
  const open = (userId: string) =>
    startTransition(async () => {
      try {
        const result = await startDirectMessage(userId)
        if (!result.ok) {
          toast.error(result.error)
          return
        }
        router.push(`/messages/${result.data.conversationId}`)
      } catch (error) {
        toast.error(humanizeError(error))
      }
    })
  return { pending, open }
}

/** « Retirer de mes amis » avec confirmation (texte DESIGN). */
export function RemoveFriendDialog({
  friend,
  open,
  onOpenChange,
  onRemoved,
}: {
  friend: Pick<ProfileSummary, 'id' | 'display_name'>
  open: boolean
  onOpenChange: (open: boolean) => void
  onRemoved?: () => void
}) {
  const { run } = useFriendAction()
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Retirer ${friend.display_name} de tes amis ?`}
      description="Vous ne verrez plus vos posts réservés aux amis. Cette personne ne sera pas prévenue."
      confirmLabel="Retirer de mes amis"
      onConfirm={() => run(() => removeFriend(friend.id), `${friend.display_name} ne fait plus partie de tes amis`, onRemoved)}
    />
  )
}

/** Onglet « Mes amis » : écrire, ou retirer (menu). */
export function FriendActions({ friend }: { friend: ProfileSummary }) {
  const [confirmOpen, setConfirmOpen] = useState(false)
  const conversation = useOpenConversation()
  return (
    <>
      <IconButton
        icon={MessageCircle}
        label={`Écrire à ${friend.display_name}`}
        variant="soft"
        disabled={conversation.pending}
        onClick={() => conversation.open(friend.id)}
      />
      <DropdownMenu
        label={`Options pour ${friend.display_name}`}
        items={[{ label: 'Retirer de mes amis', icon: UserMinus, tone: 'danger', onSelect: () => setConfirmOpen(true) }]}
      />
      <RemoveFriendDialog friend={friend} open={confirmOpen} onOpenChange={setConfirmOpen} />
    </>
  )
}

/** Onglet « Demandes reçues » : accepter / refuser. */
export function ReceivedRequestActions({ requestId, profile }: { requestId: string; profile: ProfileSummary }) {
  const { pending, run } = useFriendAction()
  return (
    <>
      <Button
        size="sm"
        icon={Check}
        loading={pending}
        onClick={() => run(() => respondToFriendRequest(requestId, true), `Toi et ${profile.display_name}, vous êtes ami·es`)}
      >
        Accepter
      </Button>
      <IconButton
        icon={X}
        label={`Refuser la demande de ${profile.display_name}`}
        disabled={pending}
        onClick={() => run(() => respondToFriendRequest(requestId, false), 'Demande refusée')}
      />
    </>
  )
}

/** Onglet « Envoyées » : annuler. */
export function SentRequestActions({ profile }: { profile: ProfileSummary }) {
  const { pending, run } = useFriendAction()
  return (
    <Button
      variant="secondary"
      size="sm"
      loading={pending}
      aria-label={`Annuler la demande envoyée à ${profile.display_name}`}
      onClick={() => run(() => cancelFriendRequest(profile.id), 'Demande annulée')}
    >
      Annuler
    </Button>
  )
}

/** Onglet « Trouver des gens » : action selon la relation actuelle. */
export function SearchResultActions({ result }: { result: MemberSearchResult }) {
  const { pending, run } = useFriendAction()
  const conversation = useOpenConversation()
  const [confirmOpen, setConfirmOpen] = useState(false)

  switch (result.state) {
    case 'none':
      return (
        <Button
          variant="soft"
          size="sm"
          icon={UserPlus}
          loading={pending}
          aria-label={`Ajouter ${result.display_name}`}
          onClick={() => run(() => sendFriendRequest(result.id), 'Demande envoyée')}
        >
          Ajouter
        </Button>
      )
    case 'pending_sent':
      return (
        <DropdownMenu
          label={`Demande envoyée à ${result.display_name}`}
          icon={Clock}
          triggerText="Envoyée"
          triggerVariant="secondary"
          triggerSize="sm"
          items={[
            {
              label: 'Annuler la demande',
              icon: X,
              disabled: pending,
              onSelect: () => void run(() => cancelFriendRequest(result.id), 'Demande annulée'),
            },
          ]}
        />
      )
    case 'pending_received':
      return result.friendshipId ? (
        <Button
          size="sm"
          icon={Check}
          loading={pending}
          aria-label={`Accepter la demande de ${result.display_name}`}
          onClick={() =>
            run(() => respondToFriendRequest(result.friendshipId as string, true), `Toi et ${result.display_name}, vous êtes ami·es`)
          }
        >
          Accepter
        </Button>
      ) : null
    case 'friends':
      return (
        <>
          <DropdownMenu
            label={`${result.display_name} fait partie de tes amis`}
            icon={Users}
            triggerText="Amis"
            triggerVariant="secondary"
            triggerSize="sm"
            items={[
              { label: 'Écrire un message', icon: MessageCircle, disabled: conversation.pending, onSelect: () => conversation.open(result.id) },
              { label: 'Retirer de mes amis', icon: UserMinus, tone: 'danger', onSelect: () => setConfirmOpen(true) },
            ]}
          />
          <RemoveFriendDialog friend={result} open={confirmOpen} onOpenChange={setConfirmOpen} />
        </>
      )
  }
}
