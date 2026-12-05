'use client'

import { startTransition, useActionState, useEffect, useRef, useState, type FormEvent } from 'react'
import { AlertTriangle, Building2, Link2, MapPin, Send, Wallet } from 'lucide-react'
import { Button, Checkbox, CONTRACT_OPTIONS, Field, Input, Select, Textarea, formatShortDate } from '@/components/ui'
import { LIMITS } from '@/config/policy'
import { createOffer, type OfferFormState } from '@/lib/actions/offers'
import {
  OFFER_CERTIFICATION_LABEL,
  OFFER_DEFAULT_DURATION,
  OFFER_DURATION_OPTIONS,
  OFFER_FIELD_TEXT as T,
  findOfferWarnings,
  offerExpiryText,
} from '@/lib/offers/rules'

const DAY = 24 * 60 * 60 * 1000
const INITIAL: OfferFormState = { ok: false }
const FIELD_ORDER = ['contract', 'title', 'company', 'city', 'salary', 'description', 'url', 'contact', 'duration', 'certify']

/** Formulaire « Publier un bon plan » (Server Action createOffer, fonctionne aussi sans JS). */
export function OfferForm() {
  const [state, formAction, pending] = useActionState(createOffer, INITIAL)
  const formRef = useRef<HTMLFormElement>(null)
  const values = state.values ?? {}
  const errors = state.fieldErrors ?? {}

  const [contract, setContract] = useState(values.contract ?? '')
  const [duration, setDuration] = useState(Number(values.duration) || OFFER_DEFAULT_DURATION)
  const [warnings, setWarnings] = useState<string[]>([])
  const [now] = useState(() => Date.now())

  // Après un envoi refusé : focus sur le premier champ en erreur (ou le message général).
  useEffect(() => {
    if (state.ok || (!state.error && !state.fieldErrors)) return
    const form = formRef.current
    if (!form) return
    const firstInvalid = FIELD_ORDER.find((name) => state.fieldErrors?.[name]?.length)
    const target = firstInvalid ? form.querySelector<HTMLElement>(`[name="${firstInvalid}"]`) : null
    ;(target ?? form.querySelector<HTMLElement>('[data-form-error]'))?.focus()
  }, [state])

  function refreshWarnings() {
    const form = formRef.current
    if (!form) return
    const data = new FormData(form)
    const text = (name: string) => (typeof data.get(name) === 'string' ? (data.get(name) as string) : '')
    setWarnings(
      findOfferWarnings({
        title: text('title'),
        company: text('company'),
        description: text('description'),
        contact: text('contact'),
        salary: text('salary'),
      }),
    )
  }

  // Avec JS : envoi sans réinitialisation du formulaire (les champs restent remplis en cas d'erreur).
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    startTransition(() => formAction(data))
  }

  const isInterim = contract === 'interim'
  const expiry = offerExpiryText(formatShortDate(new Date(now + duration * DAY)))

  return (
    <form
      ref={formRef}
      action={formAction}
      onSubmit={onSubmit}
      onChange={refreshWarnings}
      noValidate
      className="flex flex-col gap-5"
      aria-describedby={state.error ? 'offer-form-error' : undefined}
    >
      {state.error ? (
        <p
          id="offer-form-error"
          data-form-error
          tabIndex={-1}
          role="alert"
          className="rounded-field bg-danger-soft px-4 py-3 text-sm font-semibold text-danger outline-none"
        >
          {state.error}
        </p>
      ) : null}

      <Field label={T.contract.label} error={errors.contract} required>
        <Select
          name="contract"
          value={contract}
          onChange={(e) => setContract(e.target.value)}
          options={CONTRACT_OPTIONS}
          placeholder={T.contract.placeholder}
          required
        />
      </Field>

      <Field label={T.title.label} hint={T.title.hint} error={errors.title} required>
        <Input name="title" defaultValue={values.title} maxLength={LIMITS.offerTitle} required lang="fr" autoComplete="off" />
      </Field>

      <Field
        label={isInterim ? T.company.interimLabel : T.company.label}
        hint={T.company.hint}
        error={errors.company}
        required
      >
        <Input
          name="company"
          icon={Building2}
          defaultValue={values.company}
          maxLength={LIMITS.offerCompany}
          required
          autoComplete="organization"
        />
      </Field>
      {isInterim ? (
        <p className="-mt-3 text-sm text-muted">
          Sur l’offre, on affichera : « nom de l’agence · entreprise de travail temporaire ».
        </p>
      ) : null}

      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={T.city.label} error={errors.city} required>
          <Input
            name="city"
            icon={MapPin}
            defaultValue={values.city}
            maxLength={LIMITS.offerCity}
            placeholder={T.city.placeholder}
            required
            autoComplete="address-level2"
          />
        </Field>
        <Field label={T.salary.label} hint={T.salary.hint} error={errors.salary} optional>
          <Input
            name="salary"
            icon={Wallet}
            defaultValue={values.salary}
            maxLength={LIMITS.offerSalary}
            placeholder={T.salary.placeholder}
            autoComplete="off"
          />
        </Field>
      </div>

      <Field label={T.description.label} hint={T.description.hint} error={errors.description} required>
        <Textarea
          name="description"
          defaultValue={values.description}
          maxLength={LIMITS.offerDescription}
          showCount
          rows={5}
          required
          lang="fr"
          placeholder={T.description.placeholder}
        />
      </Field>

      <Field label={T.url.label} hint={T.url.hint} error={errors.url} optional>
        <Input
          name="url"
          type="url"
          inputMode="url"
          icon={Link2}
          defaultValue={values.url}
          maxLength={LIMITS.offerUrl}
          placeholder="https://"
          autoComplete="url"
        />
      </Field>

      <Field label={T.contact.label} hint={T.contact.hint} error={errors.contact} optional>
        <Input name="contact" defaultValue={values.contact} maxLength={LIMITS.offerContact} autoComplete="off" />
      </Field>

      <Field label={T.duration.label} hint={expiry} error={errors.duration}>
        <Select
          name="duration"
          value={String(duration)}
          onChange={(e) => setDuration(Number(e.target.value) || OFFER_DEFAULT_DURATION)}
          options={OFFER_DURATION_OPTIONS.map((days) => ({ value: String(days), label: `${days} jours` }))}
        />
      </Field>

      <div aria-live="polite">
        {warnings.length > 0 ? (
          <div className="flex gap-3 rounded-card border border-line bg-warning-soft px-4 py-3">
            <AlertTriangle className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden="true" />
            <div className="text-sm text-ink">
              <p className="font-bold">À vérifier avant de publier</p>
              <ul className="mt-1 list-disc pl-4">
                {warnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            </div>
          </div>
        ) : null}
      </div>

      <Checkbox
        name="certify"
        required
        defaultChecked={false}
        label={OFFER_CERTIFICATION_LABEL}
        error={errors.certify?.[0] ?? null}
      />

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="ghost" href="/taff">
          Annuler
        </Button>
        <Button type="submit" icon={Send} loading={pending} loadingText="Publication…">
          Publier le bon plan
        </Button>
      </div>
    </form>
  )
}
