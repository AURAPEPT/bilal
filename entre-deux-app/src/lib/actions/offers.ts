'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { LIMITS } from '@/config/policy'
import { Constants } from '@/lib/database.types'
import { getSessionUser } from '@/lib/auth'
import { fail, ok, type ActionResult } from '@/lib/actions/result'
import { humanizeError, SESSION_EXPIRED_MESSAGE } from '@/lib/errors'
import {
  normalizeOfferUrl,
  OFFER_CERTIFICATION_ERROR,
  OFFER_DEFAULT_DURATION,
  OFFER_DURATION_OPTIONS,
} from '@/lib/offers/rules'
import { getOffers } from '@/lib/offers/queries'
import type { OfferPage } from '@/lib/offers/types'
import { createClient } from '@/lib/supabase/server'

/*
 * Server Actions des bons plans (propriétaire : agent FIL).
 * Entrée validée par zod, utilisateur revérifié, auteur = session, client RLS uniquement.
 */

const uuid = z.guid({ message: 'Cette offre n’existe pas (ou plus).' })

/** Texte facultatif : espaces retirés, vide → null, sans caractère de contrôle (sauf retours à la ligne). */
function optionalText(max: number, label: string, multiline = false) {
  return z
    .string()
    .optional()
    .transform((value) => {
      const cleaned = (value ?? '').replace(/\r\n?/g, '\n').trim()
      return cleaned.length > 0 ? cleaned : null
    })
    .refine((value) => value === null || value.length <= max, `${label} : ${max} caractères maximum.`)
    .refine(
      // eslint-disable-next-line no-control-regex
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
          // eslint-disable-next-line no-control-regex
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
    .optional()
    .transform((value) => (value ?? '').trim())
    .refine((value) => value === '' || value.length <= LIMITS.offerUrl, `Lien : ${LIMITS.offerUrl} caractères maximum.`)
    .refine(
      (value) => value === '' || normalizeOfferUrl(value) !== null,
      'Le lien doit commencer par https:// (adresse sécurisée), par exemple https://www.site-employeur.fr/offre.',
    )
    .transform((value) => (value === '' ? null : normalizeOfferUrl(value))),
  description: requiredText(LIMITS.offerDescription, 'Description', 'Décris le poste : missions, horaires, conditions…', true),
  contact: optionalText(LIMITS.offerContact, 'Comment postuler'),
  duration: z.coerce
    .number()
    .int()
    .refine((value) => (OFFER_DURATION_OPTIONS as readonly number[]).includes(value), 'Choisis une durée de publication.')
    .default(OFFER_DEFAULT_DURATION),
  certify: z.literal('on', { message: OFFER_CERTIFICATION_ERROR }),
})

export type OfferFormState = {
  ok: boolean
  error?: string
  fieldErrors?: Record<string, string[] | undefined>
  /** Valeurs saisies, renvoyées pour ne rien perdre en cas d'erreur. */
  values?: Record<string, string>
}

const FIELDS = ['contract', 'title', 'company', 'city', 'salary', 'url', 'description', 'contact', 'duration', 'certify'] as const

/** Publie une offre (formulaire /taff/nouveau, useActionState). Redirige vers /taff si succès. */
export async function createOffer(_prev: OfferFormState, formData: FormData): Promise<OfferFormState> {
  const raw: Record<string, string> = {}
  for (const field of FIELDS) {
    const value = formData.get(field)
    if (typeof value === 'string') raw[field] = value.slice(0, 4000)
  }

  const user = await getSessionUser()
  if (!user) return { ok: false, error: SESSION_EXPIRED_MESSAGE, values: raw }

  const parsed = offerSchema.safeParse(raw)
  if (!parsed.success) {
    return {
      ok: false,
      error: 'Vérifie les champs signalés.',
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
      values: raw,
    }
  }
  const offer = parsed.data

  const supabase = await createClient()
  const expiresAt = new Date(Date.now() + offer.duration * 24 * 60 * 60 * 1000 - 60_000) // marge : ≤ 90 j après created_at
  const { error } = await supabase.from('job_offers').insert({
    author_id: user.id,
    contract: offer.contract,
    title: offer.title,
    company: offer.company,
    city: offer.city,
    salary: offer.salary,
    url: offer.url,
    description: offer.description,
    contact: offer.contact,
    expires_at: expiresAt.toISOString(),
  })
  if (error) return { ok: false, error: humanizeError(error), values: raw }

  revalidatePath('/taff')
  redirect('/taff?publiee=1')
}

/** Supprime une de ses offres. */
export async function deleteOffer(offerId: string): Promise<ActionResult> {
  const parsed = uuid.safeParse(offerId)
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Offre introuvable.')
  const user = await getSessionUser()
  if (!user) return fail(SESSION_EXPIRED_MESSAGE)

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('job_offers')
    .delete()
    .eq('id', parsed.data)
    .eq('author_id', user.id)
    .select('id')
  if (error) return fail(humanizeError(error))
  if (!data || data.length === 0) return fail('Cette offre n’existe plus, ou tu ne peux pas la supprimer.')
  return ok()
}

/** « Intéressé·e » : ajoute ou retire son intérêt (idempotent). */
export async function setOfferInterest(offerId: string, interested: boolean): Promise<ActionResult<{ interested: boolean }>> {
  const parsed = z.object({ offerId: uuid, interested: z.boolean() }).safeParse({ offerId, interested })
  if (!parsed.success) return fail('Cette offre n’existe pas (ou plus).')
  const user = await getSessionUser()
  if (!user) return fail(SESSION_EXPIRED_MESSAGE)

  const supabase = await createClient()
  if (parsed.data.interested) {
    const { error } = await supabase
      .from('offer_interests')
      .upsert({ offer_id: parsed.data.offerId, user_id: user.id }, { onConflict: 'offer_id,user_id', ignoreDuplicates: true })
    if (error && error.code !== '23505') {
      if (error.code === '42501') return fail('Tu ne peux pas te dire intéressé·e par cette offre.')
      return fail(humanizeError(error))
    }
  } else {
    const { error } = await supabase
      .from('offer_interests')
      .delete()
      .eq('offer_id', parsed.data.offerId)
      .eq('user_id', user.id)
    if (error) return fail(humanizeError(error))
  }
  return ok({ interested: parsed.data.interested })
}

const filtersSchema = z.object({
  contract: z.enum(Constants.public.Enums.contract_type).optional(),
  q: z.string().max(100).optional(),
  city: z.string().max(100).optional(),
  sort: z.enum(['recent', 'expiration']).optional(),
})

/** Page suivante des offres (mêmes filtres). */
export async function loadMoreOffers(
  filters: { contract?: string; q?: string; city?: string; sort?: string },
  cursor: { at: string; id: string },
): Promise<ActionResult<OfferPage>> {
  const f = filtersSchema.safeParse(filters ?? {})
  const c = z
    .object({ at: z.string().max(40).refine((v) => !Number.isNaN(Date.parse(v))), id: uuid })
    .safeParse(cursor)
  if (!f.success || !c.success) return fail('Impossible de charger la suite. Recharge la page.')
  const user = await getSessionUser()
  if (!user) return fail(SESSION_EXPIRED_MESSAGE)
  try {
    return ok(await getOffers({ ...f.data, cursor: c.data }))
  } catch (error) {
    console.error('[entre-deux] loadMoreOffers :', error)
    return fail(humanizeError(error))
  }
}
