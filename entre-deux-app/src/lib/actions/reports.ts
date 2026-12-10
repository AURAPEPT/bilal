'use server'

import { z } from 'zod'
import { LIMITS } from '@/config/policy'
import { Constants, type Enums } from '@/lib/database.types'
import { getSessionUser } from '@/lib/auth'
import { fail, ok, type ActionResult } from '@/lib/actions/result'
import { humanizeError, SESSION_EXPIRED_MESSAGE } from '@/lib/errors'
import { createClient } from '@/lib/supabase/server'

/*
 * Signalement d'un contenu par un membre (propriétaire : agent FIL).
 * On n'envoie QUE target_type, target_id, reason, details : reporter_id, target_user_id et
 * content_snapshot sont remplis par la base (défaut auth.uid() + trigger). Un contenu
 * invisible pour l'utilisateur ne peut pas être signalé (refus de la base).
 */

const reportSchema = z.object({
  targetType: z.enum(Constants.public.Enums.report_target, { message: 'Contenu à signaler invalide.' }),
  targetId: z.guid({ message: 'Contenu à signaler invalide.' }),
  reason: z.enum(Constants.public.Enums.report_reason, { message: 'Choisis une raison.' }),
  details: z
    .string()
    .trim()
    .max(LIMITS.reportDetails, `${LIMITS.reportDetails} caractères maximum.`)
    .optional()
    .transform((value) => (value ? value : null)),
})

export type ReportContentInput = {
  targetType: Enums<'report_target'>
  targetId: string
  reason: Enums<'report_reason'>
  details?: string
}

export async function reportContent(input: ReportContentInput): Promise<ActionResult> {
  const parsed = reportSchema.safeParse(input)
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? 'Vérifie ton signalement.', z.flattenError(parsed.error).fieldErrors)
  }
  const user = await getSessionUser()
  if (!user) return fail(SESSION_EXPIRED_MESSAGE)

  const { targetType, targetId, reason, details } = parsed.data
  if (targetType === 'profile' && targetId === user.id) return fail('Tu ne peux pas te signaler toi-même.')

  const supabase = await createClient()
  const { error } = await supabase.from('reports').insert({
    target_type: targetType,
    target_id: targetId,
    reason,
    details,
  })
  if (error) {
    // Contrainte « un signalement par contenu et par personne ».
    if (error.code === '23505') return fail('Tu as déjà signalé ce contenu : l’équipe de modération s’en occupe.')
    return fail(humanizeError(error))
  }
  return ok()
}
