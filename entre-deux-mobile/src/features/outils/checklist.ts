/**
 * Liste de contrôle avant un entretien (Outils) : cases cochées gardées sur le téléphone.
 * Schéma versionné, validé à la lecture ; une donnée illisible donne une liste vide.
 */
import { z } from 'zod'
import { persisted, usePersisted, type Persisted } from '@/features/suivi/persisted'
import { INTERVIEW_CHECKLIST } from './content'

export const CHECKLIST_STORAGE_KEY = 'entre-deux:outils:checklist:v1'

export type ChecklistData = { version: 1; checked: string[] }

export const EMPTY_CHECKLIST: ChecklistData = { version: 1, checked: [] }

const KNOWN_IDS = new Set(INTERVIEW_CHECKLIST.map((item) => item.id))

const schema = z.object({ version: z.literal(1), checked: z.array(z.unknown()).max(100) })

export function parseChecklist(raw: unknown): ChecklistData {
  const parsed = schema.safeParse(raw)
  if (!parsed.success) return EMPTY_CHECKLIST
  const checked = [...new Set(parsed.data.checked.filter((id): id is string => typeof id === 'string' && KNOWN_IDS.has(id)))]
  return { version: 1, checked }
}

export function toggleChecklistItem(data: ChecklistData, id: string): ChecklistData {
  if (!KNOWN_IDS.has(id)) return data
  const checked = data.checked.includes(id) ? data.checked.filter((item) => item !== id) : [...data.checked, id]
  return { version: 1, checked }
}

export function checklistStore(): Persisted<ChecklistData> {
  return persisted({ key: CHECKLIST_STORAGE_KEY, parse: parseChecklist, empty: EMPTY_CHECKLIST })
}

/** Remet toutes les cases à zéro (et efface la donnée du téléphone). */
export function resetChecklist(): Promise<void> {
  return checklistStore().reset()
}

export function useChecklist() {
  const store = checklistStore()
  const { ready, value } = usePersisted(store)
  return {
    ready,
    checked: value.checked,
    toggle: (id: string) => store.update((data) => toggleChecklistItem(data, id)),
    reset: resetChecklist,
  }
}
