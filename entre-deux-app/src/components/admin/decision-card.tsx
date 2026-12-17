import { Badge, Card, type BadgeTone } from '@/components/ui'
import { describeSuspensionEnd, formatDateTimeFr } from '@/lib/moderation/dates'
import { ACTION_LABELS, GROUND_LABELS, TARGET_LABELS, type ModerationActionType } from '@/lib/moderation/labels'
import type { DecisionView } from '@/lib/moderation/queries'
import { DecisionHoldSwitch } from './decision-hold-switch'
import { FollowUpEditor } from './follow-up-editor'
import { ReasonText } from './reason-text'
import { SnapshotContent } from './snapshot-view'
import { TargetPersonChip } from './target-person'

const ACTION_TONES: Record<ModerationActionType, BadgeTone> = {
  content_removed: 'danger',
  account_suspended: 'danger',
  warning: 'warning',
  suspension_lifted: 'success',
  report_dismissed: 'neutral',
}

/** Décision du journal (historique) : exposé, copie, gel, suivi légal. */
export function DecisionCard({ decision, media }: { decision: DecisionView; media: Record<string, string> }) {
  const headingId = `decision-${decision.id}`
  return (
    <Card as="article" aria-labelledby={headingId}>
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={ACTION_TONES[decision.action]} variant="solid">
            {ACTION_LABELS[decision.action]}
          </Badge>
          <h2 id={headingId} className="text-base font-bold text-ink">
            {TARGET_LABELS[decision.targetType]}
          </h2>
          <span className="text-sm text-muted">{formatDateTimeFr(decision.createdAt)}</span>
          {decision.legalHold ? (
            <Badge tone="warning" size="sm">
              Gelée
            </Badge>
          ) : null}
        </div>
        <TargetPersonChip person={decision.person} />
      </header>

      <dl className="mt-3 grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
        <dt className="font-semibold text-muted">Catégorie</dt>
        <dd>
          <ReasonText reason={decision.reasonCategory} />
        </dd>
        <dt className="font-semibold text-muted">Fondement</dt>
        <dd className="break-words">
          {GROUND_LABELS[decision.groundType]} — {decision.groundReference}
        </dd>
        {decision.suspendedUntil ? (
          <>
            <dt className="font-semibold text-muted">Suspension</dt>
            <dd>{describeSuspensionEnd(decision.suspendedUntil)}</dd>
          </>
        ) : null}
        <dt className="font-semibold text-muted">Outil automatisé</dt>
        <dd>{decision.automated ? 'oui' : 'non'}</dd>
        {decision.authoritiesNotifiedAt ? (
          <>
            <dt className="font-semibold text-muted">Autorités</dt>
            <dd className="break-words">
              transmis le {formatDateTimeFr(decision.authoritiesNotifiedAt)}
              {decision.authoritiesNote ? ` — ${decision.authoritiesNote}` : ''}
            </dd>
          </>
        ) : null}
      </dl>

      <div className="mt-3 flex flex-col gap-2">
        <details className="rounded-card border border-line p-3">
          <summary className="cursor-pointer text-sm font-bold text-ink">
            {decision.action === 'report_dismissed' ? 'Message envoyé aux personnes qui ont signalé' : 'Exposé des motifs'}
          </summary>
          <p className="mt-2 whitespace-pre-wrap break-words text-sm text-ink">{decision.statement}</p>
        </details>
        {decision.snapshot ? (
          <details className="rounded-card border border-line p-3">
            <summary className="cursor-pointer text-sm font-bold text-ink">Copie du contenu au moment de la décision</summary>
            <div className="mt-2">
              <SnapshotContent view={decision.snapshot} media={media} />
            </div>
          </details>
        ) : null}
        <details className="rounded-card border border-line p-3">
          <summary className="cursor-pointer text-sm font-bold text-ink">Suivi légal</summary>
          <div className="mt-3 flex flex-col gap-4">
            <DecisionHoldSwitch actionId={decision.id} initial={decision.legalHold} />
            {decision.reportsCount > 0 ? (
              <FollowUpEditor
                kind="target"
                targetType={decision.targetType}
                targetId={decision.targetId}
                initial={{
                  authoritiesNotified: decision.authoritiesNotifiedAt !== null,
                  authoritiesNote: decision.authoritiesNote,
                  legalHold: decision.reportsLegalHold,
                }}
              />
            ) : (
              <p className="text-sm text-muted">
                Aucun signalement de membre sur ce contenu (notice publique, injonction ou levée) : le suivi d’une notice se
                fait dans l’onglet « Notices ».
              </p>
            )}
          </div>
        </details>
      </div>
    </Card>
  )
}
