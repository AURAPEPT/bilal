/**
 * Inscription (« Bienvenue ») : mêmes champs, règles et messages que le site
 * (completeOnboarding de src/lib/actions/profile.ts, schéma onboardingSchema partagé).
 *
 * - Validation par `onboardingSchema` (src/shared/profiles/validation.ts, copie du site).
 * - Enregistrement : un `update` sur `profiles` (droits par colonne + RLS). Les horodatages
 *   envoyés (onboarded_at, terms_accepted_at, age_attested_at) sont remplacés par now() et
 *   figés par le trigger de la base.
 * - Pseudo déjà pris (23505) : message avec deux variantes libres vérifiées.
 * - Aucune ligne modifiée : compte suspendu.
 * - L'avatar a déjà été vérifié à l'envoi (media.ts → /api/v1/media/verify).
 */
import { z } from 'zod'
import { humanizeError } from '@/shared/errors'
import { onboardingSchema, usernameCandidates, usernameTakenMessage } from '@/shared/profiles/validation'
import { supabase } from '@/lib/supabase'
import { isOwnMediaPath, removeUploadedMedia } from '@/lib/media'
import type { MyProfile } from '@/lib/auth'

export const FORM_ERROR = 'Il manque quelque chose : vérifie les champs indiqués.'

export type OnboardingValues = {
  username: string
  display_name: string
  avatar_path: string
  job_search: string
  city: string
  status: string
  age: boolean
  terms: boolean
}

export type OnboardingField = keyof OnboardingValues

export type OnboardingResult =
  | { ok: true }
  | { ok: false; message: string; fieldErrors: Partial<Record<OnboardingField, string>> }

/** Valide sans rien envoyer (même schéma que le site). */
export function validateOnboarding(values: OnboardingValues) {
  return onboardingSchema.safeParse({
    username: values.username,
    display_name: values.display_name,
    avatar_path: values.avatar_path,
    job_search: values.job_search,
    city: values.city,
    status: values.status,
    // Cases à cocher : le schéma du site attend la valeur d'un formulaire HTML (« on »).
    age: values.age ? 'on' : undefined,
    terms: values.terms ? 'on' : undefined,
  })
}

/** Premier message d'erreur de chaque champ. */
export function firstFieldErrors(error: z.ZodError): Partial<Record<OnboardingField, string>> {
  const flat = z.flattenError(error).fieldErrors as Record<string, string[] | undefined>
  const out: Partial<Record<OnboardingField, string>> = {}
  for (const [field, messages] of Object.entries(flat)) {
    if (messages?.[0]) out[field as OnboardingField] = messages[0]
  }
  return out
}

/** Disponibilité d'un pseudo (`rpc('username_available')`) ; null si la vérification échoue. */
export async function isUsernameAvailable(name: string): Promise<boolean | null> {
  const { data, error } = await supabase.rpc('username_available', { name })
  if (error) return null
  return data === true
}

/** Jusqu'à deux variantes libres (vérifiées) d'un pseudo pris. */
export async function availableSuggestions(seed: string, city: string | null, limit = 2): Promise<string[]> {
  const found: string[] = []
  for (const candidate of usernameCandidates(seed, city).slice(0, 4)) {
    if ((await isUsernameAvailable(candidate)) === true) found.push(candidate)
    if (found.length === limit) break
  }
  return found
}

export async function completeOnboarding(userId: string, values: OnboardingValues, current: MyProfile): Promise<OnboardingResult> {
  const parsed = validateOnboarding(values)
  if (!parsed.success) return { ok: false, message: FORM_ERROR, fieldErrors: firstFieldErrors(parsed.error) }
  const data = parsed.data

  // Déjà fait (autre appareil, double envoi) : on continue simplement.
  if (current.onboarded_at) return { ok: true }

  try {
    const now = new Date().toISOString()
    const { data: updated, error } = await supabase
      .from('profiles')
      .update({
        username: data.username,
        display_name: data.display_name,
        avatar_path: data.avatar_path || null,
        job_search: data.job_search,
        city: data.city,
        status: data.status,
        onboarded_at: now,
        terms_accepted_at: now,
        age_attested_at: now,
      })
      .eq('id', userId)
      .select('id')
      .maybeSingle()

    if (error) {
      if (error.code === '23505') {
        const message = usernameTakenMessage(await availableSuggestions(data.username, data.city))
        return { ok: false, message, fieldErrors: { username: message } }
      }
      return { ok: false, message: humanizeError(error), fieldErrors: {} }
    }
    if (!updated) return { ok: false, message: humanizeError('account_suspended'), fieldErrors: {} }

    // Ancienne photo remplacée : supprimée de son dossier (best effort).
    const previous = current.avatar_path
    if (previous && previous !== (data.avatar_path || null) && isOwnMediaPath(previous, userId)) {
      await removeUploadedMedia('avatars', [previous])
    }
    return { ok: true }
  } catch (error) {
    return { ok: false, message: humanizeError(error), fieldErrors: {} }
  }
}
