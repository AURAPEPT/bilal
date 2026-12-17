'use server'

import { refresh } from 'next/cache'
import { z } from 'zod'
import { Constants, type Json, type TablesUpdate } from '@/lib/database.types'
import { sendEmail } from '@/lib/email/send'
import { APP_ERROR_MESSAGES, humanizeError } from '@/lib/errors'
import { fail, ok, type ActionResult } from '@/lib/actions/result'
import { isPermanentSuspension, MAX_DATED_SUSPENSION_MS, PERMANENT_SUSPENSION_UNTIL } from '@/lib/moderation/dates'
import { dsaContactEmail, noticeAcknowledgementEmail, noticeDecisionEmail } from '@/lib/moderation/emails'
import { getModeratorContext, type ModeratorContext } from '@/lib/moderation/guard'
import type { ModerationActionType, ReportReason, ReportTarget } from '@/lib/moderation/labels'
import { getNotice, resolveSiteContent } from '@/lib/moderation/queries'
import { parseSnapshot, type MediaRef } from '@/lib/moderation/snapshot'
import { buildLiftStatement, buildRemovalOrderStatement, DECISION_LIMITS, type DecisionMeasure } from '@/lib/moderation/statement'
import { communityMediaRefs, preserveThenRemoveFiles, removeContentFiles, setEvidenceLegalHold } from '@/lib/moderation/storage'
import { parseSiteContentUrl, siteUrlErrorMessage } from '@/lib/moderation/targets'
import { createAdminClient } from '@/lib/supabase/admin'

/*
 * Server Actions du back-office /admin (propriétaire : agent MODÉRATION).
 *
 * Chaque action commence par getModeratorContext() : utilisateur revérifié + rpc('is_moderator')
 * avec sa session. Le client service_role n'est utilisé qu'APRÈS (fichiers Storage, profils).
 * Une décision = INSERT dans moderation_actions avec la session du modérateur (RLS + trigger :
 * application, clôture des signalements, notification) ; colonnes explicites, automated = false.
 * Aucune lecture de conversation privée : seules les copies figées (content_snapshot) servent.
 */

const FORBIDDEN = APP_ERROR_MESSAGES.forbidden
const INVALID_FORM = 'Certains champs sont invalides : vérifie le formulaire.'
const GENERIC_SAVE_ERROR = 'L’enregistrement a échoué. Réessaie dans un instant.'

/* -------------------------------------------------------------------------- */
/* Validation                                                                  */
/* -------------------------------------------------------------------------- */

const CONTROL = /[\u0000-\u001f\u007f]/
const CONTROL_MULTILINE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/

const id = z.guid('Identifiant invalide.')
const singleLine = (max: number, label: string) =>
  z
    .string()
    .transform((value) => value.replace(/\s+/g, ' ').trim())
    .pipe(
      z
        .string()
        .min(1, `${label} : champ obligatoire.`)
        .max(max, `${label} : ${max} caractères maximum.`)
        .refine((value) => !CONTROL.test(value), `${label} : caractères non autorisés.`),
    )
const optionalSingleLine = (max: number, label: string) =>
  z
    .string()
    .nullish()
    .transform((value) => value?.replace(/\s+/g, ' ').trim() || null)
    .pipe(
      z
        .string()
        .max(max, `${label} : ${max} caractères maximum.`)
        .refine((value) => !CONTROL.test(value), `${label} : caractères non autorisés.`)
        .nullable(),
    )
const multiLine = (max: number, label: string) =>
  z
    .string()
    .transform((value) => value.replace(/\r\n?/g, '\n').trim())
    .pipe(
      z
        .string()
        .min(1, `${label} : champ obligatoire.`)
        .max(max, `${label} : ${max} caractères maximum.`)
        .refine((value) => !CONTROL_MULTILINE.test(value), `${label} : caractères non autorisés.`),
    )

const targetType = z.enum(Constants.public.Enums.report_target)
const reasonCategory = z.enum(Constants.public.Enums.report_reason)
const groundType = z.enum(Constants.public.Enums.moderation_ground_type)
const measure = z.enum(['report_dismissed', 'warning', 'content_removed', 'account_suspended', 'removed_and_suspended'])
const restrictiveMeasure = z.enum(['warning', 'content_removed', 'account_suspended', 'removed_and_suspended'])

