import { Skeleton, SkeletonPost } from '@/components/ui'

/** Cartes de groupes en chargement. */
export function CommunityGridSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex gap-3 rounded-card border border-line bg-surface p-4">
          <Skeleton circle className="size-12 shrink-0" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-3.5 w-4/5" />
            <Skeleton className="h-3.5 w-1/3" />
          </div>
        </div>
      ))}
    </div>
  )
}

/** Page /groupes en chargement (sections « Mes groupes » et « Découvrir »). */
export function GroupsSkeleton() {
  return (
    <div className="flex flex-col gap-8 pt-2" aria-busy="true">
      <p role="status" className="sr-only">
        Chargement des groupes…
      </p>
      <Skeleton className="h-6 w-40" />
      <CommunityGridSkeleton count={2} />
      <Skeleton className="h-6 w-32" />
      <CommunityGridSkeleton />
    </div>
  )
}

/** En-tête d'un groupe + contenu en chargement. */
export function CommunityPageSkeleton() {
  return (
    <div className="flex flex-col gap-5 pt-6" aria-busy="true">
      <p role="status" className="sr-only">
        Chargement du groupe…
      </p>
      <div className="flex items-start gap-4">
        <Skeleton circle className="size-16 shrink-0" />
        <div className="flex flex-1 flex-col gap-2 pt-1">
          <Skeleton className="h-7 w-2/3" />
          <Skeleton className="h-4 w-1/3" />
        </div>
      </div>
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-11 w-48 rounded-full" />
      <CommunityContentSkeleton />
    </div>
  )
}

/** Contenu d'un onglet de groupe en chargement. */
export function CommunityContentSkeleton() {
  return (
    <div className="flex flex-col gap-4 pt-2" aria-hidden="true">
      <SkeletonPost />
      <SkeletonPost />
    </div>
  )
}
