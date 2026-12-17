'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { Check, Flag, ShieldCheck, ShieldOff, UserMinus, UserRound, UsersRound, X } from 'lucide-react'
import { ReportDialog } from '@/components/report/report-dialog'
import { Avatar, Badge, Button, ConfirmDialog, DropdownMenu, EmptyState, useToast, type DropdownMenuItem } from '@/components/ui'
import { approveMember, loadCommunityMembers, removeMember, setMemberRole } from '@/lib/actions/communities'
import {
  ROLE_LABELS,
  type CommunityMemberView,
  type CommunityMembersPage,
  type CommunityRole,
} from '@/lib/communities/types'
import { humanizeError } from '@/lib/errors'
import { UNAVAILABLE_ACCOUNT } from '@/lib/messages/types'

function memberName(member: CommunityMemberView) {
  return member.profile?.display_name ?? UNAVAILABLE_ACCOUNT
}

function MemberIdentity({ member, me }: { member: CommunityMemberView; me: boolean }) {
  const profile = member.profile
  return (
    <>
      <Avatar src={profile?.avatar_url} name={memberName(member)} seed={profile?.username} size="md" decorative className="shrink-0" />
      <div className="min-w-0 flex-1">
        {profile && !me ? (
          <Link href={`/u/${profile.username}`} className="block truncate font-bold text-ink underline-offset-2 hover:underline">
            {profile.display_name}
          </Link>
        ) : (
          <span className="block truncate font-bold text-ink">{me ? `${memberName(member)} (toi)` : memberName(member)}</span>
        )}
        {profile ? <span className="block truncate text-sm text-muted">@{profile.username}</span> : null}
      </div>
    </>
  )
}

/**
 * Membres d'un groupe et, pour les owner/admin, demandes en attente (accepter / refuser),
 * nomination d'admins (propriétaire) et exclusion — dans les limites fixées par la base.
 */
