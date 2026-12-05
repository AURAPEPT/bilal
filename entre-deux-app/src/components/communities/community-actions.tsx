'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Flag, LogOut, UserPlus } from 'lucide-react'
import { ReportDialog } from '@/components/report/report-dialog'
import { Button, ConfirmDialog, DropdownMenu, useToast, type DropdownMenuItem } from '@/components/ui'
import { joinCommunity, leaveCommunity } from '@/lib/actions/communities'
import type { CommunitySummary } from '@/lib/communities/types'
import { humanizeError } from '@/lib/errors'

/** Rejoindre / demander, annuler sa demande, quitter, signaler (en-tête d'un groupe). */
export function CommunityActions({ community }: { community: CommunitySummary }) {
  const router = useRouter()
  const toast = useToast()
  const [pending, startTransition] = useTransition()
  const [confirm, setConfirm] = useState<'leave' | 'cancel' | null>(null)
  const [reportOpen, setReportOpen] = useState(false)

  const status = community.my_status
  const isOwner = status === 'active' && community.my_role === 'owner'
  const lastMember = status === 'active' && community.member_count <= 1

  function join() {
    startTransition(async () => {
      try {
        const result = await joinCommunity(community.id)
        if (!result.ok) {
          toast.error('Impossible de rejoindre le groupe', result.error)
          return
        }
        if (result.data.status === 'active') toast.success('Tu as rejoint le groupe')
        else toast.success('Demande envoyée', 'Les admins du groupe vont la regarder. Tu seras prévenu·e de leur réponse.')
      } catch (error) {
        toast.error('Impossible de rejoindre le groupe', humanizeError(error))
      }
    })
  }

  async function leave() {
    const cancelling = status === 'pending'
    try {
      const result = await leaveCommunity(community.id)
      if (!result.ok) {
        toast.error(cancelling ? 'Ta demande n’a pas été annulée' : 'Impossible de quitter le groupe', result.error)
        return false
      }
      if (result.data.deleted) {
        toast.success('Groupe supprimé', 'Tu étais la dernière personne du groupe.')
        router.push('/groupes')
        return
      }
      toast.success(cancelling ? 'Demande annulée' : 'Tu as quitté le groupe')
    } catch (error) {
      toast.error('Ça n’a pas marché', humanizeError(error))
      return false
    }
  }

  const menu: DropdownMenuItem[] = [
    { label: 'Signaler le groupe', icon: Flag, onSelect: () => setReportOpen(true) },
    ...(status === 'active'
      ? ([
          { separator: true },
          { label: 'Quitter le groupe', icon: LogOut, tone: 'danger', onSelect: () => setConfirm('leave') },
        ] satisfies DropdownMenuItem[])
      : []),
  ]

  const leaveDescription = lastMember
    ? 'Tu es la dernière personne du groupe : il sera supprimé avec ses posts.'
    : isOwner
      ? 'Tu es propriétaire : la propriété passera à l’admin le plus ancien (sinon au membre le plus ancien).'
      : community.visibility === 'private'
        ? 'Tu ne verras plus les posts du groupe. Pour revenir, il faudra refaire une demande.'
        : 'Tu ne pourras plus publier dans ce groupe. Tu pourras le rejoindre à nouveau quand tu veux.'

  return (
    <div className="flex flex-wrap items-center gap-2">
      {status === null ? (
        <Button icon={UserPlus} onClick={join} loading={pending} loadingText="Envoi…">
          {community.visibility === 'private' ? 'Demander à rejoindre' : 'Rejoindre le groupe'}
        </Button>
      ) : status === 'pending' ? (
        <Button variant="secondary" onClick={() => setConfirm('cancel')}>
          Annuler ma demande
        </Button>
      ) : null}

      <DropdownMenu label="Options du groupe" items={menu} align="end" triggerVariant="secondary" triggerSize="md" />

      <ConfirmDialog
        open={confirm === 'leave'}
        onOpenChange={(open) => setConfirm(open ? 'leave' : null)}
        title={`Quitter « ${community.name} » ?`}
        description={leaveDescription}
        confirmLabel="Quitter le groupe"
        onConfirm={leave}
      />
      <ConfirmDialog
        open={confirm === 'cancel'}
        onOpenChange={(open) => setConfirm(open ? 'cancel' : null)}
        title="Annuler ta demande ?"
        description="Tu pourras en refaire une plus tard."
        confirmLabel="Annuler la demande"
        cancelLabel="Garder ma demande"
        tone="primary"
        onConfirm={leave}
      />
      <ReportDialog
        open={reportOpen}
        onOpenChange={setReportOpen}
        targetType="community"
        targetId={community.id}
        targetLabel={`le groupe « ${community.name} »`}
      />
    </div>
  )
}
