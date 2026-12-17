/**
 * Fichier CSV de « Mon récap » : écrit dans le CACHE de l'appli, partagé avec la feuille de
 * partage d'iOS (expo-sharing), puis effacé. Rien n'est envoyé à Entre-Deux : c'est la personne
 * qui choisit où l'envoyer (mail à son conseiller, Fichiers…).
 *
 * API vérifiée le 11 décembre 2026 dans la doc d'Expo SDK 58 et dans les types installés :
 * - expo-file-system 58.0.17, nouvelle API (docs.expo.dev/versions/v58.0.0/sdk/filesystem) :
 *   `new File(Paths.cache, 'x.txt')`, `file.create()`, `await file.write(texte)` (Promise),
 *   `Directory.create({ intermediates, idempotent })`, `delete()` (synchrone), `exists`.
 * - expo-sharing 58.0.24 (docs.expo.dev/versions/v58.0.0/sdk/sharing) :
 *   `isAvailableAsync()`, `shareAsync(url, { mimeType, UTI, dialogTitle })`. Sur iOS, la promesse
 *   se résout à la fermeture de la feuille (SharingModule.swift : `completionWithItemsHandler`
 *   « Resolve unconditionally ») ; le fichier peut alors être effacé. Le web ne partage pas de
 *   fichier local par adresse (doc) : l'export y est indisponible.
 *
 * Le dossier `suivi-exports/` est vidé avant chaque export, après le partage, et par
 * `clearSuivi()` (« Tout effacer »).
 */
import { Directory, File, Paths } from 'expo-file-system'
import * as Sharing from 'expo-sharing'
import { Platform } from 'react-native'

const EXPORT_DIRECTORY = 'suivi-exports'

/** Type du fichier pour iOS : son extension « csv » est celle du nom (aucune copie renommée). */
const CSV_UTI = 'public.comma-separated-values-text'

function exportDirectory(): Directory {
  return new Directory(Paths.cache, EXPORT_DIRECTORY)
}

/** Efface les CSV du récap encore présents dans le cache (sans lever). */
export function deleteRecapExports(): void {
  if (Platform.OS === 'web') return
  try {
    const directory = exportDirectory()
    if (directory.exists) directory.delete()
  } catch {
    // Cache indisponible : iOS le videra de lui-même.
  }
}

export type ShareFileOutcome = 'shared' | 'unavailable' | 'failed'

/** Écrit `content` dans `cache/suivi-exports/<name>`, ouvre la feuille de partage, puis efface. */
export async function shareCsvFile(name: string, content: string, dialogTitle: string): Promise<ShareFileOutcome> {
  if (Platform.OS === 'web') return 'unavailable'
  try {
    if (!(await Sharing.isAvailableAsync())) return 'unavailable'
  } catch {
    return 'unavailable'
  }
  deleteRecapExports()
  try {
    const directory = exportDirectory()
    directory.create({ intermediates: true, idempotent: true })
    const file = new File(directory, name)
    file.create({ overwrite: true })
    await file.write(content)
    await Sharing.shareAsync(file.uri, { mimeType: 'text/csv', UTI: CSV_UTI, dialogTitle })
    return 'shared'
  } catch {
    return 'failed'
  } finally {
    deleteRecapExports()
  }
}