export function MemberList({
  communityId,
  communityName,
  viewerId,
  viewerRole,
  initialMembers,
  initialRequests,
}: {
  communityId: string
  communityName: string
  viewerId: string
  /** Mon rôle si je suis membre actif. */
  viewerRole: CommunityRole | null
  initialMembers: CommunityMembersPage
  /** Demandes en attente (owner/admin seulement), sinon null. */
  initialRequests: CommunityMembersPage | null
}) {
  const toast = useToast()
  const [members, setMembers] = useState(initialMembers.members)
  const [hasMore, setHasMore] = useState(initialMembers.hasMore)
  const [requests, setRequests] = useState(initialRequests?.members ?? [])
  const [requestsMore, setRequestsMore] = useState(initialRequests?.hasMore ?? false)
  const [prev, setPrev] = useState({ initialMembers, initialRequests })
  const [busy, setBusy] = useState<string | null>(null)
  const [loadingMore, startLoading] = useTransition()
  const [toExclude, setToExclude] = useState<CommunityMemberView | null>(null)
  const [reported, setReported] = useState<CommunityMemberView | null>(null)
  const [reportOpen, setReportOpen] = useState(false)

  // Nouvelles données serveur (après une action, refresh()) : on repart d'elles.
  if (prev.initialMembers !== initialMembers || prev.initialRequests !== initialRequests) {
    setPrev({ initialMembers, initialRequests })
    setMembers(initialMembers.members)
    setHasMore(initialMembers.hasMore)
    setRequests(initialRequests?.members ?? [])
    setRequestsMore(initialRequests?.hasMore ?? false)
  }

  const isOwner = viewerRole === 'owner'
  const manages = viewerRole === 'owner' || viewerRole === 'admin'

  async function run(key: string, action: () => Promise<{ ok: boolean; error?: string }>, success: string, failure: string) {
    setBusy(key)
    try {
      const result = await action()
      if (!result.ok) toast.error(failure, result.error)
      else toast.success(success)
      return result.ok
    } catch (error) {
      toast.error(failure, humanizeError(error))
      return false
    } finally {
      setBusy(null)
    }
  }

  async function approve(member: CommunityMemberView) {
    const done = await run(
      `approve:${member.user_id}`,
      () => approveMember(communityId, member.user_id),
      `${memberName(member)} a rejoint le groupe`,
      'La demande n’a pas été acceptée',
    )
    if (done) setRequests((list) => list.filter((m) => m.user_id !== member.user_id))
  }

  async function refuse(member: CommunityMemberView) {
    const done = await run(
      `refuse:${member.user_id}`,
      () => removeMember(communityId, member.user_id),
      'Demande refusée',
      'La demande n’a pas été refusée',
    )
    if (done) setRequests((list) => list.filter((m) => m.user_id !== member.user_id))
  }

  async function changeRole(member: CommunityMemberView, role: 'admin' | 'member') {
    const done = await run(
      `role:${member.user_id}`,
      () => setMemberRole(communityId, member.user_id, role),
      role === 'admin' ? `${memberName(member)} est maintenant admin` : `${memberName(member)} n’est plus admin`,
      'Le rôle n’a pas changé',
    )
    if (done) setMembers((list) => list.map((m) => (m.user_id === member.user_id ? { ...m, role } : m)))
  }

  async function exclude() {
    const member = toExclude
    if (!member) return
    const done = await run(
      `remove:${member.user_id}`,
      () => removeMember(communityId, member.user_id),
      `${memberName(member)} ne fait plus partie du groupe`,
      'Cette personne n’a pas été exclue',
    )
    if (done) setMembers((list) => list.filter((m) => m.user_id !== member.user_id))
    else return false
  }

  function loadMore(status: 'active' | 'pending') {
    startLoading(async () => {
      try {
        const offset = status === 'active' ? members.length : requests.length
        const result = await loadCommunityMembers(communityId, status, offset)
        if (!result.ok) {
          toast.error('Impossible d’afficher plus de membres', result.error)
          return
        }
        const merge = (list: CommunityMemberView[]) => {
          const seen = new Set(list.map((m) => m.user_id))
          return [...list, ...result.data.members.filter((m) => !seen.has(m.user_id))]
        }
        if (status === 'active') {
          setMembers(merge)
          setHasMore(result.data.hasMore)
        } else {
          setRequests(merge)
          setRequestsMore(result.data.hasMore)
        }
      } catch (error) {
        toast.error('Impossible d’afficher plus de membres', humanizeError(error))
      }
    })
  }

  function memberMenu(member: CommunityMemberView): DropdownMenuItem[] {
    const items: DropdownMenuItem[] = []
    if (member.profile) items.push({ label: 'Voir le profil', icon: UserRound, href: `/u/${member.profile.username}` })
    if (isOwner && member.role !== 'owner') {
      items.push(
        member.role === 'admin'
          ? { label: 'Retirer le rôle d’admin', icon: ShieldOff, onSelect: () => void changeRole(member, 'member') }
          : { label: 'Nommer admin', icon: ShieldCheck, onSelect: () => void changeRole(member, 'admin') },
      )
    }
    const canExclude = member.role !== 'owner' && (isOwner || (viewerRole === 'admin' && member.role === 'member'))
    if (member.profile) {
      items.push({
        label: `Signaler ${member.profile.display_name}`,
        icon: Flag,
        onSelect: () => {
          setReported(member)
          setReportOpen(true)
        },
      })
    }
    if (canExclude) {
      items.push({ separator: true }, { label: 'Exclure du groupe', icon: UserMinus, tone: 'danger', onSelect: () => setToExclude(member) })
    }
    return items
  }

  return (
    <div className="flex flex-col gap-8">
      {manages && initialRequests ? (
        <section aria-labelledby="titre-demandes" className="flex flex-col gap-3">
          <h2 id="titre-demandes" className="text-lg font-extrabold text-ink">
            Demandes en attente{requests.length > 0 ? ` (${requests.length}${requestsMore ? '+' : ''})` : ''}
          </h2>
          {requests.length === 0 ? (
            <p className="text-sm text-muted">Aucune demande en attente. Quand quelqu’un voudra rejoindre le groupe, ça s’affichera ici.</p>
          ) : (
            <ul className="flex flex-col gap-1">
              {requests.map((member) => (
                <li key={member.user_id} className="flex flex-wrap items-center gap-3 rounded-2xl px-2 py-2 sm:flex-nowrap">
                  <MemberIdentity member={member} me={false} />
                  <div className="flex w-full shrink-0 gap-2 sm:w-auto">
                    <Button
                      size="sm"
                      icon={Check}
                      onClick={() => void approve(member)}
                      loading={busy === `approve:${member.user_id}`}
                      disabled={busy !== null}
                      aria-label={`Accepter la demande de ${memberName(member)}`}
                    >
                      Accepter
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={X}
                      onClick={() => void refuse(member)}
                      loading={busy === `refuse:${member.user_id}`}
                      disabled={busy !== null}
                      aria-label={`Refuser la demande de ${memberName(member)}`}
                    >
                      Refuser
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {requestsMore ? (
            <Button variant="ghost" size="sm" onClick={() => loadMore('pending')} loading={loadingMore} className="self-start">
              Afficher plus de demandes
            </Button>
          ) : null}
        </section>
      ) : null}

      <section aria-labelledby="titre-membres" className="flex flex-col gap-3">
        <h2 id="titre-membres" className="text-lg font-extrabold text-ink">
          Membres
        </h2>
        {members.length === 0 ? (
          <EmptyState icon={UsersRound} size="sm" title="Personne à afficher" description="Les membres du groupe apparaîtront ici." />
        ) : (
          <ul className="flex flex-col gap-1" aria-busy={busy !== null}>
            {members.map((member) => {
              const me = member.user_id === viewerId
              const menu = me ? [] : memberMenu(member)
              return (
                <li key={member.user_id} className="flex min-h-14 items-center gap-3 rounded-2xl px-2 py-1.5">
                  <MemberIdentity member={member} me={me} />
                  {member.role !== 'member' ? (
                    <Badge tone={member.role === 'owner' ? 'accent' : 'neutral'} size="sm">
                      {ROLE_LABELS[member.role]}
                    </Badge>
                  ) : null}
                  {menu.length > 0 ? (
                    <DropdownMenu label={`Options pour ${memberName(member)}`} items={menu} align="end" className="shrink-0" />
                  ) : null}
                </li>
              )
            })}
          </ul>
        )}
        {hasMore ? (
          <Button variant="ghost" size="sm" onClick={() => loadMore('active')} loading={loadingMore} className="self-start">
            Afficher plus de membres
          </Button>
        ) : null}
      </section>

      <ConfirmDialog
        open={toExclude !== null}
        onOpenChange={(open) => {
          if (!open) setToExclude(null)
        }}
        title={toExclude ? `Exclure ${memberName(toExclude)} du groupe ?` : 'Exclure ce membre ?'}
        description={`Cette personne ne fera plus partie de « ${communityName} » et ne pourra plus y publier. Elle ne sera pas prévenue.`}
        confirmLabel="Exclure du groupe"
        onConfirm={exclude}
      />
      {reported?.profile ? (
        <ReportDialog
          open={reportOpen}
          onOpenChange={setReportOpen}
          targetType="profile"
          targetId={reported.user_id}
          targetLabel={`le profil de ${reported.profile.display_name}`}
        />
      ) : null}
    </div>
  )
}
