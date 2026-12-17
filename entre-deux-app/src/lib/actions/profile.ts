'use server'

import { refresh } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { getSessionUser } from '@/lib/auth'
import { humanizeError } from '@/lib/errors'
import { isOwnMediaPath, verifyUploadedMedia } from '@/lib/media/verify'
import { safeNextPath } from '@/lib/profiles/auth-redirect'
import {
  onboardingSchema,
  profileSettingsSchema,
  readProfileValues,
  usernameCandidates,
  usernameTakenMessage,
  type ProfileFormValues,
} from '@/lib/profiles/validation'
import { createClient } from '@/lib/supabase/server'

/*
 * Server Actions du profil (propriétaire : agent COMPTES).
 * Chaque action revérifie la session et n'agit que sur la ligne de l'utilisateur connecté
 * (aucun identifiant n'est accepté du client). Les avatars envoyés sont vérifiés côté
 * serveur (contenu réel) avant d'être référencés ; l'ancien fichier est supprimé ensuite.
 */

export type ProfileFormState =
  | { status: 'idle' }
  | {
      status: 'error'
      /** Horodatage : distingue deux erreurs successives identiques. */
      at: number
      error: string
      fieldErrors?: Record<string, string[] | undefined>
      values?: ProfileFormValues & { age?: boolean; terms?: boolean }
    }
  | { status: 'saved'; savedAt: number }

type ServerClient = Awaited<ReturnType<typeof createClient>>
type FormEcho = ProfileFormValues & { age?: boolean; terms?: boolean }

const FORM_ERROR = 'Il manque quelque chose : vérifie les champs indiqués.'

function formError(
  error: string,
  values?: FormEcho,
  fieldErrors?: Record<string, string[] | undefined>,
): ProfileFormState {
  return { status: 'error', at: Date.now(), error, fieldErrors, values }
}

/** Propose deux pseudos libres (vérifiés) quand celui choisi est pris. */
async function availableSuggestions(supabase: ServerClient, seed: string, city: string | null): Promise<string[]> {
  const found: string[] = []
  for (const candidate of usernameCandidates(seed, city).slice(0, 4)) {
    const { data } = await supabase.rpc('username_available', { name: candidate })
    if (data === true) found.push(candidate)
    if (found.length === 2) break
  }
  return found
}

/** Supprime un ancien avatar, seulement s'il est bien dans le dossier de l'utilisateur. */
async function removeOldAvatar(supabase: ServerClient, path: string | null, userId: string, keep: string | null) {
  if (!path || path === keep || !isOwnMediaPath(path, userId)) return
  const { error } = await supabase.storage.from('avatars').remove([path])
  if (error) console.error('[entre-deux] Ancien avatar non supprimé :', error.message)
}

/**
 * Vérifie l'avatar envoyé s'il est nouveau (le module supprime un fichier invalide).
 * Renvoie un message d'erreur, ou null si tout va bien.
 */
async function checkNewAvatar(path: string, current: string | null, userId: string): Promise<string | null> {
  if (!path || path === current) return null
  const verdict = await verifyUploadedMedia('avatars', path, userId, 'image')
  return verdict.ok ? null : verdict.error
}

/**
 * Onboarding (/bienvenue) : enregistre le profil, l'attestation d'âge et l'acceptation des
 * CGU (deux cases distinctes, cf. docs/CONFORMITE.md D1), puis redirige vers `next`.
 * Les horodatages envoyés sont remplacés par now() et figés par le trigger `profiles`.
 */
