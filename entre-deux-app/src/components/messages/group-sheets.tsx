'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Flag, LogOut, Smile, UserPlus } from 'lucide-react'
import { FriendPicker } from '@/components/friends/friend-picker'
import { Avatar, Badge, Button, EmptyState, IconButton, Sheet, useToast } from '@/components/ui'
import { addGroupMembers } from '@/lib/actions/messages'
import { humanizeError } from '@/lib/errors'
import {
  GROUP_CHAT_MAX_MEMBERS,
  UNAVAILABLE_ACCOUNT,
  type ConversationDetail,
  type ConversationMemberView,
} from '@/lib/messages/types'
import type { ProfileSummary } from '@/lib/profiles/types'

function membersLabel(count: number) {
  return `${count} membre${count > 1 ? 's' : ''}`
}

/** Infos d'un groupe : membres (profil, rôle), signalement d'un membre, ajout, départ. */
export function GroupInfoSheet({
  open,
  onOpenChange,
  conversation,
  viewerId,
  onReportMember,
  onAddMembers,
  onLeave,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  conversation: ConversationDetail
  viewerId: string
  onReportMember: (member: ConversationMemberView) => void
  onAddMembers: () => void
  onLeave: () => void
}) {
  const count = conversation.members.length
  const full = count >= GROUP_CHAT_MAX_MEMBERS
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title={conversation.title}
      description={`Groupe de discussion · ${membersLabel(count)}${full ? ' (complet)' : ''}`}
      footer={
        <>
          <Button variant="ghost" icon={LogOut} onClick={onLeave} className="text-danger hover:bg-danger-soft">
            Quitter le groupe
          </Button>
          <Button variant="secondary" icon={UserPlus} onClick={onAddMembers} disabled={full}>
            Ajouter des membres
          </Button>
        </>
      }
    >
      <ul className="-mx-2 flex flex-col" aria-label="Membres du groupe">
        {conversation.members.map((member) => {
          const me = member.user_id === viewerId
          const profile = member.profile
          return (
            <li key={member.user_id} className="flex min-h-14 items-center gap-3 rounded-2xl px-2 py-1.5">
              <Avatar
                src={profile?.avatar_url}
                name={profile?.display_name ?? UNAVAILABLE_ACCOUNT}
                seed={profile?.username}
                size="md"
                decorative
              />
              <div className="min-w-0 flex-1">
                {profile && !me ? (
                  <Link
                    href={`/u/${profile.username}`}
                    className="block truncate font-bold text-ink underline-offset-2 hover:underline"
                    onClick={() => onOpenChange(false)}
                  >
                    {profile.display_name}
                  </Link>
                ) : (
                  <span className="block truncate font-bold text-ink">
                    {profile ? `${profile.display_name} (toi)` : UNAVAILABLE_ACCOUNT}
                  </span>
                )}
                {profile ? <span className="block truncate text-sm text-muted">@{profile.username}</span> : null}
              </div>
              {member.role === 'admin' ? (
                <Badge tone="accent" size="sm">
                  Admin
                </Badge>
              ) : null}
              {!me && profile ? (
                <IconButton
                  icon={Flag}
                  size="sm"
                  label={`Signaler ${profile.display_name}`}
                  onClick={() => onReportMember(member)}
                  className="text-muted hover:text-ink"
                />
              ) : null}
            </li>
          )
        })}
      </ul>
    </Sheet>
  )
}

/** Ajout d'ami·es à un groupe (RPC add_group_chat_members, 50 membres au total). */
export function AddMembersSheet({
  open,
  onOpenChange,
  conversation,
  friends,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  conversation: ConversationDetail
  friends: ProfileSummary[]
}) {
  const toast = useToast()
  const [selected, setSelected] = useState<string[]>([])
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const memberIds = conversation.members.map((m) => m.user_id)
  const remaining = Math.max(0, GROUP_CHAT_MAX_MEMBERS - memberIds.length)
  const candidates = friends.filter((f) => !memberIds.includes(f.id))

  const close = (next: boolean) => {
    if (!next) {
      setSelected([])
      setError(null)
      setPending(false)
    }
    onOpenChange(next)
  }

  async function add() {
    if (pending) return
    if (selected.length === 0) {
      setError('Choisis au moins une personne à ajouter.')
      return
    }
    setPending(true)
    setError(null)
    try {
      const result = await addGroupMembers(conversation.id, selected)
      if (!result.ok) {
        setError(result.error)
        setPending(false)
        return
      }
      const n = result.data.added
      toast.success(n > 1 ? `${n} personnes ajoutées au groupe` : 'Personne ajoutée au groupe')
      close(false)
    } catch (caught) {
      setError(humanizeError(caught))
      setPending(false)
    }
  }

  return (
    <Sheet
      open={open}
      onOpenChange={close}
      size="lg"
      title="Ajouter des membres"
      description={
        remaining > 0
          ? `Tu peux encore ajouter ${remaining} personne${remaining > 1 ? 's' : ''} parmi tes ami·es. Elles verront tout l’historique du groupe.`
          : 'Le groupe est complet (50 membres).'
      }
      footer={
        candidates.length > 0 && remaining > 0 ? (
          <>
            <Button variant="ghost" onClick={() => close(false)}>
              Annuler
            </Button>
            <Button onClick={add} loading={pending} loadingText="Ajout…">
              Ajouter au groupe
            </Button>
          </>
        ) : null
      }
    >
      {remaining === 0 ? null : candidates.length === 0 ? (
        <EmptyState
          icon={Smile}
          tone="sun"
          size="sm"
          title={friends.length === 0 ? 'Ajoute des amis pour discuter' : 'Tous tes ami·es sont déjà là'}
          description={
            friends.length === 0
              ? 'Seul·es tes ami·es peuvent rejoindre tes groupes de discussion.'
              : 'Ajoute de nouveaux ami·es pour les inviter dans ce groupe.'
          }
          action={
            <Button href="/amis" variant="secondary" onClick={() => close(false)}>
              Trouver des gens
            </Button>
          }
        />
      ) : (
        <div className="flex flex-col gap-3">
          <FriendPicker
            friends={candidates}
            selected={selected}
            onChange={(ids) => {
              setSelected(ids)
              if (ids.length > 0) setError(null)
            }}
            max={remaining}
            label="Ami·es à ajouter"
          />
          {error ? (
            <p role="alert" className="text-sm font-semibold text-danger">
              {error}
            </p>
          ) : null}
        </div>
      )}
    </Sheet>
  )
}
