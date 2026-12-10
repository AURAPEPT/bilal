import 'server-only'

import type { Json } from '@/lib/database.types'
import { avatarUrl } from '@/lib/media/avatar'
import { createAdminClient } from '@/lib/supabase/admin'
import type { ModeratorContext } from './guard'
import {
  isGraveReason,
  reasonPriority,
  type GroundType,
  type ModerationActionType,
  type NoticeReason,
  type ReportReason,
  type ReportStatus,
  type ReportTarget,
} from './labels'
import { parseSnapshot, snapshotExcerpt, type MediaRef, type SnapshotView } from './snapshot'
import { signModerationMedia } from './storage'
import { parseSiteContentUrl, type SiteContentRef } from './targets'

/*
 * Lectures du back-office /admin. Toutes exigent le ModeratorContext (garde is_moderator()).
 * - signalements, décisions, notices : client de la session du modérateur (RLS is_moderator()),
 *   colonnes explicites (jamais select('*') sur reports / moderation_actions) ;
 * - client service_role (après la garde) : profils des personnes visées (même en cas de blocage
 *   entre le modérateur et elles), contenu visé par une notice (lecture directe d'un post, profil,
 *   groupe ou offre : jamais de conversation privée), URL signées des médias.
 * Aucune lecture de l'identité des signaleurs ni des modérateurs.
 */

export type TargetPerson = {
  id: string
  username: string
  displayName: string
  avatarUrl: string | null
  suspendedUntil: string | null
  /** Suspension en cours au moment de la lecture. */
  suspended: boolean
}

async function loadPeople(_context: ModeratorContext, ids: readonly (string | null)[]): Promise<Map<string, TargetPerson>> {
  const unique = [...new Set(ids.filter((id): id is string => typeof id === 'string'))]
  const people = new Map<string, TargetPerson>()
  if (unique.length === 0) return people
  const admin = createAdminClient()
  const now = Date.now()
  for (let i = 0; i < unique.length; i += 200) {
    const { data } = await admin
      .from('profiles')
      .select('id, username, display_name, avatar_path, suspended_until')
      .in('id', unique.slice(i, i + 200))
    for (const row of data ?? []) {
      people.set(row.id, {
        id: row.id,
        username: row.username,
        displayName: row.display_name,
        avatarUrl: avatarUrl(row.avatar_path),
        suspendedUntil: row.suspended_until,
        suspended: row.suspended_until !== null && Date.parse(row.suspended_until) > now,
      })
    }
  }
  return people
}

async function countPriorDecisions(context: ModeratorContext, userIds: readonly string[]): Promise<Map<string, number>> {
  const counts = new Map<string, number>()
  if (userIds.length === 0) return counts
  const { data } = await context.supabase
    .from('moderation_actions')
    .select('target_user_id')
    .in('target_user_id', [...new Set(userIds)].slice(0, 300))
    .neq('action', 'report_dismissed')
    .neq('action', 'suspension_lifted')
    .limit(3000)
  for (const row of data ?? []) {
    if (row.target_user_id) counts.set(row.target_user_id, (counts.get(row.target_user_id) ?? 0) + 1)
  }
  return counts
}

/* -------------------------------------------------------------------------- */
/* File des signalements des membres                                          */
/* -------------------------------------------------------------------------- */

export type ReportItem = {
  id: string
  reason: ReportReason
  details: string | null
  createdAt: string
}

export type ReportGroup = {
  key: string
  targetType: ReportTarget
  targetId: string
  reports: ReportItem[]
  reasons: { reason: ReportReason; count: number }[]
  /** Motif le plus fréquent (catégorie proposée par défaut). */
  mainReason: ReportReason
  grave: boolean
  priority: number
  firstAt: string
  lastAt: string
  snapshot: SnapshotView | null
  excerpt: string | null
  /** Le contenu a été modifié entre deux signalements (copies différentes). */
  snapshotsDiffer: boolean
  person: TargetPerson | null
  targetUserId: string | null
  priorDecisions: number
  authoritiesNotifiedAt: string | null
  authoritiesNote: string | null
  legalHold: boolean
  /** Signalement le plus ancien (report_id de la décision). */
  firstReportId: string
}

