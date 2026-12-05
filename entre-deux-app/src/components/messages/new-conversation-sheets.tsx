'use client'

import { useDeferredValue, useId, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ChevronRight, Search, Smile } from 'lucide-react'
import { FriendPicker } from '@/components/friends/friend-picker'
import { Avatar, Button, EmptyState, Field, Input, Sheet, Spinner, useToast } from '@/components/ui'
import { LIMITS } from '@/config/policy'
import { createGroupChat, startDirectMessage } from '@/lib/actions/messages'
import { humanizeError } from '@/lib/errors'
import { GROUP_CHAT_MAX_OTHERS, GROUP_CHAT_MIN_OTHERS } from '@/lib/messages/types'
import type { ProfileSummary } from '@/lib/profiles/types'

/** Minuscules sans accents, pour la recherche locale. */
export function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('fr-FR')
    .trim()
}

function NoFriends({ onNavigate }: { onNavigate: () => void }) {
  return (
    <EmptyState
      icon={Smile}
      tone="sun"
      size="sm"
      title="Ajoute des amis pour discuter"
      description="Les messages privés et les groupes se font entre ami·es. Trouve des gens de ta ville ou de ton secteur."
      action={
        <Button href="/amis" variant="secondary" onClick={onNavigate}>
          Trouver des gens
        </Button>
      }
    />
  )
}

/** « Nouveau message » : choisir un·e ami·e puis ouvrir (ou créer) la conversation 1:1. */
export function NewMessageSheet({
  open,
  onOpenChange,
  friends,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  friends: ProfileSummary[]
}) {
  const router = useRouter()
  const toast = useToast()
  const [query, setQuery] = useState('')
  const deferredQuery = useDeferredValue(query)
  const [pendingId, setPendingId] = useState<string | null>(null)
  const resultsId = useId()

  const filtered = useMemo(() => {
    const q = normalizeSearch(deferredQuery)
    if (!q) return friends
    return friends.filter((f) => normalizeSearch(`${f.display_name} ${f.username}`).includes(q))
  }, [friends, deferredQuery])

  const close = (next: boolean) => {
    if (!next) {
      setQuery('')
      setPendingId(null)
    }
    onOpenChange(next)
  }

  async function start(friend: ProfileSummary) {
    if (pendingId) return
    setPendingId(friend.id)
    try {
      const result = await startDirectMessage(friend.id)
      if (!result.ok) {
        toast.error('Impossible d’ouvrir la conversation', result.error)
        setPendingId(null)
        return
      }
      close(false)
      router.push(`/messages/${result.data.conversationId}`)
    } catch (error) {
      toast.error('Impossible d’ouvrir la conversation', humanizeError(error))
      setPendingId(null)
    }
  }

  return (
    <Sheet open={open} onOpenChange={close} title="Nouveau message" description="Choisis à qui écrire : les messages privés se font entre ami·es.">
      {friends.length === 0 ? (
        <NoFriends onNavigate={() => close(false)} />
      ) : (
        <div className="flex flex-col gap-3">
          <Field label="Chercher un·e ami·e" hideLabel>
            <Input
              type="search"
              icon={Search}
              pill
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Nom ou pseudo"
              autoComplete="off"
              aria-controls={resultsId}
              data-autofocus
            />
          </Field>
          <ul id={resultsId} className="-mx-2 flex flex-col" aria-label="Tes ami·es" aria-busy={pendingId !== null}>
            {filtered.map((friend) => (
              <li key={friend.id}>
                <button
                  type="button"
                  onClick={() => start(friend)}
                  disabled={pendingId !== null}
                  className="flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-2xl px-2 py-1.5 text-left transition-colors hover:bg-surface-2 disabled:cursor-wait"
                >
                  <Avatar src={friend.avatar_url} name={friend.display_name} seed={friend.username} size="md" decorative />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold text-ink">{friend.display_name}</span>
                    <span className="block truncate text-sm text-muted">@{friend.username}</span>
                  </span>
                  {pendingId === friend.id ? (
                    <Spinner size="sm" label="Ouverture de la conversation…" />
                  ) : (
                    <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted" />
                  )}
                  <span className="sr-only">, écrire à {friend.display_name}</span>
                </button>
              </li>
            ))}
          </ul>
          {filtered.length === 0 ? (
            <p role="status" className="px-1 text-sm text-muted">
              Aucun résultat pour « {query.trim()} ». Vérifie l’orthographe ou essaie un autre mot.
            </p>
          ) : null}
        </div>
      )}
    </Sheet>
  )
}

/** « Nouveau groupe » : nom (facultatif) + 2 à 49 ami·es (RPC create_group_chat). */
export function NewGroupSheet({
  open,
  onOpenChange,
  friends,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  friends: ProfileSummary[]
}) {
  const router = useRouter()
  const [title, setTitle] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const close = (next: boolean) => {
    if (!next) {
      setTitle('')
      setSelected([])
      setError(null)
      setPending(false)
    }
    onOpenChange(next)
  }

  async function create() {
    if (pending) return
    if (selected.length < GROUP_CHAT_MIN_OTHERS) {
      setError(`Choisis au moins ${GROUP_CHAT_MIN_OTHERS} ami·es pour créer un groupe.`)
      return
    }
    setPending(true)
    setError(null)
    try {
      const result = await createGroupChat({ title, memberIds: selected })
      if (!result.ok) {
        setError(result.error)
        setPending(false)
        return
      }
      close(false)
      router.push(`/messages/${result.data.conversationId}`)
    } catch (caught) {
      setError(humanizeError(caught))
      setPending(false)
    }
  }

  return (
    <Sheet
      open={open}
      onOpenChange={close}
      size="lg"
      title="Nouveau groupe"
      description={`Une discussion à plusieurs, avec ${GROUP_CHAT_MIN_OTHERS} à ${GROUP_CHAT_MAX_OTHERS} de tes ami·es.`}
      footer={
        friends.length > 0 ? (
          <>
            <Button variant="ghost" onClick={() => close(false)}>
              Annuler
            </Button>
            <Button onClick={create} loading={pending} loadingText="Création…">
              Créer le groupe
            </Button>
          </>
        ) : null
      }
    >
      {friends.length === 0 ? (
        <NoFriends onNavigate={() => close(false)} />
      ) : (
        <div className="flex flex-col gap-4">
          <Field label="Nom du groupe" optional hint="Ex. Prépa entretiens. Sans nom, on affiche les prénoms des membres.">
            <Input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={LIMITS.groupChatTitle}
              autoComplete="off"
              placeholder="Prépa entretiens"
            />
          </Field>
          <FriendPicker
            friends={friends}
            selected={selected}
            onChange={(ids) => {
              setSelected(ids)
              if (ids.length >= GROUP_CHAT_MIN_OTHERS) setError(null)
            }}
            max={GROUP_CHAT_MAX_OTHERS}
            label="Membres du groupe"
          />
          {error ? (
            <p role="alert" className="text-sm font-semibold text-danger">
              {error}
            </p>
          ) : null}
        </div>
      )}
    </Sheet>
  )
}
