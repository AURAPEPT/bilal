import { Clock, Globe, Lock } from 'lucide-react'
import { Badge } from '@/components/ui'
import { ROLE_LABELS, VISIBILITY_LABELS, type CommunitySummary } from '@/lib/communities/types'

/** Public / Privé. */
export function VisibilityBadge({ visibility }: { visibility: CommunitySummary['visibility'] }) {
  return (
    <Badge tone={visibility === 'private' ? 'warning' : 'neutral'} size="sm" icon={visibility === 'private' ? Lock : Globe}>
      {VISIBILITY_LABELS[visibility]}
    </Badge>
  )
}

/** Ma situation dans le groupe : rôle (membre actif) ou demande envoyée. */
export function MembershipBadge({ community }: { community: Pick<CommunitySummary, 'my_status' | 'my_role'> }) {
  if (community.my_status === 'pending') {
    return (
      <Badge tone="neutral" size="sm" icon={Clock}>
        Demande envoyée
      </Badge>
    )
  }
  if (community.my_status === 'active' && community.my_role) {
    return (
      <Badge tone={community.my_role === 'member' ? 'success' : 'accent'} size="sm">
        {ROLE_LABELS[community.my_role]}
      </Badge>
    )
  }
  return null
}
