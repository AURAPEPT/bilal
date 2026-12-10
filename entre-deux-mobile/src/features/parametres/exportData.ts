// Propriétaire : MOBILE-SOCIAL
/**
 * « Télécharger mes données » (RGPD, art. 15 et 20) : `rpc('export_my_data')` (comme la route
 * /parametres/export du site), écrit dans un fichier JSON du cache, puis feuille de partage iOS
 * (enregistrer dans Fichiers, AirDrop, mail…). Repli : partage du texte (`Share.share`).
 * Le fichier temporaire est effacé ensuite : il contient des données personnelles.
 */
import { File, Paths } from 'expo-file-system'
import * as Sharing from 'expo-sharing'
import { Share } from 'react-native'
import { supabase } from '@/lib/supabase'
import { humanizeError } from '@/shared/errors'

export function exportFileName(now: Date = new Date()): string {
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  return `entre-deux-mes-donnees-${day}.json`
}

export type ExportOutcome = { ok: true } | { ok: false; error: string }

export async function exportMyData(): Promise<ExportOutcome> {
  const { data, error } = await supabase.rpc('export_my_data')
  if (error || data === null) return { ok: false, error: humanizeError(error) }
  const json = JSON.stringify(data, null, 2)
  const name = exportFileName()

  let file: File | null = null
  try {
    if (await Sharing.isAvailableAsync()) {
      file = new File(Paths.cache, name)
      if (file.exists) file.delete()
      file.create()
      await file.write(json)
      await Sharing.shareAsync(file.uri, { mimeType: 'application/json', UTI: 'public.json', dialogTitle: 'Mes données Entre-Deux' })
    } else {
      await Share.share({ title: name, message: json })
    }
    return { ok: true }
  } catch (shareError) {
    return { ok: false, error: humanizeError(shareError) }
  } finally {
    try {
      if (file?.exists) file.delete()
    } catch {
      // Fichier du cache : le système le purgera.
    }
  }
}