const QUEUE_LIMIT = 500

export async function getOpenReportGroups(context: ModeratorContext): Promise<{
  groups: ReportGroup[]
  truncated: boolean
  media: Record<string, string>
}> {
  const { data, error } = await context.supabase
    .from('reports')
    .select(
      'id, target_type, target_id, target_user_id, reason, details, content_snapshot, created_at, authorities_notified_at, authorities_note, legal_hold',
    )
    .eq('status', 'open')
    .order('created_at', { ascending: true })
    .limit(QUEUE_LIMIT)
  if (error) throw new Error('Lecture des signalements impossible')

  type Row = NonNullable<typeof data>[number]
  const byTarget = new Map<string, Row[]>()
  for (const row of data ?? []) {
    const key = `${row.target_type}:${row.target_id}`
    byTarget.set(key, [...(byTarget.get(key) ?? []), row])
  }

  const userIds = [...byTarget.values()].map((rows) => rows.find((r) => r.target_user_id)?.target_user_id ?? null)
  const [people, prior] = await Promise.all([
    loadPeople(context, userIds),
    countPriorDecisions(context, userIds.filter((id): id is string => id !== null)),
  ])

  const groups: ReportGroup[] = []
  for (const [key, rows] of byTarget) {
    const counts = new Map<ReportReason, number>()
    for (const row of rows) counts.set(row.reason, (counts.get(row.reason) ?? 0) + 1)
    const reasons = [...counts.entries()]
      .map(([reason, count]) => ({ reason, count }))
      .sort((a, b) => reasonPriority(a.reason) - reasonPriority(b.reason) || b.count - a.count)
    const latest = rows[rows.length - 1]
    const snapshot = parseSnapshot(latest.content_snapshot)
    const serialized = new Set(rows.map((row) => JSON.stringify(row.content_snapshot)))
    const targetUserId = rows.find((r) => r.target_user_id)?.target_user_id ?? null
    const notified = rows.find((r) => r.authorities_notified_at)
    groups.push({
      key,
      targetType: latest.target_type,
      targetId: latest.target_id,
      reports: rows.map((row) => ({ id: row.id, reason: row.reason, details: row.details, createdAt: row.created_at })),
      reasons,
      // Motif grave présent : il l'emporte ; sinon le motif le plus fréquent.
      mainReason: (reasons.find((r) => isGraveReason(r.reason)) ?? [...reasons].sort((a, b) => b.count - a.count)[0])?.reason ?? 'autre',
      grave: reasons.some((r) => isGraveReason(r.reason)),
      priority: Math.min(...reasons.map((r) => reasonPriority(r.reason))),
      firstAt: rows[0].created_at,
      lastAt: latest.created_at,
      snapshot,
      excerpt: snapshotExcerpt(snapshot, 160),
      snapshotsDiffer: serialized.size > 1,
      person: targetUserId ? (people.get(targetUserId) ?? null) : null,
      targetUserId,
      priorDecisions: targetUserId ? (prior.get(targetUserId) ?? 0) : 0,
      authoritiesNotifiedAt: notified?.authorities_notified_at ?? null,
      authoritiesNote: notified?.authorities_note ?? null,
      legalHold: rows.some((r) => r.legal_hold),
      firstReportId: rows[0].id,
    })
  }

  // Motifs graves en tête, puis le plus ancien signalement d'abord (premier arrivé, premier traité).
  groups.sort((a, b) => a.priority - b.priority || a.firstAt.localeCompare(b.firstAt))

  const refs: MediaRef[] = groups.flatMap((group) => group.snapshot?.media ?? [])
  const media = await signModerationMedia(context, refs)
  return { groups, truncated: (data ?? []).length >= QUEUE_LIMIT, media }
}

