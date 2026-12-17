'use client'

import { REPORT_REASONS } from '@/components/report/report-dialog'
import type { ReportReason } from '@/lib/moderation/labels'

/** Libellé d'un motif de signalement (REPORT_REASONS vit dans un module client). */
export function ReasonText({ reason, withHint = false }: { reason: ReportReason; withHint?: boolean }) {
  const entry = REPORT_REASONS[reason]
  if (!entry) return <>{reason}</>
  return withHint ? (
    <>
      {entry.label} <span className="text-muted">({entry.hint})</span>
    </>
  ) : (
    <>{entry.label}</>
  )
}
