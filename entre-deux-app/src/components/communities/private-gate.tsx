import { Lock, UsersRound } from 'lucide-react'
import { EmptyState } from '@/components/ui'
import type { CommunitySummary } from '@/lib/communities/types'

/** Groupe privé vu par une personne qui n'en est pas (encore) membre. */
export function PrivateCommunityGate({ community }: { community: CommunitySummary }) {
  return (
    <EmptyState
      icon={Lock}
      tone="lilac"
      title="Ce groupe est privé"
      description={
        community.my_status === 'pending'
          ? 'Ta demande est envoyée : tu verras les posts et les membres dès qu’un·e admin l’aura acceptée.'
          : 'Seuls ses membres voient les posts. Demande à le rejoindre : un·e admin acceptera ta demande.'
      }
    />
  )
}

/** Liste des membres d'un groupe public, vue par une personne qui n'en fait pas partie. */
export function MembersOnlyGate() {
  return (
    <EmptyState
      icon={UsersRound}
      tone="sky"
      title="Rejoins le groupe pour voir ses membres"
      description="La liste des membres n’est visible que par les membres du groupe."
    />
  )
}
