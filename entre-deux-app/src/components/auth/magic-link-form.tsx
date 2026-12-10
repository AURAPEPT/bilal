'use client'

import { useActionState, useEffect, useRef, useState } from 'react'
import { CircleAlert, Mail, MailCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { SubmitButton } from '@/components/ui/submit-button'
import { requestMagicLink, type MagicLinkState } from '@/lib/actions/auth'

/** Délai avant de pouvoir redemander un lien (Supabase refuse un nouvel envoi avant 60 s). */
const RESEND_DELAY_MS = 60_000

const INITIAL_STATE: MagicLinkState = { status: 'idle' }

/**
 * « Recevoir un lien par e-mail » : demande un lien magique, puis affiche « Vérifie ta
 * boîte mail » (message neutre : il ne dit jamais si l'adresse a déjà un compte).
 */
export function MagicLinkForm({ next }: { next: string }) {
  const [state, formAction] = useActionState(requestMagicLink, INITIAL_STATE)
  // État « envoyé » masqué par « Utiliser une autre adresse » (jusqu'au prochain envoi).
  const [dismissed, setDismissed] = useState<MagicLinkState | null>(null)
  const [lastSubmitAt, setLastSubmitAt] = useState<number | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const emailRef = useRef<HTMLInputElement>(null)
  const sentTitleRef = useRef<HTMLHeadingElement>(null)

  const showSent = state.status === 'sent' && dismissed !== state

  // Compte à rebours du bouton « Renvoyer ».
  useEffect(() => {
    if (lastSubmitAt === null) return
    const timer = setInterval(() => {
      const current = Date.now()
      setNow(current)
      if (current > lastSubmitAt + RESEND_DELAY_MS) clearInterval(timer)
    }, 1000)
    return () => clearInterval(timer)
  }, [lastSubmitAt])

  // Focus : sur le message de confirmation après l'envoi, sur le champ en cas d'erreur.
  useEffect(() => {
    if (state.status === 'sent') sentTitleRef.current?.focus()
    else if (state.status === 'error' && state.field) emailRef.current?.focus()
  }, [state])

  const remaining =
    lastSubmitAt === null ? 0 : Math.min(60, Math.max(0, Math.ceil((lastSubmitAt + RESEND_DELAY_MS - now) / 1000)))
  const markSubmitted = () => {
    const current = Date.now()
    setLastSubmitAt(current)
    setNow(current)
  }

  if (showSent && state.status === 'sent') {
    return (
      <div className="flex flex-col items-center rounded-card bg-surface-2 px-5 py-6 text-center">
        <span
          aria-hidden="true"
          className="flex size-14 -rotate-6 items-center justify-center rounded-2xl border-2 border-sticker-ink bg-mint text-sticker-ink shadow-sticker"
        >
          <MailCheck className="size-7" strokeWidth={2.25} />
        </span>
        <h2 ref={sentTitleRef} tabIndex={-1} className="mt-4 text-xl font-bold text-ink outline-none">
          Vérifie ta boîte mail
        </h2>
        <p className="mt-2 text-muted" aria-live="polite">
          Si l’adresse <strong className="wrap-anywhere font-semibold text-ink">{state.email}</strong> peut recevoir un lien, il
          arrive dans un instant. Il te connecte en un clic, ou crée ton compte si c’est ta première fois.
        </p>
        <p className="mt-2 text-sm text-muted">
          Ouvre-le sur cet appareil. Le lien ne sert qu’une fois. Rien reçu ? Regarde dans les spams.
        </p>
        <div className="mt-5 flex w-full flex-col items-stretch gap-2 sm:flex-row sm:justify-center">
          <form action={formAction} onSubmit={markSubmitted}>
            <input type="hidden" name="email" value={state.email} />
            <input type="hidden" name="next" value={next} />
            <SubmitButton variant="secondary" size="md" block disabled={remaining > 0} loadingText="Envoi…">
              {remaining > 0 ? `Renvoyer le lien (${remaining} s)` : 'Renvoyer le lien'}
            </SubmitButton>
          </form>
          <Button
            variant="ghost"
            onClick={() => {
              setDismissed(state)
              requestAnimationFrame(() => emailRef.current?.focus())
            }}
          >
            Utiliser une autre adresse
          </Button>
        </div>
      </div>
    )
  }

  const fieldError = state.status === 'error' && state.field ? state.error : null
  const generalError = state.status === 'error' && !state.field ? state.error : null
  const defaultEmail = state.status === 'error' ? state.email : state.status === 'sent' ? state.email : ''

  return (
    <form action={formAction} onSubmit={markSubmitted} noValidate className="flex flex-col gap-3">
      <input type="hidden" name="next" value={next} />
      <Field
        label="Ton adresse e-mail"
        hint="Ton e-mail sert uniquement à te connecter et à te prévenir des décisions importantes concernant ton compte."
        error={fieldError}
      >
        <Input
          ref={emailRef}
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          maxLength={254}
          required
          defaultValue={defaultEmail}
          placeholder="prenom.nom@gmail.com"
          icon={Mail}
        />
      </Field>
      {generalError ? (
        <p role="alert" className="flex items-start gap-2 rounded-2xl bg-danger-soft px-4 py-3 text-sm font-medium text-danger">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>{generalError}</span>
        </p>
      ) : null}
      <SubmitButton variant="secondary" size="lg" block icon={Mail} loadingText="Envoi du lien…">
        Recevoir un lien par e-mail
      </SubmitButton>
    </form>
  )
}
