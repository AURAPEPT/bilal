import Link from 'next/link'
import { UsersRound } from 'lucide-react'
import { Avatar } from '@/components/ui'
import { membersLabel, type CommunitySummary } from '@/lib/communities/types'
import { MembershipBadge, VisibilityBadge } from './community-badges'

/** Carte d'un groupe (liste « Mes groupes » / « Découvrir »). Toute la carte est un lien. */
export function CommunityCard({ community, headingLevel = 'h3' }: { community: CommunitySummary; headingLevel?: 'h2' | 'h3' }) {
  const Heading = headingLevel
  return (
    <article className="group relative flex h-full gap-3 rounded-card border border-line bg-surface p-4 shadow-card transition-colors hover:border-line-strong focus-within:border-ink">
      <Avatar name={community.name} seed={community.slug} size="lg" decorative className="shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <Heading className="text-base leading-snug font-extrabold text-ink">
          <Link
            href={`/groupes/${community.slug}`}
            className="underline-offset-2 group-hover:underline after:absolute after:inset-0 after:rounded-card"
          >
            {community.name}
          </Link>
        </Heading>
        {community.description ? (
          <p className="line-clamp-2 text-sm break-words text-muted">{community.description}</p>
        ) : null}
        <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-1">
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-muted">
            <UsersRound aria-hidden="true" className="size-3.5" />
            {membersLabel(community.member_count)}
          </span>
          <VisibilityBadge visibility={community.visibility} />
          <MembershipBadge community={community} />
        </div>
      </div>
    </article>
  )
}
