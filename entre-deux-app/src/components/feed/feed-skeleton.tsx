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

/** Squelette de la page d'un post (titre, post, commentaires). */
export function PostDetailSkeleton() {
  return (
    <div aria-busy="true">
      <p className="sr-only" role="status">
        Chargement du post…
      </p>
      <div className="py-6" aria-hidden="true">
        <Skeleton className="h-8 w-48" />
      </div>
      <div className="flex flex-col gap-6" aria-hidden="true">
        <SkeletonPost />
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-24 w-full rounded-card" />
      </div>
    </div>
  )
}

/** Squelette d'une liste d'offres. */
export function OffersSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="flex flex-col gap-4" aria-busy="true">
      <p className="sr-only" role="status">
        Chargement des bons plans…
      </p>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} aria-hidden="true" className="rounded-card border border-line bg-surface p-4 sm:p-5">
          <Skeleton className="h-6 w-20 rounded-[0.6rem]" />
          <Skeleton className="mt-3 h-5 w-3/4" />
          <Skeleton className="mt-2 h-3.5 w-1/2" />
          <Skeleton className="mt-4 h-16 w-full" />
          <Skeleton className="mt-4 h-9 w-40 rounded-full" />
        </div>
      ))}
    </div>
  )
}
