'use client'

import { useState } from 'react'
import { Briefcase, MapPin } from 'lucide-react'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { LIMITS } from '@/config/policy'
import { cn } from '@/lib/cn'
import { PROFILE_STATUS_OPTIONS } from '@/lib/profiles/types'
import { AvatarField } from './avatar-field'
import { HelpTopicsField } from './help-topics-field'
import { UsernameField } from './username-field'

export type ProfileFieldsDefaults = {
  username: string
  display_name: string
  avatar_path: string | null
  job_search: string
  city: string
  status: string
  bio?: string
  /** « Coups de pouce » (paramètres seulement). */
  help_topics?: readonly string[]
}

export type ProfileFieldsProps = {
  defaults: ProfileFieldsDefaults
  fieldErrors?: Record<string, string[] | undefined>
  /** Pseudo actuel (paramètres) : jamais signalé comme pris. */
  currentUsername?: string | null
  /** Graine de couleur de l'avatar par défaut. */
  seed?: string
  /** Affiche la bio (paramètres). */
  withBio?: boolean
  /** Affiche « Je peux aider pour… » (paramètres). */
  withHelpTopics?: boolean
  onAvatarBusyChange?: (busy: boolean) => void
  /** Change quand le serveur a refusé (et supprimé) la photo : le champ repart de `defaults`. */
  avatarKey?: string
}

/** Champs du profil communs à l'onboarding et aux paramètres. */
export function ProfileFields({
  defaults,
  fieldErrors,
  currentUsername = null,
  seed,
  withBio = false,
  withHelpTopics = false,
  onAvatarBusyChange,
  avatarKey = 'avatar',
}: ProfileFieldsProps) {
  const [displayName, setDisplayName] = useState(defaults.display_name)
  const [city, setCity] = useState(defaults.city)
  const errors = fieldErrors ?? {}

  return (
    <div className="flex flex-col gap-6">
      <AvatarField
        key={avatarKey}
        initialPath={defaults.avatar_path}
        name={displayName}
        seed={seed}
        error={errors.avatar_path}
        onBusyChange={onAvatarBusyChange}
      />

      <Field label="Ton nom" hint="Ton prénom, ou le nom sous lequel on te connaît." error={errors.display_name} required>
        <Input
          name="display_name"
          value={displayName}
          onChange={(event) => setDisplayName(event.target.value)}
          autoComplete="name"
          maxLength={LIMITS.displayName}
          required
          placeholder="Lina B."
        />
      </Field>

      <UsernameField
        defaultValue={defaults.username}
        currentUsername={currentUsername}
        suggestFrom={displayName}
        city={city}
        error={errors.username}
      />

      {withBio ? (
        <Field label="Bio" optional hint="Quelques mots sur toi, ce que tu cherches, ce que tu sais faire." error={errors.bio}>
          <Textarea name="bio" defaultValue={defaults.bio ?? ''} maxLength={LIMITS.bio} showCount rows={3} autoGrow />
        </Field>
      ) : null}

      <Field label="Je cherche dans…" optional hint="Un métier, un secteur, un type de contrat." error={errors.job_search}>
        <Input
          name="job_search"
          defaultValue={defaults.job_search}
          icon={Briefcase}
          maxLength={LIMITS.jobSearch}
          placeholder="Vente, logistique, alternance en compta…"
        />
      </Field>

      <Field label="Ta ville" optional hint="Juste la ville : jamais ton adresse." error={errors.city}>
        <Input
          name="city"
          value={city}
          onChange={(event) => setCity(event.target.value)}
          icon={MapPin}
          autoComplete="address-level2"
          maxLength={LIMITS.city}
          placeholder="Lyon"
        />
      </Field>

      <StatusField defaultValue={defaults.status} error={errors.status} />

      {withHelpTopics ? <HelpTopicsField defaultValue={defaults.help_topics ?? []} error={errors.help_topics} /> : null}
    </div>
  )
}

/** « Ta situation » : quatre choix en pastilles (boutons radio natifs). */
export function StatusField({ defaultValue, error }: { defaultValue: string; error?: string[] | string | null }) {
  const errorText = (Array.isArray(error) ? error[0] : error) || null
  return (
    <fieldset aria-describedby={errorText ? 'statut-erreur' : undefined}>
      <legend className="mb-2 text-sm font-semibold text-ink">
        Ta situation <span className="text-danger" aria-hidden="true">*</span>
      </legend>
      <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2">
        {PROFILE_STATUS_OPTIONS.map((option) => (
          <label
            key={option.value}
            className={cn(
              'flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl border border-line bg-surface px-4 text-[0.9375rem] font-medium text-ink',
              'hover:bg-surface-2 has-checked:border-accent has-checked:bg-accent-soft has-checked:text-accent-text',
              'has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent',
            )}
          >
            <input
              type="radio"
              name="status"
              value={option.value}
              defaultChecked={defaultValue === option.value}
              required
              className="size-4 accent-[var(--color-accent)]"
            />
            {option.label}
          </label>
        ))}
      </div>
      {errorText ? (
        <p id="statut-erreur" className="mt-1.5 text-sm font-medium text-danger">
          {errorText}
        </p>
      ) : null}
    </fieldset>
  )
}
