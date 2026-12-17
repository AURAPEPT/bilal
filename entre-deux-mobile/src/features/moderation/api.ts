// Propriétaire : MOBILE-SOCIAL
/**
 * Modération vue par le membre (lecture seule), comme getMyModeration (src/lib/moderation/member.ts)
 * du site : décisions qui le visent (`moderation_actions`, hors « classé sans suite ») et suivi de
 * ses signalements (`reports`). RLS : chaque ligne n'est lisible que par la personne concernée.
 */
import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/lib/auth'
import { queryKeys } from '@/lib/query'
import { supabase } from '@/lib/supabase'
import type { Json } from '@/shared/database.types'
import type { GroundType, ModerationActionType, ReportReason, ReportStatus, ReportTarget } from '@/shared/moderation/labels'

export const MEMBER_PAGE_LIMIT = 50
/** Plainte auprès de l'Arcom (règlement sur les services numériques), comme le site. */
export const ARCOM_COMPLAINT_URL = 'https://www.arcom.fr/alertez-nous'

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

export type MyModeration = {
  decisions: MemberDecision[]
  reports: MemberReport[]
  decisionsTruncated: boolean
  reportsTruncated: boolean
}

const longDateTime = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Europe/Paris',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

function toDate(value: string | null | undefined): Date | null {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

/** « 3 décembre 2026 à 14:05 » (heure de Paris, comme les exposés des motifs). */
export function formatDateTimeFr(value: string | null | undefined): string {
  const date = toDate(value)
  return date ? longDateTime.format(date) : ''
}

/** Suspension définitive : convention du projet = 31/12/9999. */
export function isPermanentSuspension(value: string | null | undefined): boolean {
  const date = toDate(value)
  return date !== null && date.getUTCFullYear() >= 9999
}

export function describeSuspensionEnd(value: string | null | undefined): string {
  if (isPermanentSuspension(value)) return 'définitive (sans date de fin)'
  const text = formatDateTimeFr(value)
  return text ? `jusqu’au ${text}` : 'date inconnue'
}

/** Extrait d'une ligne de la copie du contenu signalé (titre — texte), ou null. */
export function snapshotExcerpt(snapshot: Json | null | undefined, max = 120): string | null {
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) return null
  const pick = (...keys: string[]) => {
    for (const key of keys) {
      const value = snapshot[key]
      if (typeof value === 'string' && value.trim()) return value
    }
    return null
  }
  const source = [pick('title', 'name', 'display_name'), pick('body', 'description', 'bio')].filter(Boolean).join(' — ')
   
  const flat = source.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!flat) return null
  return flat.length > max ? `${flat.slice(0, Math.max(1, max - 1)).trimEnd()}…` : flat
}

export async function fetchMyModeration(userId: string): Promise<MyModeration> {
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
  if (decisions.error) throw decisions.error
  if (reports.error) throw reports.error
  const decisionRows = decisions.data ?? []
  const reportRows = reports.data ?? []
  return {
    decisions: decisionRows.slice(0, MEMBER_PAGE_LIMIT).map((row) => ({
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
    reports: reportRows.slice(0, MEMBER_PAGE_LIMIT).map((row) => ({
      id: row.id,
      targetType: row.target_type,
      reason: row.reason,
      status: row.status,
      resolvedAt: row.resolved_at,
      resolutionNote: row.resolution_note,
      createdAt: row.created_at,
      excerpt: snapshotExcerpt(row.content_snapshot),
    })),
    decisionsTruncated: decisionRows.length > MEMBER_PAGE_LIMIT,
    reportsTruncated: reportRows.length > MEMBER_PAGE_LIMIT,
  }
}

export function useMyModeration() {
  const { user } = useAuth()
  const userId = user?.id ?? ''
  return useQuery({ queryKey: queryKeys.moderation.mine(), queryFn: () => fetchMyModeration(userId), enabled: Boolean(userId) })
}
