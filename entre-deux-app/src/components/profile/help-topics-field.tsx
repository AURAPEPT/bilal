'use client'

import { useState } from 'react'
import { cn } from '@/lib/cn'
import { HELP_TOPICS, HELP_TOPICS_MAX, HELP_TOPIC_LABELS, sortHelpTopics, type HelpTopic } from '@/lib/profiles/types'

/**
 * « Coups de pouce » (paramètres du profil) : ce en quoi tu peux aider, 5 sujets au plus
 * (cases à cocher natives en pastilles, envoyées sous le nom `help_topics`). Une fois 5 sujets
 * choisis, les autres sont désactivés.
 */
export function HelpTopicsField({ defaultValue, error }: { defaultValue: readonly string[]; error?: string[] | string | null }) {
  const [selected, setSelected] = useState<HelpTopic[]>(() => sortHelpTopics(defaultValue))
  const errorText = (Array.isArray(error) ? error[0] : error) || null
  const full = selected.length >= HELP_TOPICS_MAX

  function toggle(topic: HelpTopic, checked: boolean) {
    setSelected((current) => sortHelpTopics(checked ? [...current, topic] : current.filter((t) => t !== topic)))
  }

  return (
    <fieldset
      id="coups-de-pouce"
      aria-describedby={errorText ? 'coups-de-pouce-aide coups-de-pouce-erreur' : 'coups-de-pouce-aide'}
    >
      <legend className="mb-1 text-sm font-semibold text-ink">
        Je peux aider pour… <span className="font-normal text-muted">(facultatif)</span>
      </legend>
      <p id="coups-de-pouce-aide" className="mb-2 text-sm text-muted">
        Jusqu’à {HELP_TOPICS_MAX} sujets. Les membres qui cherchent un coup de pouce pourront te trouver.{' '}
        <span aria-live="polite" className="font-semibold tabular-nums">
          {selected.length}/{HELP_TOPICS_MAX}
        </span>
      </p>
      <div className="flex flex-wrap gap-2">
        {HELP_TOPICS.map((topic) => {
          const checked = selected.includes(topic)
          const disabled = full && !checked
          return (
            <label
              key={topic}
              className={cn(
                'inline-flex min-h-11 cursor-pointer select-none items-center gap-2 rounded-full border border-line bg-surface px-4 text-sm font-semibold text-ink',
                'hover:bg-surface-2 has-checked:border-accent has-checked:bg-accent-soft has-checked:text-accent-text',
                'has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent',
                disabled && 'cursor-not-allowed opacity-50 hover:bg-surface',
              )}
            >
              <input
                type="checkbox"
                name="help_topics"
                value={topic}
                checked={checked}
                disabled={disabled}
                onChange={(event) => toggle(topic, event.target.checked)}
                className="size-4 accent-[var(--color-accent)]"
              />
              {HELP_TOPIC_LABELS[topic]}
            </label>
          )
        })}
      </div>
      {errorText ? (
        <p id="coups-de-pouce-erreur" className="mt-1.5 text-sm font-medium text-danger">
          {errorText}
        </p>
      ) : null}
    </fieldset>
  )
}