/* -------------------------------------------------------------------------- */
/* Notices publiques (art. 16)                                                */
/* -------------------------------------------------------------------------- */

export type NoticeCandidate = {
  type: ReportTarget
  id: string
  snapshot: SnapshotView
  excerpt: string | null
  person: TargetPerson | null
  /** Signalements de membres encore ouverts sur ce contenu. */
  openReports: number
}

export type NoticeResolution =
  | { ok: true; ref: SiteContentRef; candidates: NoticeCandidate[] }
  | { ok: false; message: string }

export type NoticeView = {
  id: string
  reason: NoticeReason
  details: string
  targetUrl: string
  reporterName: string | null
  reporterEmail: string | null
  status: ReportStatus
  decisionNote: string | null
  createdAt: string
  resolvedAt: string | null
  acknowledgedAt: string | null
  decisionNotifiedAt: string | null
  authoritiesNotifiedAt: string | null
  authoritiesNote: string | null
  legalHold: boolean
  priority: number
  grave: boolean
}

const NOTICE_COLUMNS =
  'id, reason, details, target_url, reporter_name, reporter_email, status, decision_note, created_at, resolved_at, acknowledged_at, decision_notified_at, authorities_notified_at, authorities_note, legal_hold'

type NoticeRow = {
  id: string
  reason: NoticeReason
  details: string
  target_url: string
  reporter_name: string | null
  reporter_email: string | null
  status: ReportStatus
  decision_note: string | null
  created_at: string
  resolved_at: string | null
  acknowledged_at: string | null
  decision_notified_at: string | null
  authorities_notified_at: string | null
  authorities_note: string | null
  legal_hold: boolean
}

function toNoticeView(row: NoticeRow): NoticeView {
  return {
    id: row.id,
    reason: row.reason,
    details: row.details,
    targetUrl: row.target_url,
    reporterName: row.reporter_name,
    reporterEmail: row.reporter_email,
    status: row.status,
    decisionNote: row.decision_note,
    createdAt: row.created_at,
    resolvedAt: row.resolved_at,
    acknowledgedAt: row.acknowledged_at,
    decisionNotifiedAt: row.decision_notified_at,
    authoritiesNotifiedAt: row.authorities_notified_at,
    authoritiesNote: row.authorities_note,
    legalHold: row.legal_hold,
    priority: reasonPriority(row.reason),
    grave: isGraveReason(row.reason),
  }
}

/** Notice par identifiant (Server Actions). */
export async function getNotice(context: ModeratorContext, id: string): Promise<NoticeView | null> {
  const { data } = await context.supabase.from('public_notices').select(NOTICE_COLUMNS).eq('id', id).maybeSingle()
  return data ? toNoticeView(data as NoticeRow) : null
}

/**
 * Contenu visé par une adresse du site, lu directement (client admin, après la garde) et mis au
 * format des copies. Pour un post : le post et ses commentaires (la notice peut viser un commentaire).
 */