const legalFollowUp = {
  authoritiesNotified: z.boolean(),
  authoritiesNote: optionalSingleLine(DECISION_LIMITS.authoritiesNote, 'Note sur la transmission'),
  legalHold: z.boolean(),
}

const decisionFields = {
  reasonCategory,
  groundType,
  groundReference: optionalSingleLine(DECISION_LIMITS.groundReference, 'Référence du fondement'),
  statement: multiLine(DECISION_LIMITS.statement, 'Exposé des motifs'),
  suspendedUntil: z.string().max(40).nullish(),
}

function zodErrors(error: z.ZodError): Record<string, string[]> {
  const out: Record<string, string[]> = {}
  for (const issue of error.issues) {
    const key = issue.path.map(String).join('.') || 'form'
    ;(out[key] ??= []).push(issue.message)
  }
  return out
}

function invalid(error: z.ZodError): ActionResult<never> {
  const fieldErrors = zodErrors(error)
  const first = Object.values(fieldErrors)[0]?.[0]
  return fail(first ?? INVALID_FORM, fieldErrors)
}

/** Date de fin de suspension validée côté serveur (ISO), ou un message d'erreur. */
function checkSuspension(value: string | null | undefined, now: number): { ok: true; until: string } | { ok: false; error: string } {
  if (!value) return { ok: false, error: 'Choisis la durée de la suspension.' }
  if (value === PERMANENT_SUSPENSION_UNTIL || isPermanentSuspension(value)) return { ok: true, until: PERMANENT_SUSPENSION_UNTIL }
  const time = Date.parse(value)
  if (!Number.isFinite(time)) return { ok: false, error: 'Date de fin de suspension invalide.' }
  if (time < now + 5 * 60_000) {
    return { ok: false, error: 'La date de fin de suspension est passée (ou trop proche) : régénère l’exposé des motifs.' }
  }
  if (time > now + MAX_DATED_SUSPENSION_MS) {
    return { ok: false, error: 'Au-delà de 5 ans, choisis une suspension définitive.' }
  }
  return { ok: true, until: new Date(time).toISOString() }
}

/* -------------------------------------------------------------------------- */
/* Application d'une mesure (INSERT moderation_actions + fichiers)            */
/* -------------------------------------------------------------------------- */

export type FilesOutcome = {
  /** Fichiers supprimés du stockage (ou à supprimer). */
  total: number
  failed: number
  /** Copie de preuves demandée (gel ou injonction) mais impossible : originaux conservés. */
  originalsKept: boolean
  preserved: boolean
  /** Preuve enregistrée dans public.moderation_evidence (null : aucune demandée). */
  evidenceRecorded: boolean | null
}

type MeasureInput = {
  targetType: ReportTarget
  targetId: string
  reportId: string | null
  measure: Exclude<DecisionMeasure, 'report_dismissed'>
  reasonCategory: ReportReason
  groundType: 'illegal' | 'terms'
  groundReference: string
  statement: string
  suspendedUntil: string | null
  legalHold: boolean
  /**
   * Preuves (public.moderation_evidence + bucket moderation-evidence) avant suppression des
   * fichiers : injonction de retrait (toujours, même sans fichier) ou décision gelée.
   */
  evidence: { orderReference: string | null; legalHold: boolean } | null
}

type MeasureOutcome = { ok: true; actionIds: string[]; createdAt: string | null; files: FilesOutcome } | { ok: false; error: string }

