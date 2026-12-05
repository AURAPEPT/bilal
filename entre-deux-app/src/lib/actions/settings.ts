'use server'

import { z } from 'zod'
import { fail, ok, type ActionResult } from '@/lib/actions/result'
import { getSessionUser } from '@/lib/auth'
import { humanizeError } from '@/lib/errors'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'

/*
 * Suppression définitive du compte (propriétaire : agent COMPTES ; ordre corrigé par le coordinateur
 * selon docs/handoff/BACKEND.md). Le client admin (service role) n'est utilisé QUE ici, et seulement
 * pour l'utilisateur de la session, après confirmation par son pseudo :
 * 1. auth.admin.deleteUser : la base archive ce qu'exige la LCEN, puis supprime le profil et ses
 *    données en cascade ;
 * 2. suppression, par l'API Storage, des fichiers devenus orphelins (`list_orphan_media`). On
 *    n'efface PAS tout le dossier `{uid}/` : il peut contenir l'avatar d'un groupe qui survit au
 *    membre, ou un média conservé comme preuve par la modération. Un fichier oublié est rattrapé
 *    par la tâche quotidienne (orphelins de plus de 24 h).
 */

const ORPHAN_PAGE = 1000
const REMOVE_CHUNK = 100
/** Garde-fou : au plus 20 pages de 1000 fichiers par suppression de compte. */
const MAX_ORPHAN_PAGES = 20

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
  } catch (error) {
    // Le compte est déjà supprimé : les fichiers restants seront purgés par la tâche quotidienne.
    console.error('[entre-deux] Fichiers du compte supprimé non effacés (rattrapage quotidien) :', error)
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
 * retapé. En cas de succès, le client ferme la session (POST /auth/deconnexion), affiche
 * l'au revoir et revient à l'accueil.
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

  let admin: AdminClient
  try {
    admin = createAdminClient()
    const { error } = await admin.auth.admin.deleteUser(user.id)
    if (error) throw error
  } catch (error) {
    console.error('[entre-deux] Suppression de compte impossible :', error)
    return fail('La suppression n’a pas pu aboutir. Réessaie dans un instant ; si ça continue, écris-nous.')
  }
  await removeOrphanFiles(admin, user.id)

  // Les cookies de session ne sont PAS effacés ici : modifier des cookies dans une Server
  // Action re-rend la page courante (/parametres), qui redirigerait vers /connexion. Le
  // client appelle ensuite POST /auth/deconnexion, puis revient à l'accueil.
  return ok()
}
