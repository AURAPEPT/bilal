/**
 * Résultat standard des Server Actions (propriétaire : agent FIL ; importé par tous).
 *
 *   const result = await deletePost(id)
 *   if (!result.ok) toast.error(result.error) // message français, prêt à afficher
 *
 * `error` ne contient jamais de détail technique : utiliser `humanizeError()`
 * (src/lib/errors.ts) pour le produire à partir d'une erreur Supabase / réseau.
 * `fieldErrors` (facultatif) : erreurs de validation par champ (formulaires).
 */
export type ActionResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; error: string; fieldErrors?: Record<string, string[] | undefined> }

/** Succès. `ok()` sans argument pour `ActionResult<void>`. */
export function ok(): ActionResult<void>
export function ok<T>(data: T): ActionResult<T>
export function ok<T>(data?: T): ActionResult<T | void> {
  return { ok: true, data }
}

/** Échec avec un message français affichable (et éventuellement des erreurs par champ). */
export function fail<T = never>(
  error: string,
  fieldErrors?: Record<string, string[] | undefined>,
): ActionResult<T> {
  return fieldErrors ? { ok: false, error, fieldErrors } : { ok: false, error }
}