async function applyMeasure(context: ModeratorContext, input: MeasureInput): Promise<MeasureOutcome> {
  const removes = input.measure === 'content_removed' || input.measure === 'removed_and_suspended'
  const actions: ModerationActionType[] =
    input.measure === 'removed_and_suspended' ? ['account_suspended', 'content_removed'] : [input.measure]

  // Groupe : ses fichiers (avatar, médias des posts) sont introuvables une fois le groupe supprimé.
  const prefetched: MediaRef[] = removes && input.targetType === 'community' ? await communityMediaRefs(context, input.targetId) : []

  const actionIds: string[] = []
  let createdAt: string | null = null
  let removal: { id: string; snapshot: Json | null } | null = null
  const media: MediaRef[] = [...prefetched]
  for (const [index, action] of actions.entries()) {
    const { data, error } = await context.supabase
      .from('moderation_actions')
      .insert({
        moderator_id: context.user.id,
        target_type: input.targetType,
        target_id: input.targetId,
        report_id: input.reportId,
        action,
        reason_category: input.reasonCategory,
        ground_type: input.groundType,
        ground_reference: input.groundReference,
        automated: false,
        statement: input.statement,
        suspended_until: action === 'account_suspended' ? input.suspendedUntil : null,
        legal_hold: input.legalHold,
      })
      .select('id, content_snapshot, created_at')
      .single()
    if (error || !data) {
      if (index > 0) {
        return {
          ok: false,
          error: `La suspension est appliquée, mais le retrait du contenu a échoué (${humanizeError(error)}). Retire-le depuis l’historique ou réessaie.`,
        }
      }
      return { ok: false, error: humanizeError(error) }
    }
    actionIds.push(data.id)
    createdAt ??= data.created_at
    if (action === 'content_removed') {
      removal = { id: data.id, snapshot: data.content_snapshot }
      media.push(...(parseSnapshot(data.content_snapshot)?.media ?? []))
    }
  }

  const unique = [...new Map(media.map((ref) => [`${ref.bucket}:${ref.path}`, ref])).values()]
  const files: FilesOutcome = { total: unique.length, failed: 0, originalsKept: false, preserved: false, evidenceRecorded: null }
  const wantsEvidence = input.evidence !== null && (unique.length > 0 || input.evidence.orderReference !== null)
  if (removal && wantsEvidence && input.evidence) {
    const result = await preserveThenRemoveFiles(context, unique, {
      actionId: removal.id,
      orderReference: input.evidence.orderReference,
      content: removal.snapshot ?? {},
      legalHold: input.evidence.legalHold,
    })
    files.failed = result.failed
    files.originalsKept = result.originalsKept
    files.preserved = unique.length > 0 && result.copied === unique.length && result.recorded
    files.evidenceRecorded = result.recorded
  } else if (removes && unique.length > 0) {
    const result = await removeContentFiles(context, unique)
    files.failed = result.failed
  }
  return { ok: true, actionIds, createdAt, files }
}

/** Transmission aux autorités et gel sur les signalements d'une cible (date de transmission conservée). */
async function updateReportsFollowUp(
  context: ModeratorContext,
  target: { type: ReportTarget; id: string },
  followUp: { authoritiesNotified: boolean; authoritiesNote: string | null; legalHold: boolean },
): Promise<{ ok: boolean; count: number }> {
  const { data: rows, error: readError } = await context.supabase
    .from('reports')
    .select('id, authorities_notified_at')
    .eq('target_type', target.type)
    .eq('target_id', target.id)
  if (readError) return { ok: false, count: 0 }
  if (!rows || rows.length === 0) return { ok: true, count: 0 }
  const existing = rows
    .map((row) => row.authorities_notified_at)
    .filter((value): value is string => value !== null)
    .sort()[0]
  const patch: TablesUpdate<'reports'> = followUp.authoritiesNotified
    ? { authorities_notified_at: existing ?? new Date().toISOString(), authorities_note: followUp.authoritiesNote, legal_hold: followUp.legalHold }
    : { authorities_notified_at: null, authorities_note: null, legal_hold: followUp.legalHold }
  const { error } = await context.supabase
    .from('reports')
    .update(patch)
    .eq('target_type', target.type)
    .eq('target_id', target.id)
  return { ok: !error, count: rows.length }
}

export type DecisionOutcome = {
  measure: DecisionMeasure
  files: FilesOutcome | null
  followUpSaved: boolean
}

/* -------------------------------------------------------------------------- */
/* Décision sur un groupe de signalements de membres                          */
/* -------------------------------------------------------------------------- */

