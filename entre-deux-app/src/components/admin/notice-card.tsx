import { ExternalLink, Mail, ShieldAlert } from 'lucide-react'
import { Badge, Card, RelativeTime } from '@/components/ui'
import { formatDateTimeFr } from '@/lib/moderation/dates'
import { NOTICE_REASON_LABELS, shortReference, TARGET_LABELS } from '@/lib/moderation/labels'
import type { NoticeResolution, NoticeView } from '@/lib/moderation/queries'
import { NoticeDecisionForm } from './decision-form'
import { ResendEmailButton } from './resend-email-button'
import { SnapshotContent } from './snapshot-view'
import { TargetPersonChip } from './target-person'

/** Notice publique ouverte (art. 16) : contenu retrouvé à partir de l'adresse + décision. */
export function NoticeCard({
  notice,
  media,
  contactEmail,
}: {
  notice: NoticeView & { resolution: NoticeResolution }
  media: Record<string, string>
  contactEmail: string | null
}) {
  const headingId = `notice-${notice.id}`
  const resolution = notice.resolution
  const candidates = resolution.ok ? resolution.candidates : []

  return (
    <Card as="article" aria-labelledby={headingId} className={notice.grave ? 'border-2 border-danger' : undefined}>
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {notice.grave ? (
            <Badge tone="danger" variant="solid" icon={ShieldAlert}>
              Prioritaire
            </Badge>
          ) : null}
          <h2 id={headingId} className="text-base font-bold text-ink">
            Notice {shortReference(notice.id)}
          </h2>
          <span className="text-sm text-muted">
            reçue <RelativeTime date={notice.createdAt} /> ({formatDateTimeFr(notice.createdAt)})
          </span>
        </div>
        <p className="text-sm font-semibold text-ink">{NOTICE_REASON_LABELS[notice.reason]}</p>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {notice.reporterEmail ? (
            notice.acknowledgedAt ? (
              <Badge tone="success" size="sm" icon={Mail}>
                Accusé de réception envoyé
              </Badge>
            ) : (
              <>
                <Badge tone="warning" size="sm" icon={Mail}>
                  Accusé de réception non envoyé
                </Badge>
                <ResendEmailButton noticeId={notice.id} kind="acknowledgement" />
              </>
            )
          ) : (
            <Badge size="sm">Sans e-mail (pas de réponse possible)</Badge>
          )}
        </div>
      </header>

      <div className="mt-4 flex flex-col gap-3">
        <div className="flex flex-col gap-1 text-sm">
          <p className="font-semibold text-ink">Adresse signalée</p>
          <p className="break-all rounded-field bg-surface-2 px-3 py-2 font-mono text-xs text-ink">{notice.targetUrl}</p>
        </div>
        <div className="flex flex-col gap-1 text-sm">
          <p className="font-semibold text-ink">Explication de la personne</p>
          <p className="whitespace-pre-wrap break-words text-ink">{notice.details}</p>
        </div>
        {notice.reporterName || notice.reporterEmail ? (
          <details className="text-sm">
            <summary className="cursor-pointer font-semibold text-ink">Coordonnées (ne jamais les communiquer à la personne signalée)</summary>
            <p className="mt-2 text-ink">
              {notice.reporterName ?? 'Nom non indiqué'}
              {notice.reporterEmail ? ` · ${notice.reporterEmail}` : ''}
            </p>
          </details>
        ) : null}

        {resolution.ok ? (
          <section aria-label="Contenu retrouvé" className="flex flex-col gap-3">
            <a
              href={resolution.ref.path}
              target="_blank"
              rel="noopener noreferrer"
              className="link inline-flex items-center gap-1 self-start text-sm font-semibold"
            >
              Ouvrir la page
              <ExternalLink aria-hidden="true" className="size-3.5" />
            </a>
            {candidates.map((candidate) => (
              <div key={`${candidate.type}:${candidate.id}`} className="flex flex-col gap-2 rounded-card border border-line p-3">
                <p className="text-sm font-semibold text-ink">
                  {TARGET_LABELS[candidate.type]}
                  {candidate.openReports > 0
                    ? ` · ${candidate.openReports === 1 ? '1 signalement de membre ouvert' : `${candidate.openReports} signalements de membres ouverts`}`
                    : ''}
                </p>
                <TargetPersonChip person={candidate.person} />
                <SnapshotContent view={candidate.snapshot} media={media} grave={notice.grave} />
              </div>
            ))}
          </section>
        ) : (
          <p role="note" className="rounded-field bg-warning-soft px-3 py-2 text-sm text-ink">
            {resolution.message}
          </p>
        )}

        <details className="rounded-card bg-surface-2 p-3" open={notice.grave}>
          <summary className="cursor-pointer text-[0.9375rem] font-bold text-ink">Prendre une décision</summary>
          <div className="mt-4">
            <NoticeDecisionForm
              noticeId={notice.id}
              noticeReason={notice.reason}
              candidates={candidates.map((candidate) => ({
                type: candidate.type,
                id: candidate.id,
                createdAt: candidate.snapshot.createdAt,
                excerpt: candidate.excerpt,
                username: candidate.snapshot.username ?? candidate.person?.username ?? null,
                hasPerson: candidate.person !== null,
                label: `${TARGET_LABELS[candidate.type]}${candidate.person ? ` de @${candidate.person.username}` : ''}${
                  candidate.snapshot.createdAt ? ` (${formatDateTimeFr(candidate.snapshot.createdAt)})` : ''
                }`,
              }))}
              hasEmail={notice.reporterEmail !== null}
              contactEmail={contactEmail}
              followUp={{
                authoritiesNotified: notice.authoritiesNotifiedAt !== null,
                authoritiesNote: notice.authoritiesNote,
                legalHold: notice.legalHold,
              }}
            />
          </div>
        </details>
      </div>
    </Card>
  )
}