export async function completeOnboarding(_previous: ProfileFormState, formData: FormData): Promise<ProfileFormState> {
  const values = readProfileValues(formData)
  const consents = { age: formData.get('age') === 'on', terms: formData.get('terms') === 'on' }
  const echo = { ...values, ...consents }
  const next = safeNextPath(formData.get('next'))

  const user = await getSessionUser()
  if (!user) return formError(humanizeError('not_authenticated'), echo)

  const parsed = onboardingSchema.safeParse({
    ...values,
    age: formData.get('age') ?? undefined,
    terms: formData.get('terms') ?? undefined,
  })
  if (!parsed.success) return formError(FORM_ERROR, echo, z.flattenError(parsed.error).fieldErrors)
  const data = parsed.data

  // redirect() lève une exception : il reste hors du try.
  try {
    const supabase = await createClient()
    const { data: current, error: readError } = await supabase
      .from('profiles')
      .select('avatar_path, onboarded_at')
      .eq('id', user.id)
      .maybeSingle()
    if (readError) return formError(humanizeError(readError), echo)
    if (!current) return formError(humanizeError('not_found'), echo)

    // Déjà fait (autre onglet, double envoi) : on continue simplement.
    if (!current.onboarded_at) {
      const failure = await saveOnboarding(supabase, user.id, data, current.avatar_path, echo)
      if (failure) return failure
    }
  } catch (error) {
    return formError(humanizeError(error), echo)
  }

  redirect(next)
}

type OnboardingData = z.infer<typeof onboardingSchema>

async function saveOnboarding(
  supabase: ServerClient,
  userId: string,
  data: OnboardingData,
  currentAvatar: string | null,
  echo: FormEcho,
): Promise<ProfileFormState | null> {
  const avatarError = await checkNewAvatar(data.avatar_path, currentAvatar, userId)
  if (avatarError) return formError(avatarError, { ...echo, avatar_path: '' }, { avatar_path: [avatarError] })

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
      // Valeurs non nulles : le trigger les remplace par now() et les rend définitives.
      onboarded_at: now,
      terms_accepted_at: now,
      age_attested_at: now,
    })
    .eq('id', userId)
    .select('id')
    .maybeSingle()

  if (error) {
    if (error.code === '23505') {
      const message = usernameTakenMessage(await availableSuggestions(supabase, data.username, data.city))
      return formError(message, echo, { username: [message] })
    }
    return formError(humanizeError(error), echo)
  }
  if (!updated) return formError(humanizeError('account_suspended'), echo)

  await removeOldAvatar(supabase, currentAvatar, userId, data.avatar_path || null)
  return null
}

/**
 * Paramètres (/parametres) : met à jour le profil (pseudo, nom, photo, bio, recherche,
 * ville, situation, « Coups de pouce »). Photo retirée (`avatar_path` vide) ou remplacée : l'ancien fichier
 * est supprimé de son dossier après l'enregistrement.
 */
export async function updateProfile(_previous: ProfileFormState, formData: FormData): Promise<ProfileFormState> {
  const values = readProfileValues(formData)

  const user = await getSessionUser()
  if (!user) return formError(humanizeError('not_authenticated'), values)

  const parsed = profileSettingsSchema.safeParse(values)
  if (!parsed.success) return formError(FORM_ERROR, values, z.flattenError(parsed.error).fieldErrors)
  const data = parsed.data

  try {
    const supabase = await createClient()
    const { data: current, error: readError } = await supabase
      .from('profiles')
      .select('avatar_path, onboarded_at')
      .eq('id', user.id)
      .maybeSingle()
    if (readError) return formError(humanizeError(readError), values)
    if (!current) return formError(humanizeError('not_found'), values)
    if (!current.onboarded_at) return formError(humanizeError('not_onboarded'), values)

    const avatarError = await checkNewAvatar(data.avatar_path, current.avatar_path, user.id)
    if (avatarError) {
      return formError(avatarError, { ...values, avatar_path: current.avatar_path ?? '' }, { avatar_path: [avatarError] })
    }

    const nextAvatar = data.avatar_path || null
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
        help_topics: data.help_topics,
      })
      .eq('id', user.id)
      .select('id')
      .maybeSingle()

    if (error) {
      if (error.code === '23505') {
        const message = usernameTakenMessage(await availableSuggestions(supabase, data.username, data.city))
        return formError(message, values, { username: [message] })
      }
      return formError(humanizeError(error), values)
    }
    if (!updated) return formError(humanizeError('account_suspended'), values)

    await removeOldAvatar(supabase, current.avatar_path, user.id, nextAvatar)
  } catch (error) {
    return formError(humanizeError(error), values)
  }

  // Rafraîchit la page (coquille comprise : avatar et nom du menu).
  refresh()
  return { status: 'saved', savedAt: Date.now() }
}
