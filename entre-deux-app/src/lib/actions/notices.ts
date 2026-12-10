'use server'

import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { LIMITS } from '@/config/policy'
import { Constants } from '@/lib/database.types'
import { sendEmail } from '@/lib/email/send'
import { errorCode, GENERIC_ERROR_MESSAGE } from '@/lib/errors'
import { dsaContactEmail, noticeAcknowledgementEmail } from '@/lib/moderation/emails'
import { checkNoticeFormToken, createNoticeFormToken, requesterHash } from '@/lib/moderation/form-token'
import { ANONYMOUS_NOTICE_REASON, NOTICE_HONEYPOT_FIELD, shortReference } from '@/lib/moderation/labels'
import { parseSiteContentUrl, siteUrlErrorMessage } from '@/lib/moderation/targets'
import { createAdminClient } from '@/lib/supabase/admin'

/*
 * Formulaire public /signaler (art. 16 DSA, propriétaire : agent MODÉRATION).
 * Ouvert à toute personne, sans compte : la seule écriture possible dans public_notices passe
 * par le client service_role, utilisé ICI UNIQUEMENT pour l'insertion (et l'horodatage de
 * l'accusé de réception de la notice qui vient d'être créée). Protections : zod strict, champ
 * « pot de miel », jeton signé (délai minimal, usage unique), limites en base (globale, par
 * e-mail, par empreinte d'IP — l'IP n'est jamais enregistrée en clair).
 */

export type NoticeFormState = {
  ok: boolean
  error?: string
  fieldErrors?: Record<string, string[] | undefined>
  /** Valeurs saisies, renvoyées pour ne rien perdre en cas d'erreur. */
  values?: Record<string, string>
  /** Nouveau jeton quand l'ancien a expiré. */
  token?: string
}

const FIELDS = ['target_url', 'reason', 'details', 'reporter_name', 'reporter_email', 'good_faith'] as const
const CONTROL = /[\u0000-\u001f\u007f]/
const CONTROL_MULTILINE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/

const NAME_REQUIRED = 'Indique ton nom : il nous permet de traiter ton signalement.'
const EMAIL_REQUIRED = 'Indique ton e-mail : on t’y envoie l’accusé de réception et la décision.'

const optionalLine = (max: number, label: string) =>
  z
    .string()
    .optional()
    .transform((value) => (value ?? '').replace(/\s+/g, ' ').trim())
    .refine((value) => value.length <= max, `${label} : ${max} caractères maximum.`)
    .refine((value) => !CONTROL.test(value), `${label} : caractères non autorisés.`)
    .transform((value) => (value === '' ? null : value))

const noticeSchema = z
  .object({
    target_url: z
      .string({ message: siteUrlErrorMessage('empty') })
      .transform((value) => value.trim())
      .pipe(z.string().min(1, siteUrlErrorMessage('empty')).max(LIMITS.noticeTargetUrl, 'Cette adresse est trop longue.'))
      .transform((value, ctx) => {
        const parsed = parseSiteContentUrl(value)
        if (!parsed.ok) {
          ctx.addIssue({ code: 'custom', message: siteUrlErrorMessage(parsed.reason) })
          return z.NEVER
        }
        return parsed.normalized
      }),
    reason: z.enum(Constants.public.Enums.notice_reason, { message: 'Choisis le motif du signalement.' }),
    details: z
      .string({ message: 'Explique pourquoi ce contenu est illégal.' })
      .transform((value) => value.replace(/\r\n?/g, '\n').trim())
      .pipe(
        z
          .string()
          .min(15, 'Explique en une ou deux phrases pourquoi ce contenu est illégal.')
          .max(LIMITS.noticeDetails, `${LIMITS.noticeDetails} caractères maximum.`)
          .refine((value) => !CONTROL_MULTILINE.test(value), 'Ton explication contient des caractères non autorisés.'),
      ),
    reporter_name: optionalLine(LIMITS.noticeReporterName, 'Nom'),
    reporter_email: z
      .string()
      .optional()
      .transform((value) => (value ?? '').trim())
      .refine((value) => value === '' || value.length <= LIMITS.noticeReporterEmail, 'Cette adresse e-mail est trop longue.')
      .refine((value) => value === '' || z.email().safeParse(value).success, 'Cette adresse e-mail n’est pas valide. Vérifie-la.')
      .transform((value) => (value === '' ? null : value)),
    good_faith: z.literal('on', {
      message: 'Coche la déclaration de bonne foi pour envoyer ton signalement.',
    }),
  })
  .superRefine((data, ctx) => {
    if (data.reason === ANONYMOUS_NOTICE_REASON) return
    if (!data.reporter_name) {
      ctx.addIssue({ code: 'custom', path: ['reporter_name'], message: NAME_REQUIRED })
    }
    if (!data.reporter_email) {
      ctx.addIssue({
        code: 'custom',
        path: ['reporter_email'],
        message: EMAIL_REQUIRED,
      })
    }
  })