export async function resolveSiteContent(context: ModeratorContext, ref: SiteContentRef): Promise<NoticeCandidate[]> {
  const admin = createAdminClient()
  const found: { type: ReportTarget; id: string; ownerId: string | null; raw: Record<string, Json | undefined> }[] = []

  if (ref.kind === 'post') {
    const { data: post } = await admin
      .from('posts')
      .select(
        'id, author_id, body, category, visibility, community_id, created_at, edited_at, post_media(path, kind, position), author:profiles!posts_author_id_fkey(username)',
      )
      .eq('id', ref.key)
      .maybeSingle()
    if (post) {
      const media = [...(post.post_media ?? [])].sort((a, b) => a.position - b.position).map((m) => ({ path: m.path, kind: m.kind }))
      found.push({
        type: 'post',
        id: post.id,
        ownerId: post.author_id,
        raw: {
          type: 'post',
          id: post.id,
          author_username: post.author?.username ?? null,
          body: post.body,
          category: post.category,
          visibility: post.visibility,
          community_id: post.community_id,
          created_at: post.created_at,
          edited_at: post.edited_at,
          media,
        },
      })
      const { data: comments } = await admin
        .from('comments')
        .select('id, post_id, author_id, body, created_at, author:profiles!comments_author_id_fkey(username)')
        .eq('post_id', post.id)
        .order('created_at', { ascending: true })
        .limit(50)
      for (const comment of comments ?? []) {
        found.push({
          type: 'comment',
          id: comment.id,
          ownerId: comment.author_id,
          raw: {
            type: 'comment',
            id: comment.id,
            post_id: comment.post_id,
            author_username: comment.author?.username ?? null,
            body: comment.body,
            created_at: comment.created_at,
          },
        })
      }
    }
  } else if (ref.kind === 'offer') {
    const { data: offer } = await admin
      .from('job_offers')
      .select(
        'id, author_id, contract, title, company, city, salary, url, description, contact, created_at, expires_at, author:profiles!job_offers_author_id_fkey(username)',
      )
      .eq('id', ref.key)
      .maybeSingle()
    if (offer) {
      const { author, author_id, ...rest } = offer
      found.push({ type: 'offer', id: offer.id, ownerId: author_id, raw: { type: 'offer', ...rest, author_username: author?.username ?? null } })
    }
  } else if (ref.kind === 'profile') {
    const { data: profile } = await admin
      .from('profiles')
      .select('id, username, display_name, avatar_path, bio, job_search, city, status, created_at')
      .eq('username', ref.key)
      .not('onboarded_at', 'is', null)
      .maybeSingle()
    if (profile) {
      found.push({ type: 'profile', id: profile.id, ownerId: profile.id, raw: { type: 'profile', ...profile } })
    }
  } else {
    const { data: community } = await admin
      .from('communities')
      .select('id, slug, name, description, visibility, owner_id, avatar_path, created_at')
      .eq('slug', ref.key)
      .maybeSingle()
    if (community) {
      found.push({ type: 'community', id: community.id, ownerId: community.owner_id, raw: { type: 'community', ...community } })
    }
  }

  if (found.length === 0) return []
  const people = await loadPeople(context, found.map((item) => item.ownerId))
  const { data: open } = await context.supabase
    .from('reports')
    .select('target_id')
    .eq('status', 'open')
    .in('target_id', found.map((item) => item.id))
  const openCounts = new Map<string, number>()
  for (const row of open ?? []) openCounts.set(row.target_id, (openCounts.get(row.target_id) ?? 0) + 1)

  const candidates: NoticeCandidate[] = []
  for (const item of found) {
    const snapshot = parseSnapshot(item.raw as Json)
    if (!snapshot) continue
    candidates.push({
      type: item.type,
      id: item.id,
      snapshot,
      excerpt: snapshotExcerpt(snapshot, 160),
      person: item.ownerId ? (people.get(item.ownerId) ?? null) : null,
      openReports: openCounts.get(item.id) ?? 0,
    })
  }
  return candidates
}