const reportDecisionSchema = z
  .object({
    targetType,
    targetId: id,
    reportId: id,
    measure,
    ...decisionFields,
    ...legalFollowUp,
  })
  .strict()

export type ReportDecisionInput = z.input<typeof reportDecisionSchema>

export async function decideReportGroup(input: ReportDecisionInput): Promise<ActionResult<DecisionOutcome>> {
  const context = await getModeratorContext()
  if (!context) return fail(FORBIDDEN)

  const parsed = reportDecisionSchema.safeParse(input)
  if (!parsed.success) return invalid(parsed.error)
  const data = parsed.data
  const target = { type: data.targetType, id: data.targetId }

  // Le signalement de référence doit être ouvert et viser cette cible.
  const { data: report } = await context.supabase
    .from('reports')
    .select('id, status, target_type, target_id')
    .eq('id', data.reportId)
    .maybeSingle()
  if (!report || report.target_type !== data.targetType || report.target_id !== data.targetId) {
    return fail(APP_ERROR_MESSAGES.invalid_report)
  }
  if (report.status !== 'open') return fail('Ces signalements ont déjà été traités (par une autre personne de l’équipe ?). Recharge la page.')

  let files: FilesOutcome | null = null
  if (data.measure === 'report_dismissed') {
    const { error } = await context.supabase.from('moderation_actions').insert({
      moderator_id: context.user.id,
      target_type: data.targetType,
      target_id: data.targetId,
      report_id: data.reportId,
      action: 'report_dismissed',
      reason_category: data.reasonCategory,
      ground_type: 'terms',
      ground_reference: data.groundReference ?? 'Aucun manquement constaté (classement sans suite)',
      automated: false,
      statement: data.statement,
      suspended_until: null,
      legal_hold: data.legalHold,
    })
    if (error) return fail(humanizeError(error))
  } else {
    if (!data.groundReference) {
      return fail('Indique le texte de loi ou la règle appliquée.', { groundReference: ['Indique le texte de loi ou la règle appliquée.'] })
    }
    let until: string | null = null
    if (data.measure === 'account_suspended' || data.measure === 'removed_and_suspended') {
      const checked = checkSuspension(data.suspendedUntil, Date.now())
      if (!checked.ok) return fail(checked.error, { suspendedUntil: [checked.error] })
      until = checked.until
    }
    const outcome = await applyMeasure(context, {
      targetType: data.targetType,
      targetId: data.targetId,
      reportId: data.reportId,
      measure: data.measure,
      reasonCategory: data.reasonCategory,
      groundType: data.groundType,
      groundReference: data.groundReference,
      statement: data.statement,
      suspendedUntil: until,
      legalHold: data.legalHold,
      evidence: data.legalHold ? { orderReference: null, legalHold: true } : null,
    })
    if (!outcome.ok) {
      refresh()
      return fail(outcome.error)
    }
    files = outcome.files
  }

  const followUp = await updateReportsFollowUp(context, target, data)
  refresh()
  return ok({ measure: data.measure, files, followUpSaved: followUp.ok })
}

/* -------------------------------------------------------------------------- */
/* Décision sur une notice publique (art. 16)                                  */
/* -------------------------------------------------------------------------- */

const noticeDecisionSchema = z
  .object({
    noticeId: id,
    outcome: z.enum(['measure', 'already_actioned', 'dismissed']),
    targetType: targetType.nullish(),
    targetId: id.nullish(),
    measure: restrictiveMeasure.nullish(),
    reasonCategory,
    groundType,
    groundReference: optionalSingleLine(DECISION_LIMITS.groundReference, 'Référence du fondement'),
    statement: z.string().max(DECISION_LIMITS.statement + 50).nullish(),
    suspendedUntil: z.string().max(40).nullish(),
    decisionNote: multiLine(DECISION_LIMITS.decisionNote, 'Réponse à la personne qui a signalé'),
    ...legalFollowUp,
  })
  .strict()

export type NoticeDecisionInput = z.input<typeof noticeDecisionSchema>

export type NoticeDecisionOutcome = DecisionOutcome & { email: 'sent' | 'failed' | 'none' }

