import { cn } from '@/lib/cn'

export type SkeletonProps = {
  className?: string
  /** Forme ronde (avatar). */
  circle?: boolean
}

/**
 * Bloc de chargement (shimmer désactivé si l'utilisateur réduit les animations).
 * Toujours décoratif : annonce le chargement ailleurs (ex. aria-busy sur le conteneur).
 * @example <Skeleton className="h-4 w-2/3" />
 */
export function Skeleton({ className, circle }: SkeletonProps) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'block bg-surface-2 motion-safe:animate-shimmer',
        'bg-[linear-gradient(100deg,transparent_30%,color-mix(in_oklab,var(--ink)_7%,transparent)_50%,transparent_70%)] bg-size-[200%_100%] bg-no-repeat',
        circle ? 'rounded-full' : 'rounded-lg',
        className,
      )}
    />
  )
}

/** Plusieurs lignes de texte factices ; la dernière est plus courte. */
export function SkeletonText({ lines = 3, className }: { lines?: number; className?: string }) {
  return (
    <span aria-hidden="true" className={cn('flex flex-col gap-2', className)}>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} className={cn('h-3.5', i === lines - 1 && lines > 1 ? 'w-3/5' : 'w-full')} />
      ))}
    </span>
  )
}

/** Carte de post factice (fil, profil, communauté). */
export function SkeletonPost({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cn('rounded-card border border-line bg-surface p-4 sm:p-5', className)}>
      <div className="flex items-center gap-3">
        <Skeleton className="size-10 rounded-[35%]" />
        <div className="flex flex-1 flex-col gap-2">
          <Skeleton className="h-3.5 w-32" />
          <Skeleton className="h-3 w-20" />
        </div>
      </div>
      <SkeletonText lines={3} className="mt-4" />
      <Skeleton className="mt-4 h-40 w-full rounded-2xl" />
    </div>
  )
}
