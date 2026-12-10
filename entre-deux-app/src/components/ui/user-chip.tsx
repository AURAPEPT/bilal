import Link from 'next/link'
import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { Avatar, type AvatarSize } from './avatar'

export type UserChipUser = {
  username: string
  displayName: string
  avatarUrl?: string | null
}

export type UserChipProps = {
  user: UserChipUser
  size?: 'sm' | 'md' | 'lg'
  /** Lien vers le profil. Défaut : /u/{username}. `null` = pas de lien. */
  href?: string | null
  /** Info courte après le nom (ex. <RelativeTime date={…} variant="compact" />). */
  meta?: ReactNode
  online?: boolean
  /** Élément à droite (bouton, badge…). */
  trailing?: ReactNode
  className?: string
}

const avatarSizes: Record<NonNullable<UserChipProps['size']>, AvatarSize> = { sm: 'sm', md: 'md', lg: 'lg' }

/**
 * Avatar + nom + @pseudo. Le nom est un lien vers le profil.
 * @example <UserChip user={{ username: 'lina', displayName: 'Lina', avatarUrl }} meta={<RelativeTime date={post.created_at} variant="compact" />} />
 */
export function UserChip({ user, size = 'md', href, meta, online, trailing, className }: UserChipProps) {
  const link = href === undefined ? `/u/${user.username}` : href
  const avatar = (
    <Avatar src={user.avatarUrl} name={user.displayName} seed={user.username} size={avatarSizes[size]} online={online} decorative />
  )
  return (
    <div className={cn('flex min-w-0 items-center gap-3', size === 'sm' && 'gap-2.5', className)}>
      {link ? (
        <Link href={link} tabIndex={-1} aria-hidden="true" className="shrink-0">
          {avatar}
        </Link>
      ) : (
        avatar
      )}
      <div className="min-w-0 flex-1 leading-tight">
        <div className="flex min-w-0 items-baseline gap-1.5">
          {link ? (
            <Link
              href={link}
              className={cn(
                'truncate font-semibold text-ink decoration-2 underline-offset-2 hover:underline',
                size === 'lg' && 'text-lg',
              )}
            >
              {user.displayName}
              {online ? <span className="sr-only"> (en ligne)</span> : null}
            </Link>
          ) : (
            <span className={cn('truncate font-semibold text-ink', size === 'lg' && 'text-lg')}>{user.displayName}</span>
          )}
          {meta ? (
            <span className="min-w-0 shrink-[4] truncate text-sm text-muted">
              <span aria-hidden="true">· </span>
              {meta}
            </span>
          ) : null}
        </div>
        <div className={cn('truncate text-muted', size === 'sm' ? 'text-xs' : 'text-sm')}>@{user.username}</div>
      </div>
      {trailing}
    </div>
  )
}
