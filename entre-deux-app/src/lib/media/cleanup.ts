import 'server-only'

import type { MediaBucket } from '@/lib/media/verify'
import { createAdminClient } from '@/lib/supabase/admin'

/**
 * Supprime, après la suppression d'un post ou d'un message par son auteur, ceux de ses fichiers
 * qui ne sont plus référencés nulle part (coordinateur).
 *
 * Un fichier cité dans un signalement ou une décision de modération (content_snapshot) ou
 * conservé comme preuve n'est PAS supprimé : `list_orphan_media` (RPC service_role) l'exclut.
 * Sinon, un auteur pourrait effacer la preuve d'un contenu signalé en le supprimant. Le
 * fichier reste alors lisible par son seul propriétaire (politiques Storage) et sera purgé
 * par la tâche quotidienne une fois le signalement ou la décision expirés.
 *
 * `userId` doit être l'utilisateur de la session, qui vient de supprimer le contenu (RLS).
 * Ne lève jamais : un fichier oublié est rattrapé par la tâche quotidienne (orphelins > 24 h).
 */
export async function removeIfOrphaned(bucket: MediaBucket, userId: string, paths: readonly string[]): Promise<void> {
  const wanted = new Set(paths.filter((path) => path.startsWith(`${userId}/`)))
  if (wanted.size === 0) return
  try {
    const admin = createAdminClient()
    const { data, error } = await admin.rpc('list_orphan_media', {
      p_owner: userId,
      p_older_than: '0 seconds',
      p_limit: 1000,
    })
    if (error) throw error
    const orphans = (data ?? []).filter((row) => row.bucket_id === bucket && wanted.has(row.name)).map((row) => row.name)
    if (orphans.length === 0) return
    const { error: removeError } = await admin.storage.from(bucket).remove(orphans)
    if (removeError) throw removeError
  } catch (error) {
    console.error('[entre-deux] Nettoyage des fichiers différé à la tâche quotidienne :', error)
  }
}