export async function decideNotice(input: NoticeDecisionInput): Promise<ActionResult<NoticeDecisionOutcome>> {
  const context = await getModeratorContext()
  if (!context) return fail(FORBIDDEN)

  const parsed = noticeDecisionSchema.safeParse(input)
  if (!parsed.success) return invalid(parsed.error)
  const data = parsed.data

  const notice = await getNotice(context, data.noticeId)
  if (!notice) return fail(APP_ERROR_MESSAGES.not_found)
  if (notice.status !== 'open') return fail('Cette notice a déjà été traitée. Recharge la page.')

  let files: FilesOutcome | null = null
  let measureTaken: DecisionMeasure = 'report_dismissed'
  if (data.outcome === 'measure') {
    if (!data.targetType || !data.targetId || !data.measure) return fail('Choisis le contenu visé et la mesure.')
    if (!data.groundReference) {
      return fail('Indique le texte de loi ou la règle appliquée.', { groundReference: ['Indique le texte de loi ou la règle appliquée.'] })
    }
    const statement = multiLine(DECISION_LIMITS.statement, 'Exposé des motifs').safeParse(data.statement ?? '')
    if (!statement.success) return invalid(statement.error)

    // La cible doit être l'un des contenus de l'adresse signalée (revérifié côté serveur).
    const url = parseSiteContentUrl(notice.targetUrl)
    if (!url.ok) return fail('L’adresse signalée ne correspond à aucun contenu du site.')
    const candidates = await resolveSiteContent(context, url.ref)
    if (!candidates.some((candidate) => candidate.type === data.targetType && candidate.id === data.targetId)) {
      return fail('Ce contenu ne correspond pas à l’adresse signalée (ou n’existe plus). Recharge la page.')
    }

    let until: string | null = null
    if (data.measure === 'account_suspended' || data.measure === 'removed_and_suspended') {
      const checked = checkSuspension(data.suspendedUntil, Date.now())
      if (!checked.ok) return fail(checked.error, { suspendedUntil: [checked.error] })
      until = checked.until
    }
    const outcome = await applyMeasure(context, {
      targetType: data.targetType,
      targetId: data.targetId,
      reportId: null,
      measure: data.measure,
      reasonCategory: data.reasonCategory,
      groundType: data.groundType,
      groundReference: data.groundReference,
      statement: statement.data,
      suspendedUntil: until,
      legalHold: data.legalHold,
      evidence: data.legalHold ? { orderReference: null, legalHold: true } : null,
    })
    if (!outcome.ok) {
      refresh()
      return fail(outcome.error)
    }
    files = outcome.files
    measureTaken = data.measure
  }

  const now = new Date().toISOString()
  const { error: updateError } = await context.supabase
    .from('public_notices')
    .update({
      status: data.outcome === 'dismissed' ? 'dismissed' : 'actioned',
      decision_note: data.decisionNote,
      authorities_notified_at: data.authoritiesNotified ? (notice.authoritiesNotifiedAt ?? now) : null,
      authorities_note: data.authoritiesNotified ? data.authoritiesNote : null,
      legal_hold: data.legalHold,
    })
    .eq('id', notice.id)
  if (updateError) {
    refresh()
    return fail(
      data.outcome === 'measure'
        ? `La mesure est appliquée, mais la notice n’a pas pu être close (${humanizeError(updateError)}). Réessaie en choisissant « déjà fait l’objet d’une mesure ».`
        : humanizeError(updateError),
    )
  }

  let email: NoticeDecisionOutcome['email'] = 'none'
  if (notice.reporterEmail) {
    email = (await sendNoticeDecision(context, { ...notice, decisionNote: data.decisionNote, actioned: data.outcome !== 'dismissed' }))
      ? 'sent'
      : 'failed'
  }

  refresh()
  return ok({ measure: measureTaken, files, followUpSaved: true, email })
}

