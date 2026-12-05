'use server'

import { fail, ok, type ActionResult } from '@/lib/actions/result'
import { getSessionUser } from '@/lib/auth'
import { humanizeError } from '@/lib/errors'
import {
  getNotifications,
  isNotificationCursor,
  type NotificationCursor,
  type NotificationPage,
} from '@/lib/profiles/notifications'
import { createClient } from '@/lib/supabase/server'

/*
 * Server Actions des notifications (propriétaire : agent COMPTES). N'agissent que sur les
 * notifications de la personne connectée (filtre + RLS).
 */

/** Marque toutes mes notifications comme lues. */
export async function markAllNotificationsRead(): Promise<ActionResult> {
  const user = await getSessionUser()
  if (!user) return fail(humanizeError('not_authenticated'))
  try {
    const supabase = await createClient()
    const { error } = await supabase
      .from('notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('user_id', user.id)
      .is('read_at', null)
    if (error) return fail(humanizeError(error))
  } catch (error) {
    return fail(humanizeError(error))
  }
  return ok()
}

/** Page suivante (« Voir plus »). */
export async function loadMoreNotifications(cursor: NotificationCursor): Promise<ActionResult<NotificationPage>> {
  if (!isNotificationCursor(cursor)) return fail('Impossible de charger la suite. Recharge la page.')
  const user = await getSessionUser()
  if (!user) return fail(humanizeError('not_authenticated'))
  try {
    return ok(await getNotifications(cursor))
  } catch (error) {
    return fail(humanizeError(error))
  }
}
