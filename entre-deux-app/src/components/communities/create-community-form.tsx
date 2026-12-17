'use client'

import { useId, useState, useTransition, type FormEvent } from 'react'
import { Globe, Lock } from 'lucide-react'
import { Button, Field, Input, Textarea } from '@/components/ui'
import { LIMITS } from '@/config/policy'
import { createCommunity } from '@/lib/actions/communities'
import { cn } from '@/lib/cn'
import {
  COMMUNITY_SLUG_MAX,
  COMMUNITY_SLUG_PATTERN,
  VISIBILITY_HINTS,
  VISIBILITY_LABELS,
  slugify,
  type CommunityVisibility,
} from '@/lib/communities/types'
import { humanizeError } from '@/lib/errors'

type FieldErrors = Partial<Record<'name' | 'slug' | 'description' | 'visibility', string[]>>

/** Choix Public / Privé (boutons radio natifs, cartes cliquables). */
export function VisibilityChoice({
  value,
  onChange,
  name,
}: {
  value: CommunityVisibility
  onChange: (value: CommunityVisibility) => void
  name: string
}) {
  const options: { value: CommunityVisibility; icon: typeof Globe }[] = [
    { value: 'public', icon: Globe },
    { value: 'private', icon: Lock },
  ]
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-[0.9375rem] font-bold text-ink">Qui peut voir le groupe ?</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {options.map((option) => {
          const Icon = option.icon
          const checked = value === option.value
          return (
            <label
              key={option.value}
              className={cn(
                'flex min-h-14 cursor-pointer items-start gap-3 rounded-field border p-3 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring',
                checked ? 'border-ink bg-surface-2' : 'border-line-strong hover:border-muted',
              )}
            >
              <input
                type="radio"
                name={name}
                value={option.value}
                checked={checked}
                onChange={() => onChange(option.value)}
                className="mt-1 size-4 shrink-0 accent-[var(--color-accent)]"
              />
              <span className="min-w-0">
                <span className="flex items-center gap-1.5 font-bold text-ink">
                  <Icon aria-hidden="true" className="size-4" />
                  {VISIBILITY_LABELS[option.value]}
                </span>
                <span className="mt-0.5 block text-sm text-muted">{VISIBILITY_HINTS[option.value]}</span>
              </span>
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}

/** Création d'un groupe : nom, adresse (déduite du nom, modifiable), description, visibilité. */
export function CreateCommunityForm() {
  const [name, setName] = useState('')
  const [slug, setSlug] = useState('')
  const [slugEdited, setSlugEdited] = useState(false)
  const [description, setDescription] = useState('')
  const [visibility, setVisibility] = useState<CommunityVisibility>('public')
  const [errors, setErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const radioName = useId()

  const effectiveSlug = slugEdited ? slug : slugify(name)

  function validate(): FieldErrors {
    const next: FieldErrors = {}
    if (!name.trim()) next.name = ['Donne un nom à ton groupe.']
    if (!COMMUNITY_SLUG_PATTERN.test(effectiveSlug)) {
      next.slug = ['3 à 40 caractères : lettres minuscules sans accent, chiffres ou tirets.']
    }
    return next
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (pending) return
    const local = validate()
    setErrors(local)
    setFormError(null)
    if (Object.keys(local).length > 0) return
    startTransition(async () => {
      try {
        // Succès : la Server Action redirige vers la page du groupe.
        const result = await createCommunity({ name, slug: effectiveSlug, description, visibility })
        // (Après une redirection, certaines versions résolvent sans valeur.)
        if (result && !result.ok) {
          setErrors((result.fieldErrors ?? {}) as FieldErrors)
          setFormError(result.fieldErrors ? null : result.error)
        }
      } catch (error) {
        setFormError(humanizeError(error))
      }
    })
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <Field label="Nom du groupe" required error={errors.name} hint="Ex. Prépa entretiens Lyon, Alternance BTP, Saisonniers Alpes.">
        <Input
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={LIMITS.communityName}
          autoComplete="off"
          placeholder="Prépa entretiens Lyon"
        />
      </Field>

      <Field
        label="Adresse du groupe"
        required
        error={errors.slug}
        hint={
          <>
            Elle apparaît dans le lien : /groupes/<strong className="text-ink">{effectiveSlug || 'mon-groupe'}</strong>. Elle ne
            pourra plus changer.
          </>
        }
      >
        <Input
          value={effectiveSlug}
          onChange={(event) => {
            setSlugEdited(true)
            setSlug(event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-').slice(0, COMMUNITY_SLUG_MAX))
          }}
          maxLength={COMMUNITY_SLUG_MAX}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          inputMode="url"
          placeholder="prepa-entretiens-lyon"
        />
      </Field>

      <Field label="Description" optional error={errors.description} hint="À quoi sert le groupe, pour qui, les règles de base.">
        <Textarea
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          maxLength={LIMITS.communityDescription}
          showCount
          placeholder="On s’entraîne aux entretiens et on partage les questions qui tombent."
        />
      </Field>

      <VisibilityChoice value={visibility} onChange={setVisibility} name={radioName} />

      {formError ? (
        <p role="alert" className="text-sm font-semibold text-danger">
          {formError}
        </p>
      ) : null}

      <div className="flex flex-wrap justify-end gap-2">
        <Button href="/groupes" variant="ghost">
          Annuler
        </Button>
        <Button type="submit" loading={pending} loadingText="Création…">
          Créer le groupe
        </Button>
      </div>
    </form>
  )
}
