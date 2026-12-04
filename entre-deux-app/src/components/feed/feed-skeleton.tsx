import { Skeleton, SkeletonPost } from '@/components/ui'

/** Squelette du fil (fallback de <Suspense> et loading.tsx). */
export function FeedSkeleton({ composer = true, count = 3 }: { composer?: boolean; count?: number }) {
  return (
    <div className="flex flex-col gap-4" aria-busy="true">
      <p className="sr-only" role="status">
        Chargement du fil…
      </p>
      {composer ? (
        <div aria-hidden="true" className="rounded-card border border-line bg-surface p-4 sm:p-5">
          <Skeleton className="h-11 w-full rounded-field" />
          <div className="mt-4 flex justify-between">
            <Skeleton className="h-9 w-36 rounded-full" />
            <Skeleton className="h-11 w-28 rounded-full" />
          </div>
        </div>
      ) : null}
      {Array.from({ length: count }, (_, i) => (
        <SkeletonPost key={i} />
      ))}
    </div>
  )
}
