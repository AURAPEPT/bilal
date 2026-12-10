import { ArrowLeft, UsersRound } from 'lucide-react'
import { RichText } from '@/components/post/rich-text'
import { Avatar, IconButton, TabsNav } from '@/components/ui'
import { canViewCommunity, membersLabel, type CommunitySummary } from '@/lib/communities/types'
import { CommunityActions } from './community-actions'
import { MembershipBadge, VisibilityBadge } from './community-badges'

/** En-tête d'un groupe : nom, description, visibilité, membres, mon rôle, actions, onglets. */
export function CommunityHeader({ community, pendingCount }: { community: CommunitySummary; pendingCount: number }) {
  const base = `/groupes/${community.slug}`
  return (
    <header className="flex flex-col gap-4 pt-4 md:pt-6">
      <IconButton href="/groupes" icon={ArrowLeft} label="Retour aux groupes" className="-ml-2.5" />
      <div className="flex items-start gap-4">
        <Avatar name={community.name} seed={community.slug} size="xl" decorative className="shrink-0" />
        <div className="min-w-0 flex-1">
          <h1 className="text-[1.75rem] leading-[1.1] font-extrabold tracking-[-0.025em] break-words text-ink md:text-[2rem]">
            {community.name}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-sm font-semibold text-muted">
              <UsersRound aria-hidden="true" className="size-4" />
              {membersLabel(community.member_count)}
            </span>
            <VisibilityBadge visibility={community.visibility} />
            <MembershipBadge community={community} />
          </div>
        </div>
      </div>
      {community.description ? <RichText text={community.description} className="text-[0.9375rem] text-ink" /> : null}
      <CommunityActions community={community} />
      {canViewCommunity(community) ? (
        <div className="-mx-(--page-px) overflow-x-auto px-(--page-px) scrollbar-none">
          <TabsNav
            label={`Sections du groupe ${community.name}`}
            items={[
              { href: base, label: 'Fil', exact: true },
              { href: `${base}/membres`, label: 'Membres', count: pendingCount > 0 ? pendingCount : undefined },
              { href: `${base}/a-propos`, label: 'À propos' },
            ]}
          />
        </div>
      ) : null}
    </header>
  )
}
