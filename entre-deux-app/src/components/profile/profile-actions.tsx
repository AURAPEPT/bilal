'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Ban, Check, Clock, Flag, MessageCircle, UserMinus, UserPlus, Users, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/dialog'
import { DropdownMenu, type DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { ReportDialog } from '@/components/report/report-dialog'
import { RemoveFriendDialog, useFriendAction, useOpenConversation } from '@/components/friends/friend-actions'
import { cancelFriendRequest, respondToFriendRequest, sendFriendRequest } from '@/lib/actions/friends'
import { blockAuthor } from '@/lib/actions/posts'
import type { FriendshipState } from '@/lib/profiles/types'

export type ProfileActionsProps = {
  profile: { id: string; username: string; display_name: string }
  state: Exclude<FriendshipState, 'self' | 'blocked'>
  /** Demande en attente ou amitié (pour accepter / refuser). */
  friendshipId: string | null
}

/**
 * Actions sur le profil d'un autre membre, selon la relation : Ajouter / Demande envoyée
 * (annuler) / Accepter-Refuser / Amis (retirer) + « Message » entre amis, et le menu ⋯
 * (signaler le profil, bloquer).
 */
export function ProfileActions({ profile, state, friendshipId }: ProfileActionsProps) {
  const router = useRouter()
  const { pending, run } = useFriendAction()
  const conversation = useOpenConversation()
  const [reportOpen, setReportOpen] = useState(false)
  const [blockOpen, setBlockOpen] = useState(false)
  const [removeOpen, setRemoveOpen] = useState(false)
  const name = profile.display_name

  const moreItems: DropdownMenuItem[] = [
    { label: 'Signaler le profil', icon: Flag, onSelect: () => setReportOpen(true) },
    { label: `Bloquer ${name}`, icon: Ban, tone: 'danger', onSelect: () => setBlockOpen(true) },
  ]

  return (
    <div className="flex flex-wrap items-center gap-2">
      {state === 'none' ? (
        <Button icon={UserPlus} loading={pending} onClick={() => run(() => sendFriendRequest(profile.id), 'Demande envoyée')}>
          Ajouter
        </Button>
      ) : null}

      {state === 'pending_sent' ? (
        <DropdownMenu
          label={`Demande envoyée à ${name}`}
          icon={Clock}
          triggerText="Demande envoyée"
          triggerVariant="secondary"
          align="start"
          items={[
            {
              label: 'Annuler la demande',
              icon: X,
              disabled: pending,
              onSelect: () => void run(() => cancelFriendRequest(profile.id), 'Demande annulée'),
            },
          ]}
        />
      ) : null}

      {state === 'pending_received' && friendshipId ? (
        <>
          <Button
            icon={Check}
            loading={pending}
            onClick={() => run(() => respondToFriendRequest(friendshipId, true), `Toi et ${name}, vous êtes ami·es`)}
          >
            Accepter
          </Button>
          <Button
            variant="secondary"
            icon={X}
            disabled={pending}
            onClick={() => run(() => respondToFriendRequest(friendshipId, false), 'Demande refusée')}
          >
            Refuser
          </Button>
        </>
      ) : null}

      {state === 'friends' ? (
        <>
          <Button icon={MessageCircle} loading={conversation.pending} onClick={() => conversation.open(profile.id)}>
            Message
          </Button>
          <DropdownMenu
            label={`${name} fait partie de tes amis`}
            icon={Users}
            triggerText="Amis"
            triggerVariant="secondary"
            align="start"
            items={[
              { label: 'Retirer de mes amis', icon: UserMinus, tone: 'danger', onSelect: () => setRemoveOpen(true) },
              { label: `Bloquer ${name}`, icon: Ban, tone: 'danger', onSelect: () => setBlockOpen(true) },
            ]}
          />
        </>
      ) : null}

      <DropdownMenu label={`Plus d’options pour ${name}`} items={moreItems} triggerVariant="secondary" />

      <ReportDialog
        open={reportOpen}
        onOpenChange={setReportOpen}
        targetType="profile"
        targetId={profile.id}
        targetLabel={`le profil de ${name}`}
      />
      <RemoveFriendDialog friend={profile} open={removeOpen} onOpenChange={setRemoveOpen} />
      <ConfirmDialog
        open={blockOpen}
        onOpenChange={setBlockOpen}
        title={`Bloquer ${name} ?`}
        description="Cette personne ne pourra plus voir ton profil ni t’écrire, et vous ne serez plus ami·es. Elle ne sera pas prévenue. Tu pourras la débloquer dans tes paramètres."
        confirmLabel={`Bloquer ${name}`}
        onConfirm={() => run(() => blockAuthor(profile.id), `${name} est bloqué·e`, () => router.replace('/amis'))}
      />
    </div>
  )
}
