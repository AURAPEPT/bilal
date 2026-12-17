import 'server-only'

import type { SupabaseClient, User } from '@supabase/supabase-js'
import { z } from 'zod'
import type { Database } from '@/lib/database.types'
import { humanizeError } from '@/lib/errors'
import { createAdminClient } from '@/lib/supabase/admin'
import { planAppleRevocation, runAppleRevocation } from './apple'

/*
 * Suppression définitive d'un compte, partagée par la Server Action `deleteAccount`
 * (src/lib/actions/settings.ts, site) et POST /api/v1/account/delete (appli iPhone).
 * Le client admin (service role) n'est utilisé que pour l'utilisateur authentifié, après
 * confirmation par son pseudo (ordre fixé par docs/handoff/BACKEND.md) :
 * 1. auth.admin.deleteUser : la base archive ce qu'exige la LCEN, puis supprime le profil et ses
 *    données en cascade (dont ses entrées du registre des médias vérifiés) ;
 * 2. suppression, par l'API Storage, des fichiers devenus orphelins (`list_orphan_media`). On
 *    n'efface PAS tout le dossier `{uid}/` : il peut contenir l'avatar d'un groupe qui survit au
 *    membre, ou un média conservé comme preuve par la modération. Un fichier oublié est rattrapé
 *    par la tâche quotidienne (orphelins de plus de 24 h) ;
 * 3. appli seulement, si le compte est lié à Apple et qu'un code d'autorisation est fourni :
 *    révocation des jetons Apple (src/lib/account/apple.ts), au mieux, sans bloquer.
 */

const ORPHAN_PAGE = 1000
const REMOVE_CHUNK = 100
/** Garde-fou : au plus 20 pages de 1000 fichiers par suppression de compte. */
const MAX_ORPHAN_PAGES = 20

export const DELETE_ACCOUNT_MESSAGES = {
  missingConfirmation: 'Tape ton pseudo pour confirmer.',
  wrongConfirmation: 'Ce n’est pas ton pseudo. Tape-le exactement comme il apparaît, sans espace.',
  failed: 'La suppression n’a pas pu aboutir. Réessaie dans un instant ; si ça continue, écris-nous.',
} as const

const confirmationSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(40)
  .transform((value) => value.replace(/^@/, ''))

/** Pseudo de confirmation normalisé (espaces, majuscules et « @ » initial retirés), ou null. */
export function parseDeleteConfirmation(value: unknown): string | null {
  const parsed = confirmationSchema.safeParse(value)
  return parsed.success ? parsed.data : null
}

export type DeleteAccountResult =
  | { ok: true }
  | { ok: false; code: 'invalid_request' | 'forbidden' | 'server_error' | 'unavailable'; message: string }

type AdminClient = ReturnType<typeof createAdminClient>

/** Supprime les fichiers orphelins du dossier `{uid}/` (après deleteUser). Ne lève jamais. */
async function removeOrphanFiles(admin: AdminClient, userId: string): Promise<void> {
  try {
    for (let page = 0; page < MAX_ORPHAN_PAGES; page++) {
      const { data, error } = await admin.rpc('list_orphan_media', {
        p_owner: userId,
        p_older_than: '0 seconds',
        p_limit: ORPHAN_PAGE,
      })
      if (error) throw error
      const rows = data ?? []
      if (rows.length === 0) return
      const byBucket = new Map<string, string[]>()
      for (const row of rows) {
        const list = byBucket.get(row.bucket_id) ?? []
        list.push(row.name)
        byBucket.set(row.bucket_id, list)
      }
      for (const [bucket, paths] of byBucket) {
        for (let index = 0; index < paths.length; index += REMOVE_CHUNK) {
          const { error: removeError } = await admin.storage.from(bucket).remove(paths.slice(index, index + REMOVE_CHUNK))
          if (removeError) throw removeError
        }
      }
      if (rows.length < ORPHAN_PAGE) return
    }
  } catch {
    // Le compte est déjà supprimé : les fichiers restants seront purgés par la tâche quotidienne.
    console.error('[entre-deux] Fichiers d’un compte supprimé non effacés (rattrapage quotidien).')
  }
}

/**
 * Supprime définitivement le compte de `user` (identité déjà vérifiée par l'appelant), si
 * `confirmation` est son pseudo. `supabase` : client lié à cet utilisateur (RLS), qui sert à
 * lire son pseudo.
 */
export async function deleteAccountForUser(input: {
  user: User
  confirmation: unknown
  supabase: SupabaseClient<Database>
  appleAuthorizationCode?: string | null
}): Promise<DeleteAccountResult> {
  const confirmation = parseDeleteConfirmation(input.confirmation)
  if (confirmation === null) {
    return { ok: false, code: 'invalid_request', message: DELETE_ACCOUNT_MESSAGES.missingConfirmation }
  }

  const { data: profile, error: profileError } = await input.supabase
    .from('profiles')
    .select('username')
    .eq('id', input.user.id)
    .maybeSingle()
  if (profileError) return { ok: false, code: 'server_error', message: humanizeError(profileError) }
  if (!profile || confirmation !== profile.username) {
    return { ok: false, code: 'forbidden', message: DELETE_ACCOUNT_MESSAGES.wrongConfirmation }
  }

  let admin: AdminClient
  try {
    admin = createAdminClient()
  } catch {
    console.error('[entre-deux] Suppression de compte impossible : SUPABASE_SERVICE_ROLE_KEY manque.')
    return { ok: false, code: 'unavailable', message: DELETE_ACCOUNT_MESSAGES.failed }
  }

  // Avant deleteUser : les identités (dont l'identifiant Apple) disparaissent avec le compte.
  const applePlan = planAppleRevocation(input.user, input.appleAuthorizationCode)

  try {
    const { error } = await admin.auth.admin.deleteUser(input.user.id)
    if (error) throw error
  } catch (error) {
    console.error('[entre-deux] Suppression de compte impossible :', error instanceof Error ? error.message : 'erreur inconnue')
    return { ok: false, code: 'server_error', message: DELETE_ACCOUNT_MESSAGES.failed }
  }
  await removeOrphanFiles(admin, input.user.id)
  if (applePlan) await runAppleRevocation(applePlan)
  return { ok: true }
}
