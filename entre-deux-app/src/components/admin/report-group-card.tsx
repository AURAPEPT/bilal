import { ExternalLink, Flag, ShieldAlert } from 'lucide-react'
import { Badge, Card, RelativeTime } from '@/components/ui'
import { formatDateTimeFr } from '@/lib/moderation/dates'
import { isGraveReason, TARGET_LABELS } from '@/lib/moderation/labels'
import type { ReportGroup } from '@/lib/moderation/queries'
import { snapshotHref } from '@/lib/moderation/snapshot'
import { ReportDecisionForm } from './decision-form'
import { ReasonText } from './reason-text'
import { SnapshotContent } from './snapshot-view'
import { TargetPersonChip } from './target-person'

/** Un contenu signalé (tous ses signalements ouverts) et le formulaire de décision. */
export function ReportGroupCard({
  group,
  media,
  contactEmail,
}: {
  group: ReportGroup
  media: Record<string, string>
  contactEmail: string | null
}) {
  const href = group.snapshot ? snapshotHref(group.snapshot) : null
  const headingId = `groupe-${group.targetId}`

  return (
    <Card as="article" aria-labelledby={headingId} className={group.grave ? 'border-2 border-danger' : undefined}>
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {group.grave ? (
            <Badge tone="danger" variant="solid" icon={ShieldAlert}>
              Prioritaire
            </Badge>
          ) : null}
          <h2 id={headingId} className="text-base font-bold text-ink">
            {TARGET_LABELS[group.targetType]}
          </h2>
          <Badge icon={Flag}>{group.reports.length === 1 ? '1 signalement' : `${group.reports.length} signalements`}</Badge>
          <span className="text-sm text-muted">
            premier <RelativeTime date={group.firstAt} />
            {group.reports.length > 1 ? (
              <>
                {' '}
                · dernier <RelativeTime date={group.lastAt} />
              </>
            ) : null}
          </span>
        </div>
        <ul className="flex flex-wrap gap-1.5" aria-label="Motifs">
          {group.reasons.map((item) => (
            <li key={item.reason}>
              <Badge tone={isGraveReason(item.reason) ? 'danger' : 'neutral'} size="sm">
                <ReasonText reason={item.reason} />
                {item.count > 1 ? ` ×${item.count}` : ''}
              </Badge>
            </li>
          ))}
        </ul>
        <TargetPersonChip person={group.person} priorDecisions={group.priorDecisions} />
      </header>

      <div className="mt-4 flex flex-col gap-3">
        <SnapshotContent view={group.snapshot} media={media} grave={group.grave} />
        {group.snapshotsDiffer ? (
          <p className="text-sm text-muted">Le contenu a changé entre deux signalements : la copie la plus récente est affichée.</p>
        ) : null}
        {href ? (
          <a href={href} target="_blank" rel="noopener noreferrer" className="link inline-flex items-center gap-1 self-start text-sm font-semibold">
            Voir en ligne (s’il existe encore)
            <ExternalLink aria-hidden="true" className="size-3.5" />
          </a>
        ) : null}

        <details className="rounded-card border border-line p-3">
          <summary className="cursor-pointer text-sm font-bold text-ink">
            Détail des signalements (identité des personnes non affichée)
          </summary>
          <ol className="mt-3 flex flex-col gap-3">
            {group.reports.map((report) => (
              <li key={report.id} className="text-sm text-ink">
                <p className="font-semibold">
                  <ReasonText reason={report.reason} /> <span className="font-normal text-muted">· {formatDateTimeFr(report.createdAt)}</span>
                </p>
                {report.details ? <p className="mt-1 whitespace-pre-wrap break-words text-muted">{report.details}</p> : null}
              </li>
            ))}
          </ol>
        </details>

        {group.authoritiesNotifiedAt ? (
          <p className="text-sm text-ink">
            Transmis aux autorités le {formatDateTimeFr(group.authoritiesNotifiedAt)}
            {group.authoritiesNote ? ` — ${group.authoritiesNote}` : ''}.
          </p>
        ) : null}

        <details className="group rounded-card bg-surface-2 p-3" open={group.grave}>
          <summary className="cursor-pointer text-[0.9375rem] font-bold text-ink">Prendre une décision</summary>
          <div className="mt-4">
            <ReportDecisionForm
              reportId={group.firstReportId}
              target={{
                type: group.targetType,
                id: group.targetId,
                createdAt: group.snapshot?.createdAt ?? null,
                excerpt: group.excerpt,
                username: group.snapshot?.username ?? group.person?.username ?? null,
              }}
              mainReason={group.mainReason}
              hasPerson={group.targetUserId !== null}
              contactEmail={contactEmail}
              followUp={{
                authoritiesNotified: group.authoritiesNotifiedAt !== null,
                authoritiesNote: group.authoritiesNote,
                legalHold: group.legalHold,
              }}
              grave={group.grave}
            />
          </div>
        </details>
      </div>
    </Card>
  )
}
