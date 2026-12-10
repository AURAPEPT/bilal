import { Suspense } from 'react'
import type { Metadata } from 'next'
import { UserCheck } from 'lucide-react'
import { AdminFallback } from '@/components/admin/admin-fallback'
import { AdminHeader } from '@/components/admin/admin-header'
import { LiftSuspensionButton } from '@/components/admin/lift-suspension-button'
import { ReasonText } from '@/components/admin/reason-text'
import { Page } from '@/components/shell'
import { Card, EmptyState, UserChip } from '@/components/ui'
import { describeSuspensionEnd, formatDateTimeFr } from '@/lib/moderation/dates'
import { requireModerator } from '@/lib/moderation/guard'
import { getQueueCounts, getSuspendedAccounts } from '@/lib/moderation/queries'

export const metadata: Metadata = { robots: { index: false, follow: false } }

export default function AdminSuspensionsPage() {
  return (
    <Page width="wide">
      <Suspense fallback={<AdminFallback />}>
        <SuspensionsContent />
      </Suspense>
    </Page>
  )
}

async function SuspensionsContent() {
  const context = await requireModerator()
  const [accounts, counts] = await Promise.all([getSuspendedAccounts(context), getQueueCounts(context)])

  return (
    <>
      <AdminHeader
        title="Comptes suspendus"
        description="Suspensions en cours, de la plus proche de sa fin à la plus lointaine. Une levée est une décision motivée, envoyée à la personne."
        counts={counts}
      />
      {accounts.length === 0 ? (
        <EmptyState icon={UserCheck} tone="mint" title="Aucun compte suspendu" />
      ) : (
        <ul className="flex flex-col gap-3 pb-10">
          {accounts.map((account) => (
            <li key={account.id}>
              <Card padding="sm" className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 flex-col gap-1">
                  <UserChip
                    user={{ username: account.username, displayName: account.displayName, avatarUrl: account.avatarUrl }}
                    size="sm"
                    href={`/u/${account.username}`}
                  />
                  <p className="text-sm text-ink">Suspension {describeSuspensionEnd(account.suspendedUntil)}</p>
                  {account.lastDecision ? (
                    <p className="text-xs text-muted">
                      Dernière décision : <ReasonText reason={account.lastDecision.reasonCategory} />, le{' '}
                      {formatDateTimeFr(account.lastDecision.createdAt)}
                    </p>
                  ) : null}
                </div>
                <LiftSuspensionButton userId={account.id} username={account.username} />
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
