// Propriétaire : MOBILE-SOCIAL
/**
 * Modifier son profil, comme updateProfile (src/lib/actions/profile.ts) du site :
 * `profileSettingsSchema` partagé, `update` sur sa ligne de `profiles` (droits par colonne + RLS),
 * pseudo pris (23505) → deux variantes libres, aucune ligne modifiée → compte suspendu,
 * ancienne photo supprimée de son dossier après l'enregistrement. Une nouvelle photo a toujours
 * un NOUVEAU nom de fichier (uploadMedia), donc les caches d'image ne montrent pas l'ancienne.
 */
import { z } from 'zod'
import { availableSuggestions, FORM_ERROR } from '@/features/compte/onboarding'
import type { MyProfile } from '@/lib/auth'
import { isOwnMediaPath, removeUploadedMedia } from '@/lib/media'
import { supabase } from '@/lib/supabase'
import { humanizeError } from '@/shared/errors'
import { profileSettingsSchema, usernameTakenMessage } from '@/shared/profiles/validation'

export type ProfileValues = {
  username: string
  display_name: string
  avatar_path: string
  bio: string
  job_search: string
  city: string
  status: string
}

export type ProfileField = keyof ProfileValues
export type ProfileResult = { ok: true } | { ok: false; message: string; fieldErrors: Partial<Record<ProfileField, string>> }

export function profileValues(profile: MyProfile | null): ProfileValues {
  return {
    username: profile?.username ?? '',
    display_name: profile?.display_name ?? '',
    avatar_path: profile?.avatar_path ?? '',
    bio: profile?.bio ?? '',
    job_search: profile?.job_search ?? '',
    city: profile?.city ?? '',
    status: profile?.status ?? '',
  }
}

export function isProfileDirty(values: ProfileValues, profile: MyProfile | null): boolean {
  const initial = profileValues(profile)
  return (Object.keys(initial) as ProfileField[]).some((key) => values[key] !== initial[key])
}

function firstErrors(error: z.ZodError): Partial<Record<ProfileField, string>> {
  const flat = z.flattenError(error).fieldErrors as Record<string, string[] | undefined>
  const out: Partial<Record<ProfileField, string>> = {}
  for (const [field, messages] of Object.entries(flat)) if (messages?.[0]) out[field as ProfileField] = messages[0]
  return out
}

export async function updateMyProfile(userId: string, values: ProfileValues, current: MyProfile): Promise<ProfileResult> {
  const parsed = profileSettingsSchema.safeParse(values)
  if (!parsed.success) return { ok: false, message: FORM_ERROR, fieldErrors: firstErrors(parsed.error) }
  const data = parsed.data
  const nextAvatar = data.avatar_path || null
  // Une photo qui n'est pas dans mon dossier n'est jamais acceptée (le serveur le vérifie aussi).
  if (nextAvatar && nextAvatar !== current.avatar_path && !isOwnMediaPath(nextAvatar, userId)) {
    const message = 'Cette photo n’est pas valide. Choisis-en une autre.'
    return { ok: false, message, fieldErrors: { avatar_path: message } }
  }

  try {
    const { data: updated, error } = await supabase
      .from('profiles')
      .update({
        username: data.username,
        display_name: data.display_name,
        avatar_path: nextAvatar,
        bio: data.bio,
        job_search: data.job_search,
        city: data.city,
        status: data.status,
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

    const previous = current.avatar_path
    if (previous && previous !== nextAvatar && isOwnMediaPath(previous, userId)) {
      await removeUploadedMedia('avatars', [previous]).catch(() => undefined)
    }
    return { ok: true }
  } catch (error) {
    return { ok: false, message: humanizeError(error), fieldErrors: {} }
  }
}
