import 'server-only'

import { cache } from 'react'
import { after } from 'next/server'
import { createAdminClient } from './admin'

/*
 * Activité des membres : mesure d'audience minimale (art. 24 §3 DSA, moyenne mensuelle des
 * destinataires actifs) et suivi des comptes inactifs (suppression après 2 ans).
 *
 * - Enregistrée APRÈS la réponse (after() de next/server) : aucune latence ajoutée au rendu.
 * - Dans after(), un Server Component ne peut plus lire les cookies : on n'utilise donc pas le
 *   client de l'utilisateur mais le client service_role (sans cookie), avec l'identifiant lu
 *   pendant le rendu (requireProfile, jeton vérifié par Supabase Auth).
 * - Au plus un appel par jour (heure de Paris), par membre et par instance serveur ; la RPC
 *   record_member_activity est de toute façon idempotente.
 * - Best effort : un échec n'a aucun effet sur la page (journalisé une fois, sans identifiant).
 */

const MAX_TRACKED_MEMBERS = 50_000
const recordedToday = new Set<string>()
let currentDay = ''
let warned = false

const parisDayFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Paris',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

export type ActivityOutcome = 'recorded' | 'already' | 'unavailable' | 'failed'

/**
 * Enregistre tout de suite l'activité du jour (au plus une fois par jour et par instance).
 * Utilisé après la réponse par les pages du site (ci-dessous) et directement par
 * POST /api/v1/activity (appli iPhone), qui n'a pas besoin de after(). Ne lève jamais.
 */
export async function recordMemberActivityNow(userId: string): Promise<ActivityOutcome> {
  const day = parisDayFormat.format(new Date())
  if (day !== currentDay) {
    currentDay = day
    recordedToday.clear()
  }
  if (recordedToday.has(userId)) return 'already'
  if (recordedToday.size >= MAX_TRACKED_MEMBERS) recordedToday.clear()
  recordedToday.add(userId)

  let admin: ReturnType<typeof createAdminClient>
  try {
    admin = createAdminClient()
  } catch {
    return giveUp(userId, 'unavailable')
  }
  try {
    const { error } = await admin.rpc('record_member_activity', { p_user_id: userId })
    if (error) throw error
    return 'recorded'
  } catch {
    return giveUp(userId, 'failed')
  }
}

/** Échec : on pourra réessayer plus tard dans la journée (journalisé une fois, sans identifiant). */
function giveUp(userId: string, outcome: 'unavailable' | 'failed'): ActivityOutcome {
  recordedToday.delete(userId)
  if (!warned) {
    warned = true
    console.warn('[activité] enregistrement impossible (SUPABASE_SERVICE_ROLE_KEY ou base indisponible).')
  }
  return outcome
}

/**
 * Programme l'enregistrement de l'activité du membre après la réponse. Mémoïsé par requête :
 * plusieurs requireProfile() dans le même rendu ne programment qu'un seul appel.
 */
export const recordMemberActivity = cache((userId: string): void => {
  after(async () => {
    await recordMemberActivityNow(userId)
  })
})
