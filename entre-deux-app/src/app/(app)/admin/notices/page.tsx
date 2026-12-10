import { Suspense } from 'react'
import type { Metadata } from 'next'
import { Inbox } from 'lucide-react'
import { AdminFallback } from '@/components/admin/admin-fallback'
import { AdminHeader } from '@/components/admin/admin-header'
import { FollowUpEditor } from '@/components/admin/follow-up-editor'
import { NoticeCard } from '@/components/admin/notice-card'
import { ResendEmailButton } from '@/components/admin/resend-email-button'
import { Page } from '@/components/shell'
import { Badge, Card, EmptyState } from '@/components/ui'
import { formatDateTimeFr } from '@/lib/moderation/dates'
import { dsaContactEmail } from '@/lib/moderation/emails'
import { requireModerator } from '@/lib/moderation/guard'
import { NOTICE_REASON_LABELS, NOTICE_STATUS_LABELS, shortReference } from '@/lib/moderation/labels'
import { getNoticeQueue, getQueueCounts } from '@/lib/moderation/queries'

export const metadata: Metadata = { robots: { index: false, follow: false } }

export default function AdminNoticesPage() {
  return (
    <Page width="wide">
      <Suspense fallback={<AdminFallback />}>
        <NoticesQueue />
      </Suspense>
    </Page>
  )
}

async function NoticesQueue() {
  const context = await requireModerator()
  const [{ open, pendingEmails, recentClosed, media }, counts] = await Promise.all([getNoticeQueue(context), getQueueCounts(context)])
  const contactEmail = dsaContactEmail()

  return (
    <>
      <AdminHeader
        title="Notices publiques"
        description="Signalements envoyés depuis /signaler, avec ou sans compte (article 16 du DSA). Décision motivée et envoyée par e-mail."
        counts={counts}
      />

      {open.length === 0 ? (
        <EmptyState icon={Inbox} tone="sky" title="Aucune notice en attente" />
      ) : (
        <ol className="flex flex-col gap-4">
          {open.map((notice) => (
            <li key={notice.id}>
              <NoticeCard notice={notice} media={media} contactEmail={contactEmail} />
            </li>
          ))}
        </ol>
      )}

      {pendingEmails.length > 0 ? (
        <section aria-labelledby="emails-titre" className="mt-10">
          <h2 id="emails-titre" className="text-lg font-bold text-ink">
            E-mails de décision à renvoyer
          </h2>
          <p className="mt-1 text-sm text-muted">La décision est prise, mais l’e-mail n’est pas parti (art. 16 §5 : la personne doit être informée).</p>
          <ul className="mt-3 flex flex-col gap-2">
            {pendingEmails.map((notice) => (
              <li key={notice.id} className="flex flex-wrap items-center gap-3 rounded-card border border-line p-3 text-sm">
                <span className="font-semibold text-ink">Notice {shortReference(notice.id)}</span>
                <span className="text-muted">traitée le {formatDateTimeFr(notice.resolvedAt)}</span>
                <ResendEmailButton noticeId={notice.id} kind="decision" />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="traitees-titre" className="mt-10 pb-10">
        <h2 id="traitees-titre" className="text-lg font-bold text-ink">
          Notices traitées récemment
        </h2>
        {recentClosed.length === 0 ? (
          <p className="mt-2 text-sm text-muted">Aucune pour l’instant.</p>
        ) : (
          <ul className="mt-3 flex flex-col gap-3">
            {recentClosed.map((notice) => (
              <li key={notice.id}>
                <Card padding="sm">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-semibold text-ink">Notice {shortReference(notice.id)}</span>
                    <Badge size="sm" tone={notice.status === 'actioned' ? 'success' : 'neutral'}>
                      {NOTICE_STATUS_LABELS[notice.status]}
                    </Badge>
                    <span className="text-muted">
                      {NOTICE_REASON_LABELS[notice.reason]} · traitée le {formatDateTimeFr(notice.resolvedAt)}
                    </span>
                    {notice.legalHold ? (
                      <Badge size="sm" tone="warning">
                        Gelée
                      </Badge>
                    ) : null}
                  </div>
                  <details className="mt-2">
                    <summary className="cursor-pointer text-sm font-semibold text-ink">Réponse envoyée et suivi légal</summary>
                    <p className="mt-2 whitespace-pre-wrap break-words text-sm text-ink">{notice.decisionNote}</p>
                    <p className="mt-1 text-xs text-muted">
                      {notice.decisionNotifiedAt
                        ? `E-mail envoyé le ${formatDateTimeFr(notice.decisionNotifiedAt)}`
                        : notice.reporterEmail
                          ? 'E-mail non envoyé'
                          : 'Sans e-mail'}
                    </p>
                    <div className="mt-3">
                      <FollowUpEditor
                        kind="notice"
                        noticeId={notice.id}
                        initial={{
                          authoritiesNotified: notice.authoritiesNotifiedAt !== null,
                          authoritiesNote: notice.authoritiesNote,
                          legalHold: notice.legalHold,
                        }}
                      />
                    </div>
                  </details>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  )
}