export async function getNoticeQueue(context: ModeratorContext): Promise<{
  open: (NoticeView & { resolution: NoticeResolution })[]
  pendingEmails: NoticeView[]
  recentClosed: NoticeView[]
  media: Record<string, string>
}> {
  const [{ data: openRows, error }, { data: closedRows }, { data: recentRows }] = await Promise.all([
    context.supabase
      .from('public_notices')
      .select(NOTICE_COLUMNS)
      .eq('status', 'open')
      .order('created_at', { ascending: true })
      .limit(200),
    context.supabase
      .from('public_notices')
      .select(NOTICE_COLUMNS)
      .neq('status', 'open')
      .not('reporter_email', 'is', null)
      .is('decision_notified_at', null)
      .order('resolved_at', { ascending: false })
      .limit(50),
    context.supabase
      .from('public_notices')
      .select(NOTICE_COLUMNS)
      .neq('status', 'open')
      .order('resolved_at', { ascending: false })
      .limit(30),
  ])
  if (error) throw new Error('Lecture des notices impossible')

  const notices = ((openRows ?? []) as NoticeRow[]).map(toNoticeView)
  notices.sort((a, b) => a.priority - b.priority || a.createdAt.localeCompare(b.createdAt))

  const open: (NoticeView & { resolution: NoticeResolution })[] = []
  for (const notice of notices) {
    const parsed = parseSiteContentUrl(notice.targetUrl)
    if (!parsed.ok) {
      open.push({ ...notice, resolution: { ok: false, message: 'Adresse non reconnue : vérifie-la à la main.' } })
      continue
    }
    const candidates = await resolveSiteContent(context, parsed.ref)
    open.push({
      ...notice,
      resolution: candidates.length
        ? { ok: true, ref: parsed.ref, candidates }
        : { ok: false, message: 'Contenu introuvable : il a peut-être déjà été supprimé (par son auteur ou par une décision).' },
    })
  }

  const refs = open.flatMap((notice) => (notice.resolution.ok ? notice.resolution.candidates.flatMap((c) => c.snapshot.media) : []))
  const media = await signModerationMedia(context, refs)
  return {
    open,
    pendingEmails: ((closedRows ?? []) as NoticeRow[]).map(toNoticeView),
    recentClosed: ((recentRows ?? []) as NoticeRow[]).map(toNoticeView),
    media,
  }
}

/* -------------------------------------------------------------------------- */
/* Historique des décisions                                                    */
/* -------------------------------------------------------------------------- */

export type HistoryFilters = {
  action?: ModerationActionType
  targetType?: ReportTarget
  reason?: ReportReason
  ground?: GroundType
  /** Nombre de jours (7, 30, 365) ; aucun = tout. */
  days?: number
  /** Curseur : décisions strictement antérieures à cette date. */
  before?: string
}

export type DecisionView = {
  id: string
  action: ModerationActionType
  targetType: ReportTarget
  targetId: string
  targetUserId: string | null
  person: TargetPerson | null
  reasonCategory: ReportReason
  groundType: GroundType
  groundReference: string
  automated: boolean
  statement: string
  suspendedUntil: string | null
  createdAt: string
  snapshot: SnapshotView | null
  legalHold: boolean
  /** Suivi légal des signalements de la même cible. */
  authoritiesNotifiedAt: string | null
  authoritiesNote: string | null
  reportsCount: number
  reportsLegalHold: boolean
}

export const HISTORY_PAGE_SIZE = 30