/** Envoie une notice (useActionState). Redirige vers la page de confirmation si tout va bien. */
export async function submitNotice(_prev: NoticeFormState, formData: FormData): Promise<NoticeFormState> {
  const now = Date.now()
  const values: Record<string, string> = {}
  for (const field of FIELDS) {
    const value = formData.get(field)
    if (typeof value === 'string') values[field] = value.slice(0, 4000)
  }

  // Pot de miel : un champ invisible rempli = robot. Message neutre (aucune insertion).
  const honeypot = formData.get(NOTICE_HONEYPOT_FIELD)
  if (typeof honeypot === 'string' && honeypot.trim() !== '') {
    return { ok: false, error: 'Ton signalement n’a pas pu être envoyé. Recharge la page et réessaie.', values }
  }

  // Jeton signé : délai minimal de remplissage, formulaire pas trop ancien, non falsifié, usage unique.
  const check = checkNoticeFormToken(formData.get('form_token'), now)
  if (check.status === 'expired' || check.status === 'invalid') {
    // Nouveau jeton, non antidaté : le délai minimal de remplissage s'applique à nouveau.
    return {
      ok: false,
      error: 'Le formulaire a expiré. Vérifie tes informations puis renvoie-le dans quelques secondes (rien n’a été perdu).',
      values,
      token: createNoticeFormToken(now),
    }
  }

  const parsed = noticeSchema.safeParse(values)
  if (!parsed.success) {
    const fieldErrors: Record<string, string[] | undefined> = z.flattenError(parsed.error).fieldErrors
    // Le superRefine (nom et e-mail obligatoires) ne tourne qu'une fois les autres champs
    // valides : on signale tout de suite les champs de contact manquants, en une seule passe.
    if (values.reason !== ANONYMOUS_NOTICE_REASON) {
      if (!values.reporter_name?.trim() && !fieldErrors.reporter_name) {
        fieldErrors.reporter_name = [NAME_REQUIRED]
      }
      if (!values.reporter_email?.trim() && !fieldErrors.reporter_email) {
        fieldErrors.reporter_email = [EMAIL_REQUIRED]
      }
    }
    return { ok: false, error: 'Vérifie les champs signalés.', fieldErrors, values }
  }
  // Après la validation : un envoi trop rapide d'un formulaire incomplet montre d'abord les champs à corriger.
  if (check.status === 'too_fast') {
    return { ok: false, error: 'Prends quelques secondes pour relire ton signalement, puis renvoie-le.', values }
  }
  const formNonce = check.nonce
  const notice = parsed.data

  let admin: ReturnType<typeof createAdminClient>
  try {
    admin = createAdminClient()
  } catch {
    return { ok: false, error: GENERIC_ERROR_MESSAGE, values }
  }

  const { data, error } = await admin
    .from('public_notices')
    .insert({
      target_url: notice.target_url,
      reason: notice.reason,
      details: notice.details,
      reporter_name: notice.reporter_name,
      reporter_email: notice.reporter_email,
      good_faith: true,
      form_nonce: formNonce,
      requester_hash: requesterHash(await headers()),
    })
    .select('id, created_at')
    .single()

  if (error || !data) {
    // Même formulaire envoyé deux fois (double clic, retour arrière) : nonce déjà enregistré.
    if (error?.code === '23505') {
      return {
        ok: false,
        error: 'Ce signalement a déjà été envoyé. Pour en faire un autre, recharge la page.',
        values,
        token: createNoticeFormToken(now),
      }
    }
    if (errorCode(error) === 'rate_limited') {
      const contact = dsaContactEmail()
      return {
        ok: false,
        error: `Trop de signalements ont été envoyés récemment (depuis cette connexion, avec cette adresse e-mail ou sur l’ensemble du site). Réessaie dans quelques heures${contact ? ` ou écris à ${contact}` : ''}. En cas de danger immédiat, appelle le 17 ou le 112.`,
        values,
      }
    }
    console.error('[signaler] insertion de la notice impossible')
    return { ok: false, error: GENERIC_ERROR_MESSAGE, values }
  }

  // Accusé de réception sans retard (art. 16 §4) ; un échec d'envoi ne fait pas échouer la notice :
  // acknowledged_at reste vide, la modération le voit et peut renvoyer l'e-mail depuis /admin.
  let acknowledgement: 'envoye' | 'differe' | 'aucun' = 'aucun'
  if (notice.reporter_email) {
    const email = noticeAcknowledgementEmail({
      id: data.id,
      reporterName: notice.reporter_name,
      targetUrl: notice.target_url,
      reason: notice.reason,
      createdAt: data.created_at,
    })
    const contact = dsaContactEmail()
    const sent = await sendEmail({ to: notice.reporter_email, ...email, ...(contact ? { replyTo: contact } : {}) })
    if (sent.ok) {
      const { error: ackError } = await admin
        .from('public_notices')
        .update({ acknowledged_at: new Date().toISOString() })
        .eq('id', data.id)
      if (ackError) console.error('[signaler] horodatage de l’accusé de réception impossible')
      acknowledgement = 'envoye'
    } else {
      acknowledgement = 'differe'
    }
  }

  redirect(`/signaler/envoye?ref=${encodeURIComponent(shortReference(data.id))}&accuse=${acknowledgement}`)
}
