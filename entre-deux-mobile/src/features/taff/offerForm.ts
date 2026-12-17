/**
 * Formulaire « Publier un bon plan » : mêmes champs, règles et messages que le site
 * (src/lib/actions/offers.ts, `offerSchema`). Validation sur le téléphone, puis la base revérifie
 * tout (contraintes CHECK, RLS, filtre de contenu, limite de 10 offres par jour).
 */
import { z } from 'zod'
import { LIMITS } from '@/shared/config/policy'
import { Constants } from '@/shared/database.types'
import type { ContractType } from '@/shared/labels'
import { OFFER_CERTIFICATION_ERROR, OFFER_DEFAULT_DURATION, OFFER_DURATION_OPTIONS, normalizeOfferUrl } from '@/shared/offers/rules'

const DAY_MS = 24 * 60 * 60 * 1000

export type OfferFormInput = {
  contract: ContractType | null
  title: string
  company: string
  city: string
  salary: string
  url: string
  description: string
  contact: string
  duration: number
  certify: boolean
}

export type OfferFormField = keyof OfferFormInput

/** Ordre des champs à l'écran (focus sur la première erreur). */
export const OFFER_FIELD_ORDER: readonly OfferFormField[] = ['contract', 'title', 'company', 'city', 'salary', 'description', 'url', 'contact', 'duration', 'certify']

export const EMPTY_OFFER_FORM: OfferFormInput = {
  contract: null,
  title: '',
  company: '',
  city: '',
  salary: '',
  url: '',
  description: '',
  contact: '',
  duration: OFFER_DEFAULT_DURATION,
  // Jamais pré-cochée (CONFORMITE.md D2 du site).
  certify: false,
}

export const OFFER_FORM_ERROR = 'Vérifie les champs signalés.'

/** Texte facultatif : espaces retirés, vide → null, sans caractère de contrôle (sauf retours à la ligne). */
function optionalText(max: number, label: string, multiline = false) {
  return z
    .string()
    .transform((value) => {
      const cleaned = value.replace(/\r\n?/g, '\n').trim()
      return cleaned.length > 0 ? cleaned : null
    })
    .refine((value) => value === null || value.length <= max, `${label} : ${max} caractères maximum.`)
    .refine(
      (value) => value === null || !(multiline ? /[\u0000-\u0008\u000b-\u001f\u007f]/ : /[\u0000-\u001f\u007f]/).test(value),
      `${label} : caractères non autorisés.`,
    )
}

/** Texte obligatoire (une ligne, ou plusieurs si multiline), espaces retirés. */
function requiredText(max: number, label: string, missing: string, multiline = false) {
  return z
    .string({ message: missing })
    .transform((value) => value.replace(/\r\n?/g, '\n').trim())
    .pipe(
      z
        .string()
        .min(1, missing)
        .max(max, `${label} : ${max} caractères maximum.`)
        .refine(
          (value) => !(multiline ? /[\u0000-\u0008\u000b-\u001f\u007f]/ : /[\u0000-\u001f\u007f]/).test(value),
          `${label} : caractères non autorisés.`,
        ),
    )
}

const offerSchema = z.object({
  contract: z.enum(Constants.public.Enums.contract_type, { message: 'Choisis le type de contrat.' }),
  title: requiredText(LIMITS.offerTitle, 'Intitulé du poste', 'Indique l’intitulé du poste (ex. « Préparateur·rice de commandes »).'),
  // Pas d'offre anonyme (C. trav. L5332-2) ; lieu de travail exact (L5331-3).
  company: requiredText(LIMITS.offerCompany, 'Employeur', 'Indique l’employeur (ou l’agence d’intérim) : pas d’offre anonyme.'),
  city: requiredText(LIMITS.offerCity, 'Ville du poste', 'Indique la ville du poste.'),
  salary: optionalText(LIMITS.offerSalary, 'Salaire'),
  url: z
    .string()
    .transform((value) => value.trim())
    .refine((value) => value === '' || value.length <= LIMITS.offerUrl, `Lien : ${LIMITS.offerUrl} caractères maximum.`)
    .refine(
      (value) => value === '' || normalizeOfferUrl(value) !== null,
      'Le lien doit commencer par https:// (adresse sécurisée), par exemple https://www.site-employeur.fr/offre.',
    )
    .transform((value) => (value === '' ? null : normalizeOfferUrl(value))),
  description: requiredText(LIMITS.offerDescription, 'Description', 'Décris le poste : missions, horaires, conditions…', true),
  contact: optionalText(LIMITS.offerContact, 'Comment postuler'),
  duration: z
    .number()
    .int()
    .refine((value) => (OFFER_DURATION_OPTIONS as readonly number[]).includes(value), 'Choisis une durée de publication.'),
  certify: z.literal(true, { message: OFFER_CERTIFICATION_ERROR }),
})

export type OfferFormValues = z.output<typeof offerSchema>

export type OfferFormErrors = Partial<Record<OfferFormField, string>>

export function validateOfferForm(input: OfferFormInput): { ok: true; value: OfferFormValues } | { ok: false; errors: OfferFormErrors } {
  const parsed = offerSchema.safeParse({ ...input, contract: input.contract ?? undefined })
  if (parsed.success) return { ok: true, value: parsed.data }
  const errors: OfferFormErrors = {}
  for (const issue of parsed.error.issues) {
    const field = issue.path[0]
    if (typeof field === 'string' && (OFFER_FIELD_ORDER as readonly string[]).includes(field) && !errors[field as OfferFormField]) {
      errors[field as OfferFormField] = issue.message
    }
  }
  return { ok: false, errors }
}

/** Date d'expiration : maintenant + durée, moins une minute de marge (≤ 90 jours après created_at, comme le site). */
export function offerExpiresAt(duration: number, now: number): Date {
  return new Date(now + duration * DAY_MS - 60_000)
}

/** Première erreur dans l'ordre de l'écran. */
export function firstErrorField(errors: OfferFormErrors): OfferFormField | null {
  return OFFER_FIELD_ORDER.find((field) => Boolean(errors[field])) ?? null
}
