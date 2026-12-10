import { Suspense } from 'react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { CommunitySettings } from '@/components/communities/community-settings'
import { CommunityContentSkeleton } from '@/components/communities/community-skeletons'
import { RichText } from '@/components/post/rich-text'
import { ReportButton } from '@/components/report/report-dialog'
import { requireProfile } from '@/lib/auth'
import { getCommunityBySlug } from '@/lib/communities/queries'
import { canManageCommunity, membersLabel, VISIBILITY_HINTS, VISIBILITY_LABELS } from '@/lib/communities/types'

export const metadata: Metadata = { title: 'À propos du groupe' }

type Params = Promise<{ slug: string }>

const createdFormat = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'Europe/Paris' })

export default function CommunityAboutPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<CommunityContentSkeleton />}>
      <About params={params} />
    </Suspense>
  )
}

async function About({ params }: { params: Params }) {
  const [{ slug }] = await Promise.all([params, requireProfile()])
  const community = await getCommunityBySlug(slug)
  if (!community) notFound()
  const manages = canManageCommunity(community)

  return (
    <div className="flex flex-col gap-10">
      <section aria-labelledby="titre-a-propos" className="flex flex-col gap-4">
        <h2 id="titre-a-propos" className="text-lg font-extrabold text-ink">
          À propos
        </h2>
        {community.description ? (
          <RichText text={community.description} className="text-[0.9375rem] text-ink" />
        ) : (
          <p className="text-sm text-muted">Pas encore de description.</p>
        )}
        <dl className="grid gap-3 rounded-card bg-surface-2 p-4 text-sm sm:grid-cols-3">
          <div>
            <dt className="font-bold text-ink">Visibilité</dt>
            <dd className="text-muted">
              {VISIBILITY_LABELS[community.visibility]} — {VISIBILITY_HINTS[community.visibility]}
            </dd>
          </div>
          <div>
            <dt className="font-bold text-ink">Membres</dt>
            <dd className="text-muted">{membersLabel(community.member_count)}</dd>
          </div>
          <div>
            <dt className="font-bold text-ink">Créé le</dt>
            <dd className="text-muted">
              <time dateTime={community.created_at}>{createdFormat.format(new Date(community.created_at))}</time>
            </dd>
          </div>
        </dl>
        <p className="text-sm text-muted">
          Un problème avec ce groupe (arnaque, harcèlement, contenu illégal) ?{' '}
          <ReportButton
            targetType="community"
            targetId={community.id}
            targetLabel={`le groupe « ${community.name} »`}
            variant="text"
            className="align-baseline"
          >
            Signaler le groupe
          </ReportButton>
        </p>
      </section>

      {manages ? (
        <section aria-labelledby="titre-reglages" className="flex flex-col gap-4">
          <h2 id="titre-reglages" className="text-lg font-extrabold text-ink">
            Réglages du groupe
          </h2>
          <CommunitySettings community={community} isOwner={community.my_role === 'owner'} />
        </section>
      ) : null}
    </div>
  )
}
