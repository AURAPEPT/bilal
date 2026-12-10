'use client'

import { useDeferredValue, useId, useMemo, useState } from 'react'
import { Check, Search, Smile } from 'lucide-react'
import { cn } from '@/lib/cn'
import { Avatar } from '@/components/ui/avatar'
import { EmptyState } from '@/components/ui/empty-state'
import { Input } from '@/components/ui/input'
import type { ProfileSummary } from '@/lib/profiles/types'

export type FriendPickerProps = {
  /** Amis sélectionnables (listFriends() côté serveur). */
  friends: ProfileSummary[]
  /** Identifiants sélectionnés (contrôlé). */
  selected: string[]
  onChange: (ids: string[]) => void
  /** Nombre maximal de personnes sélectionnables. */
  max?: number
  /** Identifiants à ne pas proposer (déjà membres…). */
  excludeIds?: string[]
  /** Nom du groupe de cases (lu par les lecteurs d'écran). */
  label?: string
  className?: string
}

/** Normalise pour la recherche : minuscules, sans accents. */
function normalize(value: string) {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('fr-FR')
    .trim()
}

/**
 * Sélection d'amis (création d'un groupe de discussion, ajout de membres).
 * Recherche locale par nom ou pseudo, lignes entièrement cliquables (≥ 44 px),
 * cases natives (clavier : Tab + Espace), compteur annoncé.
 *
 * @example
 * const [ids, setIds] = useState<string[]>([])
 * <FriendPicker friends={friends} selected={ids} onChange={setIds} max={49} />
 */
export function FriendPicker({
  friends,
  selected,
  onChange,
  max,
  excludeIds,
  label = 'Choisis des ami·es',
  className,
}: FriendPickerProps) {
  const [query, setQuery] = useState('')
  const deferredQuery = useDeferredValue(query)
  const searchId = useId()
  const counterId = useId()

  const available = useMemo(() => {
    const excluded = new Set(excludeIds ?? [])
    return friends.filter((friend) => !excluded.has(friend.id))
  }, [friends, excludeIds])

  const visible = useMemo(() => {
    const q = normalize(deferredQuery)
    if (!q) return available
    return available.filter(
      (friend) => normalize(friend.display_name).includes(q) || friend.username.includes(q.replace(/^@/, '')),
    )
  }, [available, deferredQuery])

  const selectedSet = new Set(selected)
  const count = selected.length
  const limitReached = max !== undefined && count >= max

  function toggle(id: string) {
    if (selectedSet.has(id)) onChange(selected.filter((value) => value !== id))
    else if (!limitReached) onChange([...selected, id])
  }

  if (available.length === 0) {
    return (
      <EmptyState
        icon={Smile}
        tone="sun"
        size="sm"
        as="h3"
        title="Pas encore d'amis à ajouter"
        description="Ajoute des gens depuis la page Amis : ils apparaîtront ici."
        className={className}
      />
    )
  }

  return (
    <div className={cn('flex min-w-0 flex-col gap-3', className)}>
      <div>
        <label htmlFor={searchId} className="sr-only">
          Rechercher parmi tes ami·es
        </label>
        <Input
          id={searchId}
          type="search"
          icon={Search}
          pill
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Rechercher un nom ou un pseudo"
          autoComplete="off"
          enterKeyHint="search"
          aria-describedby={counterId}
        />
      </div>

      <p id={counterId} aria-live="polite" className="text-sm font-medium text-muted">
        {count === 0
          ? 'Personne de sélectionné pour l’instant.'
          : `${count} ami·e${count > 1 ? 's' : ''} sélectionné·e${count > 1 ? 's' : ''}`}
        {max !== undefined ? ` (${max} maximum)` : null}
        {limitReached ? '. Tu as atteint le maximum.' : null}
      </p>

      {visible.length === 0 ? (
        <p className="rounded-2xl bg-surface-2 px-4 py-6 text-center text-muted">
          Aucun résultat pour « {deferredQuery.trim()} ». Vérifie l’orthographe ou essaie un autre mot.
        </p>
      ) : (
        <fieldset className="min-w-0">
          <legend className="sr-only">{label}</legend>
          <ul className="flex flex-col gap-1">
            {visible.map((friend) => {
              const checked = selectedSet.has(friend.id)
              const disabled = !checked && limitReached
              const inputId = `${counterId}-${friend.id}`
              return (
                <li key={friend.id}>
                  <label
                    htmlFor={inputId}
                    className={cn(
                      'flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl px-3 py-2 transition-colors duration-150',
                      checked ? 'bg-accent-soft' : 'hover:bg-surface-2',
                      disabled && 'cursor-not-allowed opacity-60 hover:bg-transparent',
                    )}
                  >
                    <Avatar src={friend.avatar_url} name={friend.display_name} seed={friend.username} size="md" decorative />
                    <span className="min-w-0 flex-1 leading-tight">
                      <span className="block truncate font-semibold text-ink">{friend.display_name}</span>
                      <span className="block truncate text-sm text-muted">@{friend.username}</span>
                    </span>
                    <span className="relative flex size-6 shrink-0 items-center justify-center">
                      <input
                        id={inputId}
                        type="checkbox"
                        checked={checked}
                        disabled={disabled}
                        onChange={() => toggle(friend.id)}
                        className={cn(
                          'peer size-6 cursor-pointer appearance-none rounded-[0.45rem] border-2 border-line-strong bg-surface transition-colors',
                          'checked:border-accent checked:bg-accent disabled:cursor-not-allowed',
                        )}
                      />
                      <Check
                        aria-hidden="true"
                        strokeWidth={3.5}
                        className="pointer-events-none absolute size-4 text-accent-ink opacity-0 transition-opacity peer-checked:opacity-100"
                      />
                    </span>
                  </label>
                </li>
              )
            })}
          </ul>
        </fieldset>
      )}
    </div>
  )
}
