/**
 * Envoi d'un signalement : insertion dans `reports` (RLS), comme `reportContent` du site
 * (src/lib/actions/reports.ts). On n'envoie QUE target_type, target_id, reason et details :
 * reporter_id, target_user_id et content_snapshot sont remplis par la base.
 * Propriétaire : MOBILE-FIL.
 */
import { supabase } from '@/lib/supabase'
import { LIMITS } from '@/shared/config/policy'
import { humanizeError } from '@/shared/errors'
import type { ReportReason, ReportTargetType } from './reasons'

export type ReportInput = {
  targetType: ReportTargetType
  targetId: string
  reason: ReportReason
  details?: string
}

/**
 * Résultat d'un envoi :
 * - `sent` : signalement enregistré ;
 * - `duplicate` : déjà signalé par cette personne (contrainte `reports_once_per_target`) ;
 * - `error` : message français prêt à afficher.
 */
export type ReportResult = { status: 'sent' } | { status: 'duplicate' } | { status: 'error'; message: string }

export const DUPLICATE_REPORT_MESSAGE = 'Tu as déjà signalé ce contenu : l’équipe de modération s’en occupe. Merci de veiller sur la communauté.'
export const SELF_REPORT_MESSAGE = 'Tu ne peux pas te signaler toi-même.'

/** Détail facultatif : espaces retirés, vide → null, coupé à la longueur maximale de la base. */
export function normalizeDetails(details: string | undefined): string | null {
  const trimmed = (details ?? '').trim()
  return trimmed ? trimmed.slice(0, LIMITS.reportDetails) : null
}

/** Vrai si l'erreur est le doublon « un signalement par contenu et par personne ». */
export function isDuplicateReport(error: { code?: string | null; message?: string | null } | null | undefined): boolean {
  if (!error) return false
  return error.code === '23505' || (error.message ?? '').includes('reports_once_per_target')
}

export async function submitReport(input: ReportInput, viewerId: string | null): Promise<ReportResult> {
  if (input.targetType === 'profile' && viewerId && input.targetId === viewerId) {
    return { status: 'error', message: SELF_REPORT_MESSAGE }
  }
  try {
    const { error } = await supabase.from('reports').insert({
      target_type: input.targetType,
      target_id: input.targetId,
      reason: input.reason,
      details: normalizeDetails(input.details),
    })
    if (!error) return { status: 'sent' }
    if (isDuplicateReport(error)) return { status: 'duplicate' }
    return { status: 'error', message: humanizeError(error) }
  } catch (error) {
    return { status: 'error', message: humanizeError(error) }
  }
}
