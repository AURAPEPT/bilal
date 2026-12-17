import Link from 'next/link'
import type { ReactNode } from 'react'
import { Avatar } from '@/components/ui/avatar'
import type { ProfileSummary } from '@/lib/profiles/types'

/**
 * Ligne « membre » des listes d'amis, de demandes et de recherche : avatar, nom, @pseudo,
 * recherche et ville ; le tout mène au profil. Les actions sont à droite.
 */
export function MemberRow({ profile, meta, actions }: { profile: ProfileSummary; meta?: ReactNode; actions?: ReactNode }) {
  const details = [profile.job_search, profile.city].filter(Boolean).join(' · ')
  return (
    <li className="flex items-center gap-3 py-3">
      <Link
        href={`/u/${profile.username}`}
        className="flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-2xl outline-offset-4 focus-visible:outline-2 focus-visible:outline-accent"
      >
        <Avatar src={profile.avatar_url} name={profile.display_name} seed={profile.id} size="lg" decorative />
        <span className="min-w-0">
          <span className="block truncate font-semibold text-ink">{profile.display_name}</span>
          <span className="block truncate text-sm text-muted">
            @{profile.username}
            {details ? ` · ${details}` : ''}
          </span>
          {meta ? <span className="block truncate text-xs text-muted">{meta}</span> : null}
        </span>
      </Link>
      {actions ? <div className="flex shrink-0 items-center gap-1">{actions}</div> : null}
    </li>
  )
}
