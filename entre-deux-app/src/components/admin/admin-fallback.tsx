import { Skeleton } from '@/components/ui'

/** Chargement neutre : rien n'indique qu'il s'agit du back-office avant la garde is_moderator. */
export function AdminFallback() {
  return (
    <div className="flex flex-col gap-4 pt-6" aria-busy="true">
      <p className="sr-only" role="status">
        Chargement…
      </p>
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-40 w-full" />
      <Skeleton className="h-40 w-full" />
    </div>
  )
}
