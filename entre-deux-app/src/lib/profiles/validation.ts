/*
 * Validation des profils (propriétaire : agent COMPTES). Isomorphe : utilisée par les
 * Server Actions (source de vérité) et par les formulaires (aides, maxLength).
 * Longueurs : src/config/policy.ts (identiques aux contraintes CHECK de la base).
 */
import { z } from 'zod'
import { LIMITS, MIN_SIGNUP_AGE } from '@/config/policy'
import { Constants } from '@/lib/database.types'
import { USERNAME_PATTERN } from './types'

export const USERNAME_HINT = '3 à 20 caractères : lettres minuscules, chiffres ou _.'

// Caractères de contrôle (la base les refuse dans display_name) ; la bio garde les retours à la ligne.
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/
const CONTROL_CHARS_EXCEPT_NEWLINE = /[\u0000-\u0009\u000b-\u001f\u007f]/

/** Chemin d'avatar exigé par la base : `{uid}/{uuid}.(jpg|png|webp)`. */
export const AVATAR_PATH_PATTERN = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp)$/

export const usernameSchema = z
  .string({ error: 'Choisis un pseudo.' })
  .trim()
  .toLowerCase()
  .regex(USERNAME_PATTERN, { error: USERNAME_HINT })

const displayNameSchema = z
  .string({ error: 'Indique le nom à afficher sur ton profil.' })
  .trim()
  .min(1, { error: 'Indique le nom à afficher sur ton profil.' })
  .max(LIMITS.displayName, { error: `${LIMITS.displayName} caractères maximum.` })
  .refine((value) => !CONTROL_CHARS.test(value), { error: 'Ce nom contient des caractères non autorisés.' })

/** Texte facultatif : vide → null. */
function optionalText(max: number, allowNewlines = false) {
  const forbidden = allowNewlines ? CONTROL_CHARS_EXCEPT_NEWLINE : CONTROL_CHARS
  return z
    .string()
    .optional()
    .transform((value) => (value ?? '').replace(/\r\n?/g, '\n').trim())
    .refine((value) => value.length <= max, { error: `${max} caractères maximum.` })
    .refine((value) => !forbidden.test(value), { error: 'Ce texte contient des caractères non autorisés.' })
    .transform((value) => (value === '' ? null : value))
}

const avatarPathSchema = z
  .string()
  .optional()
  .transform((value) => (value ?? '').trim())
  .refine((value) => value === '' || AVATAR_PATH_PATTERN.test(value), { error: 'Cette photo n’est pas valide. Choisis-en une autre.' })

const statusSchema = z.enum(Constants.public.Enums.profile_status, { error: 'Choisis ta situation.' })

const profileShape = {
  username: usernameSchema,
  display_name: displayNameSchema,
  avatar_path: avatarPathSchema,
  job_search: optionalText(LIMITS.jobSearch),
  city: optionalText(LIMITS.city),
  status: statusSchema,
}

/** Onboarding (/bienvenue) : attestation d'âge et acceptation des CGU obligatoires. */
export const onboardingSchema = z.object({
  ...profileShape,
  // Deux cases distinctes, jamais pré-cochées (docs/CONFORMITE.md, D1).
  age: z.literal('on', { error: `Entre-Deux est réservé aux ${MIN_SIGNUP_AGE} ans et plus.` }),
  terms: z.literal('on', {
    error: 'Pour continuer, accepte les conditions d’utilisation et la politique de confidentialité.',
  }),
})

/** Paramètres (/parametres) : mêmes champs + bio. */
export const profileSettingsSchema = z.object({
  ...profileShape,
  bio: optionalText(LIMITS.bio, true),
})

/** Valeurs renvoyées au formulaire pour le réafficher après une erreur. */
export type ProfileFormValues = {
  username: string
  display_name: string
  avatar_path: string
  job_search: string
  city: string
  status: string
  bio: string
}

/** Lit les champs texte d'un FormData (absents → chaîne vide). */
export function readProfileValues(formData: FormData): ProfileFormValues {
  const text = (name: string) => {
    const value = formData.get(name)
    return typeof value === 'string' ? value.slice(0, 2000) : ''
  }
  return {
    username: text('username'),
    display_name: text('display_name'),
    avatar_path: text('avatar_path'),
    job_search: text('job_search'),
    city: text('city'),
    status: text('status'),
    bio: text('bio'),
  }
}

/** « Lina Benali » → « lina_benali » (suggestion de pseudo, '' si impossible). */
export function usernameFromName(name: string): string {
  const slug = name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 20)
    .replace(/_+$/g, '')
  return USERNAME_PATTERN.test(slug) ? slug : ''
}

/** Saisie du pseudo normalisée au fil de la frappe (minuscules, sans accents, espaces → _). */
export function normalizeUsernameInput(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[\s\-.]/g, '_')
    .slice(0, 20)
}
