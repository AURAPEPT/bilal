import { Suspense } from 'react'
import type { Metadata } from 'next'
import { ShieldCheck } from 'lucide-react'
import { AdminFallback } from '@/components/admin/admin-fallback'
import { AdminHeader } from '@/components/admin/admin-header'
import { ReportGroupCard } from '@/components/admin/report-group-card'
import { Page } from '@/components/shell'
import { EmptyState } from '@/components/ui'
import { dsaContactEmail } from '@/lib/moderation/emails'
import { requireModerator } from '@/lib/moderation/guard'
import { getOpenReportGroups, getQueueCounts } from '@/lib/moderation/queries'

// Métadonnées neutres : la page ne doit rien révéler à qui n'est pas modérateur (404).
export const metadata: Metadata = { robots: { index: false, follow: false } }

export default function AdminReportsPage() {
  return (
    <Page width="wide">
      <Suspense fallback={<AdminFallback />}>
        <ReportsQueue />
      </Suspense>
    </Page>
  )
}

async function ReportsQueue() {
  const context = await requireModerator()
  const [{ groups, truncated, media }, counts] = await Promise.all([getOpenReportGroups(context), getQueueCounts(context)])
  const contactEmail = dsaContactEmail()

  return (
    <>
      <AdminHeader
        title="Signalements des membres"
        description="Regroupés par contenu ; motifs graves en premier, puis du plus ancien au plus récent."
        counts={counts}
      />
      {groups.length === 0 ? (
        <EmptyState icon={ShieldCheck} tone="mint" title="Aucun signalement en attente" description="Tout est traité. Pense à vérifier les notices." />
      ) : (
        <ol className="flex flex-col gap-4 pb-10">
          {groups.map((group) => (
            <li key={group.key}>
              <ReportGroupCard group={group} media={media} contactEmail={contactEmail} />
            </li>
          ))}
        </ol>
      )}
      {truncated ? (
        <p role="note" className="pb-10 text-sm text-muted">
          Seuls les 500 signalements les plus anciens sont affichés : traite-les pour voir la suite.
        </p>
      ) : null}
    </>
  )
}