async function sendNoticeDecision(
  context: ModeratorContext,
  notice: { id: string; reporterName: string | null; reporterEmail: string | null; targetUrl: string; reason: Parameters<typeof noticeDecisionEmail>[0]['reason']; createdAt: string; decisionNote: string; actioned: boolean },
): Promise<boolean> {
  if (!notice.reporterEmail) return false
  const message = noticeDecisionEmail(notice)
  const contact = dsaContactEmail()
  const sent = await sendEmail({ to: notice.reporterEmail, subject: message.subject, text: message.text, ...(contact ? { replyTo: contact } : {}) })
  if (!sent.ok) return false
  const { error } = await context.supabase
    .from('public_notices')
    .update({ decision_notified_at: new Date().toISOString() })
    .eq('id', notice.id)
  return !error
}

/** Renvoie l'e-mail de décision d'une notice close dont l'envoi avait échoué. */
export async function resendNoticeDecision(noticeId: string): Promise<ActionResult<void>> {
  const context = await getModeratorContext()
  if (!context) return fail(FORBIDDEN)
  const parsedId = id.safeParse(noticeId)
  if (!parsedId.success) return fail(APP_ERROR_MESSAGES.not_found)
  const notice = await getNotice(context, parsedId.data)
  if (!notice) return fail(APP_ERROR_MESSAGES.not_found)
  if (notice.status === 'open' || !notice.decisionNote) return fail('Cette notice n’a pas encore de décision.')
  if (!notice.reporterEmail) return fail('La personne n’a pas laissé d’e-mail.')
  if (notice.decisionNotifiedAt) return fail('La décision a déjà été envoyée.')
  const sent = await sendNoticeDecision(context, { ...notice, decisionNote: notice.decisionNote, actioned: notice.status === 'actioned' })
  refresh()
  return sent ? ok() : fail('L’e-mail n’a pas pu partir. Vérifie la configuration de l’envoi d’e-mails (docs/SETUP.md) puis réessaie.')
}

/** Renvoie l'accusé de réception d'une notice dont l'envoi immédiat avait échoué. */
export async function resendNoticeAcknowledgement(noticeId: string): Promise<ActionResult<void>> {
  const context = await getModeratorContext()
  if (!context) return fail(FORBIDDEN)
  const parsedId = id.safeParse(noticeId)
  if (!parsedId.success) return fail(APP_ERROR_MESSAGES.not_found)
  const notice = await getNotice(context, parsedId.data)
  if (!notice) return fail(APP_ERROR_MESSAGES.not_found)
  if (!notice.reporterEmail) return fail('La personne n’a pas laissé d’e-mail.')
  if (notice.acknowledgedAt) return fail('L’accusé de réception a déjà été envoyé.')
  const message = noticeAcknowledgementEmail(notice)
  const contact = dsaContactEmail()
  const sent = await sendEmail({ to: notice.reporterEmail, subject: message.subject, text: message.text, ...(contact ? { replyTo: contact } : {}) })
  if (!sent.ok) return fail('L’e-mail n’a pas pu partir. Vérifie la configuration de l’envoi d’e-mails (docs/SETUP.md) puis réessaie.')
  const { error } = await context.supabase
    .from('public_notices')
    .update({ acknowledged_at: new Date().toISOString() })
    .eq('id', notice.id)
  refresh()
  return error ? fail(humanizeError(error)) : ok()
}

/* -------------------------------------------------------------------------- */
/* Injonction de retrait (règlement (UE) 2021/784)                             */
/* -------------------------------------------------------------------------- */

const removalUrlSchema = z.object({ url: z.string().max(2048) }).strict()

export type RemovalCandidate = {
  type: ReportTarget
  id: string
  excerpt: string | null
  username: string | null
  createdAt: string | null
  hasMedia: boolean
}

/** Étape 1 : retrouve le ou les contenus d'une adresse du site (post + commentaires, profil…). */
export async function previewRemovalTarget(input: z.input<typeof removalUrlSchema>): Promise<ActionResult<{ candidates: RemovalCandidate[] }>> {
  const context = await getModeratorContext()
  if (!context) return fail(FORBIDDEN)
  const parsed = removalUrlSchema.safeParse(input)
  if (!parsed.success) return invalid(parsed.error)
  const url = parseSiteContentUrl(parsed.data.url)
  if (!url.ok) return fail(siteUrlErrorMessage(url.reason), { url: [siteUrlErrorMessage(url.reason)] })
  const candidates = await resolveSiteContent(context, url.ref)
  if (candidates.length === 0) {
    return fail('Aucun contenu en ligne à cette adresse : il a peut-être déjà été retiré. Indique-le à l’autorité.')
  }
  return ok({
    candidates: candidates.map((candidate) => ({
      type: candidate.type,
      id: candidate.id,
      excerpt: candidate.excerpt,
      username: candidate.snapshot.username ?? candidate.person?.username ?? null,
      createdAt: candidate.snapshot.createdAt,
      hasMedia: candidate.snapshot.media.length > 0,
    })),
  })
}

