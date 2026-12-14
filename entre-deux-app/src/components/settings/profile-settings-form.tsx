'use client'

import { startTransition, useActionState, useEffect, useRef, useState, type FormEvent } from 'react'
import { CircleAlert, Save } from 'lucide-react'
import { SubmitButton } from '@/components/ui/submit-button'
import { useToast } from '@/components/ui/toast'
import { ProfileFields, type ProfileFieldsDefaults } from '@/components/profile/profile-fields'
import { updateProfile, type ProfileFormState } from '@/lib/actions/profile'

const INITIAL_STATE: ProfileFormState = { status: 'idle' }

/** Modifier son profil (/parametres) : mêmes champs que l'onboarding + bio + « Coups de pouce ». */
export function ProfileSettingsForm({ defaults, seed }: { defaults: ProfileFieldsDefaults; seed: string }) {
  const [state, formAction, pending] = useActionState(updateProfile, INITIAL_STATE)
  const [avatarBusy, setAvatarBusy] = useState(false)
  const toast = useToast()
  const formRef = useRef<HTMLFormElement>(null)
  const errorRef = useRef<HTMLParagraphElement>(null)

  const fieldErrors = state.status === 'error' ? (state.fieldErrors ?? {}) : {}

  useEffect(() => {
    if (state.status === 'saved') {
      toast.success('Modifications enregistrées')
      return
    }
    if (state.status !== 'error') return
    const firstInvalid = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')
    if (firstInvalid) firstInvalid.focus()
    else errorRef.current?.focus()
    // toast est stable (contexte) ; on ne réagit qu'aux nouveaux résultats.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state])

  // Envoi manuel : le formulaire n'est pas vidé après l'envoi (sans JS, `action` prend le relais).
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (pending || avatarBusy) return
    const formData = new FormData(event.currentTarget)
    startTransition(() => formAction(formData))
  }

  return (
    <form ref={formRef} action={formAction} onSubmit={onSubmit} noValidate className="flex flex-col gap-6">
      <ProfileFields
        defaults={defaults}
        fieldErrors={fieldErrors}
        currentUsername={defaults.username}
        seed={seed}
        withBio
        withHelpTopics
        onAvatarBusyChange={setAvatarBusy}
        avatarKey={state.status === 'error' && fieldErrors.avatar_path ? `refus-${state.at}` : 'avatar'}
      />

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

      <div className="flex justify-end">
        <SubmitButton icon={Save} loading={pending} disabled={avatarBusy} loadingText="Enregistrement…">
          {avatarBusy ? 'Envoi de la photo…' : 'Enregistrer'}
        </SubmitButton>
      </div>
    </form>
  )
}
