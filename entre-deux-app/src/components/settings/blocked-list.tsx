'use client'

import { Avatar } from '@/components/ui'
import { Button } from '@/components/ui/button'
import { useFriendAction } from '@/components/friends/friend-actions'
import { unblockUser } from '@/lib/actions/friends'
import type { BlockedMember } from '@/lib/profiles/types'

const dateFormat = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' })

function UnblockButton({ member }: { member: BlockedMember }) {
  const { pending, run } = useFriendAction()
  return (
    <Button
      variant="secondary"
      size="sm"
      loading={pending}
      aria-label={`Débloquer ${member.display_name} (@${member.username})`}
      onClick={() => run(() => unblockUser(member.id), 'Membre débloqué')}
    >
      Débloquer
    </Button>
  )
}

/**
 * Membres bloqués (RPC my_blocked_members : seulement les blocages que tu as faits).
 * Pas de lien vers le profil : il reste masqué tant que le blocage dure.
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
        {members.map((member) => (
          <li key={member.id} className="flex items-center gap-3 py-3">
            <Avatar src={member.avatar_url} name={member.display_name} seed={member.username} size="md" decorative />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold text-ink">{member.display_name}</span>
              <span className="block truncate text-sm text-muted">
                @{member.username} · bloqué·e depuis le {dateFormat.format(new Date(member.blocked_at))}
              </span>
            </span>
            <UnblockButton member={member} />
          </li>
        ))}
      </ul>
    </>
  )
}