export async function getDecisionHistory(
  context: ModeratorContext,
  filters: HistoryFilters,
): Promise<{ decisions: DecisionView[]; nextBefore: string | null; media: Record<string, string> }> {
  let query = context.supabase
    .from('moderation_actions')
    .select(
      'id, action, target_type, target_id, target_user_id, reason_category, ground_type, ground_reference, automated, statement, suspended_until, content_snapshot, created_at',
    )
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(HISTORY_PAGE_SIZE + 1)
  if (filters.action) query = query.eq('action', filters.action)
  if (filters.targetType) query = query.eq('target_type', filters.targetType)
  if (filters.reason) query = query.eq('reason_category', filters.reason)
  if (filters.ground) query = query.eq('ground_type', filters.ground)
  if (filters.days) query = query.gte('created_at', new Date(Date.now() - filters.days * 86_400_000).toISOString())
  if (filters.before) query = query.lt('created_at', filters.before)

  const { data, error } = await query
  if (error) throw new Error('Lecture de l’historique impossible')
  const rows = (data ?? []).slice(0, HISTORY_PAGE_SIZE)
  const nextBefore = (data ?? []).length > HISTORY_PAGE_SIZE ? (rows[rows.length - 1]?.created_at ?? null) : null
  if (rows.length === 0) return { decisions: [], nextBefore: null, media: {} }

  const [people, holds, reports] = await Promise.all([
    loadPeople(context, rows.map((row) => row.target_user_id)),
    context.supabase.rpc('moderation_action_holds', { action_ids: rows.map((row) => row.id) }),
    context.supabase
      .from('reports')
      .select('target_type, target_id, authorities_notified_at, authorities_note, legal_hold')
      .in('target_id', [...new Set(rows.map((row) => row.target_id))]),
  ])
  const holdById = new Map((holds.data ?? []).map((row) => [row.id, row.legal_hold]))

  const decisions: DecisionView[] = rows.map((row) => {
      const related = (reports.data ?? []).filter((r) => r.target_type === row.target_type && r.target_id === row.target_id)
      const notified = related.find((r) => r.authorities_notified_at)
      return {
        id: row.id,
        action: row.action,
        targetType: row.target_type,
        targetId: row.target_id,
        targetUserId: row.target_user_id,
        person: row.target_user_id ? (people.get(row.target_user_id) ?? null) : null,
        reasonCategory: row.reason_category,
        groundType: row.ground_type,
        groundReference: row.ground_reference,
        automated: row.automated,
        statement: row.statement,
        suspendedUntil: row.suspended_until,
        createdAt: row.created_at,
        snapshot: parseSnapshot(row.content_snapshot),
        legalHold: holdById.get(row.id) ?? false,
        authoritiesNotifiedAt: notified?.authorities_notified_at ?? null,
        authoritiesNote: notified?.authorities_note ?? null,
        reportsCount: related.length,
        reportsLegalHold: related.some((r) => r.legal_hold),
      }
  })
  const media = await signModerationMedia(context, decisions.flatMap((decision) => decision.snapshot?.media ?? []))
  return { decisions, nextBefore, media }
}

/* -------------------------------------------------------------------------- */
/* Comptes suspendus                                                          */
/* -------------------------------------------------------------------------- */

export type SuspendedAccount = TargetPerson & { lastDecision: { id: string; createdAt: string; reasonCategory: ReportReason } | null }

export async function getSuspendedAccounts(context: ModeratorContext): Promise<SuspendedAccount[]> {
  const admin = createAdminClient()
  const { data } = await admin
    .from('profiles')
    .select('id, username, display_name, avatar_path, suspended_until')
    .gt('suspended_until', new Date().toISOString())
    .order('suspended_until', { ascending: true })
    .limit(200)
  const rows = data ?? []
  if (rows.length === 0) return []
  const { data: decisions } = await context.supabase
    .from('moderation_actions')
    .select('id, target_user_id, reason_category, created_at')
    .eq('action', 'account_suspended')
    .in('target_user_id', rows.map((row) => row.id))
    .order('created_at', { ascending: false })
    .limit(1000)
  return rows.map((row) => {
    const last = (decisions ?? []).find((d) => d.target_user_id === row.id)
    return {
      id: row.id,
      username: row.username,
      displayName: row.display_name,
      avatarUrl: avatarUrl(row.avatar_path),
      suspendedUntil: row.suspended_until,
      suspended: true,
      lastDecision: last ? { id: last.id, createdAt: last.created_at, reasonCategory: last.reason_category } : null,
    }
  })
}

/** Compteurs des onglets (file des signalements, notices ouvertes). */
export async function getQueueCounts(context: ModeratorContext): Promise<{ reports: number; notices: number }> {
  const [reports, notices] = await Promise.all([
    context.supabase.from('reports').select('id', { count: 'exact', head: true }).eq('status', 'open'),
    context.supabase.from('public_notices').select('id', { count: 'exact', head: true }).eq('status', 'open'),
  ])
  return { reports: reports.count ?? 0, notices: notices.count ?? 0 }
}
