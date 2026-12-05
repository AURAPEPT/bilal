'use client'

import { UserX } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useFriendAction } from '@/components/friends/friend-actions'
import { unblockUser } from '@/lib/actions/friends'
import type { BlockedMember } from '@/lib/profiles/types'

const dateFormat = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' })

function UnblockButton({ member, index }: { member: BlockedMember; index: number }) {
  const { pending, run } = useFriendAction()
  return (
    <Button
      variant="secondary"
      size="sm"
      loading={pending}
      aria-label={`Débloquer le membre bloqué n° ${index + 1}`}
      onClick={() => run(() => unblockUser(member.id), 'Membre débloqué')}
    >
      Débloquer
    </Button>
  )
}

/**
 * Membres bloqués. Le profil d'un membre bloqué reste masqué, y compris pour toi (RLS) :
 * seule la date du blocage est connue.
 */
export function BlockedList({ members }: { members: BlockedMember[] }) {
  if (members.length === 0) {
    return <p className="text-sm text-muted">Tu n’as bloqué personne. Si quelqu’un te met mal à l’aise, tu peux le bloquer depuis son profil ou ses posts.</p>
  }
  return (
    <>
      <p className="text-sm text-muted">
        Une fois débloqué, le membre pourra de nouveau voir ton profil et tes posts publics. Il ne sera pas prévenu.
      </p>
      <ul className="mt-2 divide-y divide-line">
        {members.map((member, index) => (
          <li key={member.id} className="flex items-center gap-3 py-3">
            <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-surface-2 text-muted">
              <UserX className="size-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-ink">Membre bloqué</span>
              <span className="block text-sm text-muted">Depuis le {dateFormat.format(new Date(member.blocked_at))}</span>
            </span>
            <UnblockButton member={member} index={index} />
          </li>
        ))}
      </ul>
    </>
  )
}
