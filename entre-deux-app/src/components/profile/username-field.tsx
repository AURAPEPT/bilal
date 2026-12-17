'use client'

import { useEffect, useId, useState } from 'react'
import { AtSign, Check, CircleAlert, Sparkles } from 'lucide-react'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { cn } from '@/lib/cn'
import { USERNAME_PATTERN } from '@/lib/profiles/types'
import { normalizeUsernameInput, USERNAME_HINT, usernameCandidates, usernameFromName } from '@/lib/profiles/validation'
import { createClient } from '@/lib/supabase/client'

type Availability =
  | { status: 'idle' }
  | { status: 'checking'; name: string }
  | { status: 'available'; name: string }
  | { status: 'taken'; name: string; suggestions: string[] }
  | { status: 'unknown'; name: string }

const DEBOUNCE_MS = 400

async function isAvailable(name: string): Promise<boolean | null> {
  const { data, error } = await createClient().rpc('username_available', { name })
  return error ? null : data === true
}

export type UsernameFieldProps = {
  /** Valeur initiale (paramètres : pseudo actuel ; onboarding : vide). */
  defaultValue?: string
  /** Pseudo actuel du compte : toujours « disponible » pour soi. */
  currentUsername?: string | null
  /** Nom affiché, pour proposer un pseudo quand le champ est vide. */
  suggestFrom?: string
  /** Ville, pour des variantes quand le pseudo est pris. */
  city?: string
  error?: string | string[] | null
}

/**
 * Champ « Pseudo » : saisie normalisée (minuscules, sans accents), vérification de
 * disponibilité en direct (RPC username_available, après 400 ms sans frappe) et
 * propositions quand il est déjà pris. Le serveur revérifie à l'enregistrement.
 */
export function UsernameField({ defaultValue = '', currentUsername = null, suggestFrom = '', city = '', error }: UsernameFieldProps) {
  const [value, setValue] = useState(defaultValue)
  const [availability, setAvailability] = useState<Availability>({ status: 'idle' })
  const statusId = useId()

  const valid = USERNAME_PATTERN.test(value)
  const isCurrent = currentUsername !== null && value === currentUsername

  useEffect(() => {
    if (!valid || isCurrent) return
    let cancelled = false
    const timer = setTimeout(async () => {
      if (cancelled) return
      setAvailability({ status: 'checking', name: value })
      const free = await isAvailable(value).catch(() => null)
      if (cancelled) return
      if (free === null) return setAvailability({ status: 'unknown', name: value })
      if (free) return setAvailability({ status: 'available', name: value })
      // Pris : on propose jusqu'à deux variantes libres.
      const suggestions: string[] = []
      for (const candidate of usernameCandidates(value, city).slice(0, 3)) {
        const ok = await isAvailable(candidate).catch(() => null)
        if (cancelled) return
        if (ok) suggestions.push(candidate)
        if (suggestions.length === 2) break
      }
      setAvailability({ status: 'taken', name: value, suggestions })
    }, DEBOUNCE_MS)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [value, valid, isCurrent, city])

  // L'état affiché ne vaut que pour la valeur actuelle du champ.
  const current = availability.status !== 'idle' && availability.name === value ? availability : null
  const suggestion = value === '' ? usernameFromName(suggestFrom) : ''
  const errorText = (Array.isArray(error) ? error[0] : error) || null
  // Erreur serveur affichée tant que le pseudo n'a pas été modifié.
  const showServerError = errorText !== null && (current === null || current.status === 'taken')

  let status: { tone: 'muted' | 'ok' | 'warn'; text: string } | null = null
  if (value.length > 0 && !valid) status = { tone: 'warn', text: USERNAME_HINT }
  else if (isCurrent) status = { tone: 'muted', text: 'C’est ton pseudo actuel.' }
  else if (current?.status === 'checking') status = { tone: 'muted', text: 'Vérification…' }
  else if (current?.status === 'available') status = { tone: 'ok', text: `@${value} est libre.` }
  else if (current?.status === 'taken' && !showServerError) {
    status = {
      tone: 'warn',
      text: current.suggestions.length
        ? `Ce pseudo est déjà pris. Essaie ${current.suggestions.join(' ou ')}.`
        : 'Ce pseudo est déjà pris. Essaie une variante.',
    }
  } else if (current?.status === 'unknown') status = { tone: 'muted', text: 'Impossible de vérifier pour l’instant : on vérifiera en enregistrant.' }

  const choose = (name: string) => setValue(name)

  return (
    <Field
      label="Pseudo"
      hint={USERNAME_HINT}
      error={showServerError ? errorText : null}
      required
      labelAside={
        current?.status === 'checking' ? (
          <Spinner size="sm" className="text-muted" label="Vérification du pseudo" />
        ) : current?.status === 'available' && !isCurrent ? (
          <Check aria-hidden="true" className="size-4 text-success" />
        ) : null
      }
    >
      <Input
        name="username"
        value={value}
        onChange={(event) => setValue(normalizeUsernameInput(event.target.value))}
        icon={AtSign}
        autoComplete="username"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        inputMode="text"
        minLength={3}
        maxLength={20}
        pattern="[a-z0-9_]{3,20}"
        required
        placeholder="lina_lyon"
        aria-describedby={statusId}
        invalid={Boolean(showServerError) || (value.length > 0 && !valid) || current?.status === 'taken'}
      />
      <div id={statusId} aria-live="polite" className="min-h-0">
        {status ? (
          <p
            className={cn(
              'mt-1.5 flex items-start gap-1.5 text-sm',
              status.tone === 'ok' && 'font-medium text-success',
              status.tone === 'warn' && 'font-medium text-danger',
              status.tone === 'muted' && 'text-muted',
            )}
          >
            {status.tone === 'warn' ? <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" /> : null}
            {status.tone === 'ok' ? <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0" /> : null}
            <span>{status.text}</span>
          </p>
        ) : null}
      </div>
      {current?.status === 'taken' && current.suggestions.length ? (
        <div className="mt-2 flex flex-wrap gap-2">
          {current.suggestions.map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => choose(name)}
              className="inline-flex min-h-11 items-center gap-1 rounded-full border border-line bg-surface px-4 text-sm font-semibold text-ink hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <span className="sr-only">Choisir </span>@{name}
            </button>
          ))}
        </div>
      ) : null}
      {suggestion ? (
        <button
          type="button"
          onClick={() => choose(suggestion)}
          className="mt-2 inline-flex min-h-11 items-center gap-1.5 rounded-full bg-accent-soft px-4 text-sm font-semibold text-accent-text hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <Sparkles aria-hidden="true" className="size-4" />
          Utiliser @{suggestion}
        </button>
      ) : null}
    </Field>
  )
}
