'use client'

import { startTransition, useActionState, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link2, Mail, ShieldAlert, User } from 'lucide-react'
import { Button, Checkbox, Field, Input, Select, Textarea } from '@/components/ui'
import { LIMITS } from '@/config/policy'
import { Constants } from '@/lib/database.types'
import { submitNotice, type NoticeFormState } from '@/lib/actions/notices'
import { ANONYMOUS_NOTICE_REASON, NOTICE_HONEYPOT_FIELD, NOTICE_REASON_LABELS } from '@/lib/moderation/labels'

const INITIAL: NoticeFormState = { ok: false }
const FIELD_ORDER = ['target_url', 'reason', 'details', 'reporter_name', 'reporter_email', 'good_faith']
const REASON_OPTIONS = Constants.public.Enums.notice_reason.map((value) => ({ value, label: NOTICE_REASON_LABELS[value] }))

/** Formulaire de notification d'un contenu illicite (art. 16 DSA), textes de docs/CONFORMITE.md D3. */
export function NoticeForm({ token, siteUrl }: { token: string; siteUrl: string }) {
  const [state, formAction, pending] = useActionState(submitNotice, INITIAL)
  const formRef = useRef<HTMLFormElement>(null)
  const values = state.values ?? {}
  const errors = state.fieldErrors ?? {}
  const [reason, setReason] = useState(values.reason ?? '')
  const anonymousAllowed = reason === ANONYMOUS_NOTICE_REASON

  // Après un envoi refusé : focus sur le premier champ en erreur (ou sur le message général).
  useEffect(() => {
    if (state.ok || (!state.error && !state.fieldErrors)) return
    const form = formRef.current
    if (!form) return
    const firstInvalid = FIELD_ORDER.find((name) => state.fieldErrors?.[name]?.length)
    const target = firstInvalid ? form.querySelector<HTMLElement>(`[name="${firstInvalid}"]`) : null
    ;(target ?? form.querySelector<HTMLElement>('[data-form-error]'))?.focus()
  }, [state])

  // Avec JS : envoi sans réinitialiser le formulaire (les champs restent remplis en cas d'erreur).
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    startTransition(() => formAction(data))
  }

  return (
    <form ref={formRef} action={formAction} onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      {state.error ? (
        <p
          data-form-error
          tabIndex={-1}
          role="alert"
          className="rounded-field bg-danger-soft px-4 py-3 text-sm font-semibold text-danger outline-none"
        >
          {state.error}
        </p>
      ) : null}

      <input type="hidden" name="form_token" value={state.token ?? token} />

      <Field
        label="Adresse exacte du contenu"
        hint="Copie le lien du post, du profil, du groupe ou de l’offre (Partager → Copier le lien)."
        error={errors.target_url}
        required
      >
        <Input
          name="target_url"
          icon={Link2}
          defaultValue={values.target_url}
          inputMode="url"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={LIMITS.noticeTargetUrl}
          placeholder={`${siteUrl}/post/…`}
          required
        />
      </Field>

      <Field label="Motif" error={errors.reason} required>
        <Select
          name="reason"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          options={REASON_OPTIONS}
          placeholder="Choisis le motif"
          required
        />
      </Field>

      {anonymousAllowed ? (
        <div role="note" className="flex gap-3 rounded-card border-2 border-warning bg-warning-soft p-4 text-[0.9375rem] text-ink">
          <ShieldAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-warning" />
          <p>
            Ne télécharge pas, ne copie pas et ne partage pas ce contenu, même pour le signaler : l’adresse suffit. Pour ce
            motif, ton nom et ton e-mail sont facultatifs.
          </p>
        </div>
      ) : null}

      <Field
        label="Pourquoi ce contenu est-il illégal ?"
        hint="Explique précisément ; cite la loi si tu la connais."
        error={errors.details}
        required
      >
        <Textarea
          name="details"
          defaultValue={values.details}
          maxLength={LIMITS.noticeDetails}
          showCount
          rows={5}
          required
          placeholder="Ex. ce post publie l’adresse et des photos d’une personne sans son accord"
        />
      </Field>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field
          label="Ton nom"
          hint="Pour t’envoyer l’accusé de réception et la décision."
          error={errors.reporter_name}
          required={!anonymousAllowed}
          optional={anonymousAllowed}
        >
          <Input
            name="reporter_name"
            icon={User}
            defaultValue={values.reporter_name}
            maxLength={LIMITS.noticeReporterName}
            autoComplete="name"
          />
        </Field>
        <Field
          label="Ton e-mail"
          hint="Pour t’envoyer l’accusé de réception et la décision."
          error={errors.reporter_email}
          required={!anonymousAllowed}
          optional={anonymousAllowed}
        >
          <Input
            name="reporter_email"
            type="email"
            icon={Mail}
            defaultValue={values.reporter_email}
            maxLength={LIMITS.noticeReporterEmail}
            autoComplete="email"
            inputMode="email"
            autoCapitalize="none"
            spellCheck={false}
          />
        </Field>
      </div>

      {/* Pot de miel : invisible et hors du parcours clavier ; un humain le laisse vide. */}
      <div aria-hidden="true" className="pointer-events-none absolute -left-[10000px] top-auto h-px w-px overflow-hidden">
        <label htmlFor="notice-hp">Ne pas remplir ce champ</label>
        <input id="notice-hp" type="text" name={NOTICE_HONEYPOT_FIELD} tabIndex={-1} autoComplete="off" defaultValue="" />
      </div>

      <Checkbox
        name="good_faith"
        required
        defaultChecked={false}
        error={errors.good_faith?.[0] ?? null}
        label="Je déclare de bonne foi que les informations et allégations de ce signalement sont exactes et complètes."
      />

      <div className="flex flex-col gap-3">
        <Button type="submit" size="lg" loading={pending} loadingText="Envoi…" className="sm:self-start">
          Envoyer le signalement
        </Button>
        <p className="text-sm text-muted">
          Présenter un contenu comme illicite en sachant que c’est faux, pour le faire retirer, est puni d’un an
          d’emprisonnement et de 15 000 € d’amende (art. 6 de la loi n° 2004-575).
        </p>
      </div>
    </form>
  )
}