const removalOrderSchema = z
  .object({
    url: z.string().max(2048),
    targetType,
    targetId: id,
    authority: singleLine(120, 'Autorité émettrice'),
    orderReference: singleLine(120, 'Référence de l’injonction'),
  })
  .strict()

export type RemovalOrderOutcome = { actionId: string; removedAt: string | null; files: FilesOutcome }

/** Étape 2 : retrait immédiat (trace, gel, copie des fichiers dans moderation-evidence). */
export async function executeRemovalOrder(input: z.input<typeof removalOrderSchema>): Promise<ActionResult<RemovalOrderOutcome>> {
  const context = await getModeratorContext()
  if (!context) return fail(FORBIDDEN)
  const parsed = removalOrderSchema.safeParse(input)
  if (!parsed.success) return invalid(parsed.error)
  const data = parsed.data

  const url = parseSiteContentUrl(data.url)
  if (!url.ok) return fail(siteUrlErrorMessage(url.reason))
  const candidates = await resolveSiteContent(context, url.ref)
  const candidate = candidates.find((item) => item.type === data.targetType && item.id === data.targetId)
  if (!candidate) return fail('Ce contenu n’est plus en ligne à cette adresse : il a peut-être déjà été retiré.')

  const contactEmail = dsaContactEmail()
  const statement = buildRemovalOrderStatement({
    target: {
      type: candidate.type,
      createdAt: candidate.snapshot.createdAt,
      excerpt: candidate.excerpt,
      username: candidate.snapshot.username,
    },
    authority: data.authority,
    orderReference: data.orderReference,
    contactEmail,
  })
  const groundReference = `Règlement (UE) 2021/784, art. 3 — injonction de retrait n° ${data.orderReference} (${data.authority})`.slice(
    0,
    DECISION_LIMITS.groundReference,
  )

  const outcome = await applyMeasure(context, {
    targetType: candidate.type,
    targetId: candidate.id,
    reportId: null,
    measure: 'content_removed',
    reasonCategory: 'terrorisme',
    groundType: 'illegal',
    groundReference,
    statement,
    suspendedUntil: null,
    // Conservation 6 mois par la preuve (moderation_evidence.retain_until), prolongeable : pas de
    // gel illimité par défaut (minimisation) ; le gel reste possible depuis l'historique.
    legalHold: false,
    evidence: { orderReference: `${data.orderReference} (${data.authority})`.slice(0, 300), legalHold: false },
  })
  if (!outcome.ok) {
    refresh()
    return fail(outcome.error)
  }

  refresh()
  return ok({ actionId: outcome.actionIds[0], removedAt: outcome.createdAt, files: outcome.files })
}

/* -------------------------------------------------------------------------- */
/* Levée de suspension                                                         */
/* -------------------------------------------------------------------------- */

const liftSchema = z
  .object({
    userId: id,
    reason: multiLine(DECISION_LIMITS.explanation, 'Motif de la levée'),
  })
  .strict()

