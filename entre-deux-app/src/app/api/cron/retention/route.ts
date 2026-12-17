import { createHash, timingSafeEqual } from 'node:crypto'
import { connection } from 'next/server'
import type { Json } from '@/lib/database.types'
import { isEmailConfigured, sendEmail } from '@/lib/email/send'
import { createAdminClient } from '@/lib/supabase/admin'
import { getSiteUrl } from '@/lib/supabase/env'

/*
 * Tâche quotidienne de conservation des données (docs/CONFORMITE.md §2), appelée par
 * Vercel Cron (vercel.json) avec « Authorization: Bearer ${CRON_SECRET} ».
 *
 *   1. run_retention() : purges en base (notifications, offres, signalements, décisions,
 *      notices, preuves, archive LCEN, journal des limites, agrégat mensuel d'audience),
 *      puis purge_notice_rate_events() (empreintes anti-abus du formulaire /signaler) ;
 *   2. comptes inactifs prévenus depuis 30 jours : auth.admin.deleteUser (archive LCEN par
 *      trigger, cascade en base), puis leurs fichiers devenus orphelins ;
 *   3. prévenance (~30 jours avant) des comptes inactifs depuis près de 2 ans — seulement si
 *      l'envoi d'e-mails est configuré : un compte n'est jamais supprimé sans prévenance ;
 *   4. fichiers orphelins de plus de 24 h, supprimés par l'API Storage (jamais en SQL) ;
 *   5. purge_verified_media() : registre des médias vérifiés (migration 8), entrées rattachées
 *      à rien depuis plus de 24 h ou dont le fichier n'existe plus.
 *
 * Idempotente et bornée (lots limités, arrêt avant maxDuration) : un passage manqué ou
 * répété est rattrapé au suivant. La réponse ne contient que des compteurs.
 */

export const maxDuration = 60

const TIME_BUDGET_MS = 45_000
const ACCOUNTS_PER_RUN = 25
const ORPHANS_PER_RUN = 1000
const REMOVE_CHUNK = 100
const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }

type AdminClient = ReturnType<typeof createAdminClient>

function sha256(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest()
}

/** Comparaison en temps constant ; refus si CRON_SECRET manque (ou fait moins de 16 caractères). */
function isAuthorized(header: string | null): boolean {
  const secret = process.env.CRON_SECRET
  if (!secret || secret.length < 16) return false
  return timingSafeEqual(sha256(`Bearer ${secret}`), sha256(header ?? ''))
}

const frenchDate = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

function inactivityEmail(deletionPlannedOn: string): { subject: string; text: string } {
  const date = frenchDate.format(new Date(`${deletionPlannedOn}T12:00:00Z`))
  const site = getSiteUrl()
  return {
    subject: 'Ton compte Entre-Deux va être supprimé faute d’activité',
    text: [
      'Bonjour,',
      '',
      'Ton compte Entre-Deux n’a pas été utilisé depuis près de deux ans. Sans nouvelle connexion,',
      `il sera supprimé définitivement, avec tout ce que tu y as publié, à partir du ${date}.`,
      '',
      'Pour le garder, il suffit de te connecter avant cette date :',
      `${site}/connexion`,
      '',
      'Si tu ne veux plus utiliser Entre-Deux, tu n’as rien à faire.',
      '',
      'L’équipe Entre-Deux',
    ].join('\n'),
  }
}

/** Supprime par l'API Storage les fichiers listés par list_orphan_media(). */
async function removeOrphans(
  admin: AdminClient,
  args: { p_owner?: string; p_older_than?: string; p_limit?: number },
): Promise<{ removed: number; failed: number }> {
  const { data, error } = await admin.rpc('list_orphan_media', args)
  if (error) return { removed: 0, failed: 1 }
  const byBucket = new Map<string, string[]>()
  for (const row of data ?? []) {
    const names = byBucket.get(row.bucket_id) ?? []
    names.push(row.name)
    byBucket.set(row.bucket_id, names)
  }
  let removed = 0
  let failed = 0
  for (const [bucket, names] of byBucket) {
    for (let index = 0; index < names.length; index += REMOVE_CHUNK) {
      const chunk = names.slice(index, index + REMOVE_CHUNK)
      const { data: gone, error: removeError } = await admin.storage.from(bucket).remove(chunk)
      if (removeError) failed += chunk.length
      else removed += gone?.length ?? 0
    }
  }
  return { removed, failed }
}

