'use server'

import { z } from 'zod'
import { fail, ok, type ActionResult } from '@/lib/actions/result'
import { getSessionUser } from '@/lib/auth'
import { humanizeError } from '@/lib/errors'
import { clearSupabaseCookies } from '@/lib/profiles/session-cookies'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'

/*
 * Suppression définitive du compte (propriétaire : agent COMPTES).
 * Le client admin (service role) n'est utilisé QUE ici, et seulement pour l'utilisateur de
 * la session, après confirmation par son pseudo : d'abord tous ses fichiers `{uid}/` des
 * trois buckets, puis auth.admin.deleteUser (cascade en base, cf. docs/handoff/BACKEND.md).
 */

const MEDIA_BUCKETS = ['avatars', 'post-media', 'message-media'] as const
const LIST_PAGE = 1000
const REMOVE_CHUNK = 100

type AdminClient = ReturnType<typeof createAdminClient>

/** Tous les fichiers du dossier `{uid}/` d'un bucket (liste paginée). */
async function listUserFiles(admin: AdminClient, bucket: string, userId: string): Promise<string[]> {
  const paths: string[] = []
  for (let offset = 0; ; offset += LIST_PAGE) {
    const { data, error } = await admin.storage.from(bucket).list(userId, { limit: LIST_PAGE, offset })
    if (error) throw new Error(`Liste des fichiers impossible (${bucket}) : ${error.message}`)
    const entries = data ?? []
    for (const entry of entries) {
      // Les dossiers n'ont pas d'id ; les médias sont rangés à plat dans `{uid}/`.
      if (entry.id && entry.name) paths.push(`${userId}/${entry.name}`)
    }
    if (entries.length < LIST_PAGE) break
  }
  return paths
}

async function removeUserFiles(admin: AdminClient, userId: string): Promise<void> {
  for (const bucket of MEDIA_BUCKETS) {
    const paths = await listUserFiles(admin, bucket, userId)
    for (let index = 0; index < paths.length; index += REMOVE_CHUNK) {
      const chunk = paths.slice(index, index + REMOVE_CHUNK)
      const { error } = await admin.storage.from(bucket).remove(chunk)
      if (error) throw new Error(`Suppression des fichiers impossible (${bucket}) : ${error.message}`)
    }
  }
}

const confirmationSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(40)
  .transform((value) => value.replace(/^@/, ''))

/**
 * Supprime définitivement le compte de la personne connectée. `confirmation` : son pseudo,
 * retapé. En cas de succès la session est fermée ; le client affiche l'au revoir et
 * revient à l'accueil.
 */
export async function deleteAccount(confirmation: string): Promise<ActionResult> {
  const parsed = confirmationSchema.safeParse(confirmation)
  if (!parsed.success) return fail('Tape ton pseudo pour confirmer.')

  const user = await getSessionUser()
  if (!user) return fail(humanizeError('not_authenticated'))

  const supabase = await createClient()
  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('username')
    .eq('id', user.id)
    .maybeSingle()
  if (profileError) return fail(humanizeError(profileError))
  if (!profile || parsed.data !== profile.username) {
    return fail('Ce n’est pas ton pseudo. Tape-le exactement comme il apparaît, sans espace.')
  }

  try {
    const admin = createAdminClient()
    await removeUserFiles(admin, user.id)
    const { error } = await admin.auth.admin.deleteUser(user.id)
    if (error) throw error
  } catch (error) {
    console.error('[entre-deux] Suppression de compte incomplète :', error)
    return fail('La suppression n’a pas pu aboutir. Réessaie dans un instant ; si ça continue, écris-nous.')
  }

  // Le compte n'existe plus : on ferme la session de cet appareil quoi qu'il arrive.
  try {
    await supabase.auth.signOut({ scope: 'local' })
  } catch {
    // Ignoré : les cookies sont effacés juste après.
  }
  await clearSupabaseCookies()
  return ok()
}