export async function liftSuspension(input: z.input<typeof liftSchema>): Promise<ActionResult<void>> {
  const context = await getModeratorContext()
  if (!context) return fail(FORBIDDEN)
  const parsed = liftSchema.safeParse(input)
  if (!parsed.success) return invalid(parsed.error)
  const data = parsed.data

  const admin = createAdminClient()
  const { data: profile } = await admin.from('profiles').select('id, suspended_until').eq('id', data.userId).maybeSingle()
  if (!profile) return fail(APP_ERROR_MESSAGES.not_found)
  if (!profile.suspended_until || Date.parse(profile.suspended_until) <= Date.now()) return fail('Ce compte n’est pas suspendu.')

  const { data: last } = await context.supabase
    .from('moderation_actions')
    .select('reason_category')
    .eq('target_user_id', data.userId)
    .eq('action', 'account_suspended')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  const { error } = await context.supabase.from('moderation_actions').insert({
    moderator_id: context.user.id,
    target_type: 'profile',
    target_id: data.userId,
    report_id: null,
    action: 'suspension_lifted',
    reason_category: last?.reason_category ?? 'autre',
    ground_type: 'terms',
    ground_reference: 'Réexamen de la suspension : levée',
    automated: false,
    statement: buildLiftStatement(data.reason, dsaContactEmail()),
    suspended_until: null,
    legal_hold: false,
  })
  if (error) return fail(humanizeError(error))
  refresh()
  return ok()
}

/* -------------------------------------------------------------------------- */
/* Suivi légal (transmission aux autorités, gel)                               */
/* -------------------------------------------------------------------------- */

const targetFollowUpSchema = z.object({ targetType, targetId: id, ...legalFollowUp }).strict()

/** Signalements de membres d'une cible : transmission aux autorités + gel. */
export async function setTargetFollowUp(input: z.input<typeof targetFollowUpSchema>): Promise<ActionResult<void>> {
  const context = await getModeratorContext()
  if (!context) return fail(FORBIDDEN)
  const parsed = targetFollowUpSchema.safeParse(input)
  if (!parsed.success) return invalid(parsed.error)
  const result = await updateReportsFollowUp(context, { type: parsed.data.targetType, id: parsed.data.targetId }, parsed.data)
  if (!result.ok) return fail(GENERIC_SAVE_ERROR)
  if (result.count === 0) return fail('Aucun signalement de membre sur ce contenu : rien à mettre à jour.')
  refresh()
  return ok()
}


const noticeFollowUpSchema = z.object({ noticeId: id, ...legalFollowUp }).strict()

export async function setNoticeFollowUp(input: z.input<typeof noticeFollowUpSchema>): Promise<ActionResult<void>> {
  const context = await getModeratorContext()
  if (!context) return fail(FORBIDDEN)
  const parsed = noticeFollowUpSchema.safeParse(input)
  if (!parsed.success) return invalid(parsed.error)
  const notice = await getNotice(context, parsed.data.noticeId)
  if (!notice) return fail(APP_ERROR_MESSAGES.not_found)
  const { error } = await context.supabase
    .from('public_notices')
    .update({
      authorities_notified_at: parsed.data.authoritiesNotified ? (notice.authoritiesNotifiedAt ?? new Date().toISOString()) : null,
      authorities_note: parsed.data.authoritiesNotified ? parsed.data.authoritiesNote : null,
      legal_hold: parsed.data.legalHold,
    })
    .eq('id', notice.id)
  if (error) return fail(humanizeError(error))
  refresh()
  return ok()
}

const decisionHoldSchema = z.object({ actionId: id, legalHold: z.boolean() }).strict()

/** Gel d'une décision du journal (seule modification permise par la base). */
export async function setDecisionLegalHold(input: z.input<typeof decisionHoldSchema>): Promise<ActionResult<void>> {
  const context = await getModeratorContext()
  if (!context) return fail(FORBIDDEN)
  const parsed = decisionHoldSchema.safeParse(input)
  if (!parsed.success) return invalid(parsed.error)
  const { data, error } = await context.supabase
    .from('moderation_actions')
    .update({ legal_hold: parsed.data.legalHold })
    .eq('id', parsed.data.actionId)
    .select('id')
  if (error) return fail(humanizeError(error))
  if (!data || data.length === 0) return fail(APP_ERROR_MESSAGES.not_found)
  // Les preuves rattachées suivent le gel de la décision (dégel : retour à leur durée normale).
  const evidenceSynced = await setEvidenceLegalHold(context, parsed.data.actionId, parsed.data.legalHold)
  refresh()
  return evidenceSynced ? ok() : fail('Gel de la décision enregistré, mais pas celui de ses preuves : réessaie.')
}
