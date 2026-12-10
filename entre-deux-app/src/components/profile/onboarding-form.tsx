'use client'

import Link from 'next/link'
import { startTransition, useActionState, useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowRight, CircleAlert } from 'lucide-react'
import { Checkbox } from '@/components/ui/checkbox'
import { SubmitButton } from '@/components/ui/submit-button'
import { MIN_SIGNUP_AGE } from '@/config/policy'
import { completeOnboarding, type ProfileFormState } from '@/lib/actions/profile'
import { ProfileFields, type ProfileFieldsDefaults } from './profile-fields'

const INITIAL_STATE: ProfileFormState = { status: 'idle' }

export type OnboardingFormProps = {
  /** Destination après l'onboarding (chemin interne déjà validé côté serveur). */
  next: string
  defaults: ProfileFieldsDefaults
  seed: string
}

/**
 * Formulaire de /bienvenue. Les deux cases (âge, conditions) sont distinctes, jamais
 * pré-cochées et obligatoires (docs/CONFORMITE.md, D1) ; le serveur les revalide.
 */
export function OnboardingForm({ next, defaults, seed }: OnboardingFormProps) {
  const [state, formAction, pending] = useActionState(completeOnboarding, INITIAL_STATE)
  const [avatarBusy, setAvatarBusy] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)
  const errorRef = useRef<HTMLParagraphElement>(null)

  const fieldErrors = state.status === 'error' ? (state.fieldErrors ?? {}) : {}
  const echo = state.status === 'error' ? state.values : undefined

  // Après une erreur : focus sur le premier champ en erreur, sinon sur le message.
  useEffect(() => {
    if (state.status !== 'error') return
    const firstInvalid = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')
    if (firstInvalid) firstInvalid.focus()
    else errorRef.current?.focus()
  }, [state])

  // Envoi manuel : React ne vide pas le formulaire en cas d'erreur (sans JS, `action` prend le relais).
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (pending || avatarBusy) return
    const formData = new FormData(event.currentTarget)
    startTransition(() => formAction(formData))
  }

  const ageError = fieldErrors.age?.[0] ?? null
  const termsError = fieldErrors.terms?.[0] ?? null

  return (
    <form ref={formRef} action={formAction} onSubmit={onSubmit} noValidate className="flex flex-col gap-8">
      <input type="hidden" name="next" value={next} />

      <ProfileFields
        defaults={echo ? { ...echo, avatar_path: echo.avatar_path || null } : defaults}
        fieldErrors={fieldErrors}
        seed={seed}
        onAvatarBusyChange={setAvatarBusy}
        avatarKey={state.status === 'error' && fieldErrors.avatar_path ? `refus-${state.at}` : 'avatar'}
      />

      <fieldset className="flex flex-col gap-3 rounded-card bg-surface-2 p-4 sm:p-5">
        <legend className="sr-only">Avant de commencer</legend>
        <Checkbox
          name="age"
          defaultChecked={echo?.age ?? false}
          required
          aria-invalid={ageError ? true : undefined}
          label={`J’ai ${MIN_SIGNUP_AGE} ans ou plus.`}
          description={`On ne te demande pas ta date de naissance. Entre-Deux est réservé aux personnes de ${MIN_SIGNUP_AGE} ans et plus.`}
          error={ageError}
        />
        <Checkbox
          name="terms"
          defaultChecked={echo?.terms ?? false}
          required
          aria-invalid={termsError ? true : undefined}
          label={
            <>
              J’ai lu et j’accepte les{' '}
              <Link href="/cgu" className="link">
                conditions d’utilisation
              </Link>{' '}
              et la{' '}
              <Link href="/confidentialite" className="link">
                politique de confidentialité
              </Link>
              .
            </>
          }
          error={termsError}
        />
      </fieldset>

      {state.status === 'error' ? (
        <p
          ref={errorRef}
          tabIndex={-1}
          role="alert"
          className="flex items-start gap-2 rounded-2xl bg-danger-soft px-4 py-3 text-[0.9375rem] font-medium text-danger outline-none"
        >
          <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <span>{state.error}</span>
        </p>
      ) : null}

      <SubmitButton
        size="lg"
        block
        iconRight={ArrowRight}
        loading={pending}
        disabled={avatarBusy}
        loadingText="Création de ton profil…"
      >
        {avatarBusy ? 'Envoi de la photo…' : 'C’est parti'}
      </SubmitButton>
    </form>
  )
}
