import 'server-only'

import { activeSuspension } from '@/lib/posts/suspension'
import { createClient } from '@/lib/supabase/server'
import type { GroundType, ModerationActionType, ReportReason, ReportStatus, ReportTarget } from './labels'
import { parseSnapshot, snapshotExcerpt } from './snapshot'

/*
 * Page /moderation d'un membre (client de SA session, RLS) : décisions qui le concernent
 * (hors classements sans suite, que la base ne lui montre pas) et ses propres signalements.
 * Colonnes explicites ; jamais moderator_id, reporter_id, resolved_by ni legal_hold.
 */

export type MemberDecision = {
  id: string
  action: ModerationActionType
  targetType: ReportTarget
  reasonCategory: ReportReason
  groundType: GroundType
  groundReference: string
  automated: boolean
  statement: string
  suspendedUntil: string | null
  createdAt: string
}

export type MemberReport = {
  id: string
  targetType: ReportTarget
  reason: ReportReason
  status: ReportStatus
  resolvedAt: string | null
  resolutionNote: string | null
  createdAt: string
  excerpt: string | null
}

export const MEMBER_PAGE_LIMIT = 50

export async function getMyModeration(userId: string, suspendedUntil: string | null): Promise<{
  decisions: MemberDecision[]
  reports: MemberReport[]
  decisionsTruncated: boolean
  reportsTruncated: boolean
  /** Fin de la suspension en cours (ISO), ou null. */
  activeSuspensionUntil: string | null
}> {
  const supabase = await createClient()
  const [decisions, reports] = await Promise.all([
    supabase
      .from('moderation_actions')
      .select('id, action, target_type, reason_category, ground_type, ground_reference, automated, statement, suspended_until, created_at')
      .eq('target_user_id', userId)
      .neq('action', 'report_dismissed')
      .order('created_at', { ascending: false })
      .limit(MEMBER_PAGE_LIMIT + 1),
    supabase
      .from('reports')
      .select('id, target_type, reason, status, resolved_at, resolution_note, created_at, content_snapshot')
      .eq('reporter_id', userId)
      .order('created_at', { ascending: false })
      .limit(MEMBER_PAGE_LIMIT + 1),
  ])
  if (decisions.error || reports.error) throw new Error('Lecture des décisions impossible')

  const until = activeSuspension(suspendedUntil)
  return {
    decisions: (decisions.data ?? []).slice(0, MEMBER_PAGE_LIMIT).map((row) => ({
      id: row.id,
      action: row.action,
      targetType: row.target_type,
      reasonCategory: row.reason_category,
      groundType: row.ground_type,
      groundReference: row.ground_reference,
      automated: row.automated,
      statement: row.statement,
      suspendedUntil: row.suspended_until,
      createdAt: row.created_at,
    })),
    reports: (reports.data ?? []).slice(0, MEMBER_PAGE_LIMIT).map((row) => ({
      id: row.id,
      targetType: row.target_type,
      reason: row.reason,
      status: row.status,
      resolvedAt: row.resolved_at,
      resolutionNote: row.resolution_note,
      createdAt: row.created_at,
      excerpt: snapshotExcerpt(parseSnapshot(row.content_snapshot), 120),
    })),
    decisionsTruncated: (decisions.data ?? []).length > MEMBER_PAGE_LIMIT,
    reportsTruncated: (reports.data ?? []).length > MEMBER_PAGE_LIMIT,
    activeSuspensionUntil: until ? until.toISOString() : null,
  }
}