export async function GET(request: Request): Promise<Response> {
  const authorized = isAuthorized(request.headers.get('authorization'))
  await connection() // toujours exécutée à la requête, jamais prérendue ni mise en cache
  if (!authorized) return Response.json({ ok: false, error: 'unauthorized' }, { status: 401, headers: NO_STORE })

  let admin: AdminClient
  try {
    admin = createAdminClient()
  } catch {
    return Response.json({ ok: false, error: 'not_configured' }, { status: 500, headers: NO_STORE })
  }

  const started = Date.now()
  const hasTime = () => Date.now() - started < TIME_BUDGET_MS
  const errors: string[] = []
  const accounts = { deleted: 0, delete_failed: 0, warned: 0, warn_failed: 0, warnings_skipped: false }
  const files = { removed: 0, failed: 0 }

  // 1. Purges en base.
  let retention: Json = null
  {
    const { data, error } = await admin.rpc('run_retention')
    if (error) errors.push('run_retention')
    else retention = data
  }
  // Empreintes anti-abus du formulaire /signaler (24 h ; effacées même sans nouvelle notice).
  {
    const { error } = await admin.rpc('purge_notice_rate_events')
    if (error) errors.push('purge_notice_rate_events')
  }

  // 2. Comptes inactifs prévenus depuis au moins 30 jours.
  if (hasTime()) {
    const { data, error } = await admin.rpc('inactive_accounts_to_delete', { p_limit: ACCOUNTS_PER_RUN })
    if (error) errors.push('inactive_accounts_to_delete')
    for (const { user_id: userId } of data ?? []) {
      if (!hasTime()) break
      const { error: deleteError } = await admin.auth.admin.deleteUser(userId)
      if (deleteError && deleteError.status !== 404) {
        accounts.delete_failed++
        continue
      }
      accounts.deleted++
      // Ses fichiers devenus orphelins (pas l'avatar d'un groupe qu'il a créé, ni les
      // médias conservés comme preuves) ; sinon rattrapés par l'étape 4 d'un passage suivant.
      const result = await removeOrphans(admin, { p_owner: userId, p_older_than: '0 seconds', p_limit: ORPHANS_PER_RUN })
      files.removed += result.removed
      files.failed += result.failed
    }
  }

  // 3. Prévenance avant suppression.
  if (!isEmailConfigured()) {
    accounts.warnings_skipped = true
  } else if (hasTime()) {
    const { data, error } = await admin.rpc('claim_inactive_accounts_to_warn', { p_limit: ACCOUNTS_PER_RUN })
    if (error) errors.push('claim_inactive_accounts_to_warn')
    const warnedIds: string[] = []
    for (const row of data ?? []) {
      if (!hasTime()) break // les comptes réservés mais non prévenus seront repris plus tard
      if (!row.email) {
        warnedIds.push(row.user_id) // aucune adresse : prévenance impossible
        continue
      }
      const result = await sendEmail({ to: row.email, ...inactivityEmail(row.deletion_planned_on) })
      // Adresse refusée par le serveur : la prévenance a été tentée, on n'insiste pas.
      if (result.ok || result.error === 'invalid_recipient') warnedIds.push(row.user_id)
      else accounts.warn_failed++
    }
    if (warnedIds.length > 0) {
      const { data: count, error: markError } = await admin.rpc('mark_inactivity_warned', { p_user_ids: warnedIds })
      if (markError) errors.push('mark_inactivity_warned')
      else accounts.warned = count ?? 0
    }
  }

  // 4. Fichiers orphelins (plus de 24 h).
  if (hasTime()) {
    const result = await removeOrphans(admin, { p_limit: ORPHANS_PER_RUN })
    files.removed += result.removed
    files.failed += result.failed
  }
  if (files.failed > 0) errors.push('storage')

  // 5. Registre des médias vérifiés (après l'étape 4, qui supprime des fichiers).
  let verifiedMediaPurged = 0
  {
    const { data, error } = await admin.rpc('purge_verified_media')
    if (error) errors.push('purge_verified_media')
    else verifiedMediaPurged = data ?? 0
  }

  const ok = errors.length === 0 && accounts.delete_failed === 0
  return Response.json(
    { ok, retention, accounts, files, verified_media_purged: verifiedMediaPurged, errors, duration_ms: Date.now() - started },
    { status: ok ? 200 : 500, headers: NO_STORE },
  )
}
