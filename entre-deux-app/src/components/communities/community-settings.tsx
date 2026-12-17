'use client'

import { useId, useState, useTransition, type FormEvent } from 'react'
import { Trash2 } from 'lucide-react'
import { Button, ConfirmDialog, Field, Input, Textarea, useToast } from '@/components/ui'
import { LIMITS } from '@/config/policy'
import { deleteCommunity, updateCommunity } from '@/lib/actions/communities'
import type { CommunitySummary, CommunityVisibility } from '@/lib/communities/types'
import { humanizeError } from '@/lib/errors'
import { VisibilityChoice } from './create-community-form'

type FieldErrors = Partial<Record<'name' | 'description' | 'visibility', string[]>>

/** Réglages d'un groupe (owner/admin) ; suppression réservée au propriétaire. */
export function CommunitySettings({ community, isOwner }: { community: CommunitySummary; isOwner: boolean }) {
  const toast = useToast()
  const [name, setName] = useState(community.name)
  const [description, setDescription] = useState(community.description)
  const [visibility, setVisibility] = useState<CommunityVisibility>(community.visibility)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [pending, startTransition] = useTransition()
  const [confirmDelete, setConfirmDelete] = useState(false)
  const radioName = useId()

  const dirty = name !== community.name || description !== community.description || visibility !== community.visibility

  function submit(event: FormEvent) {
    event.preventDefault()
    if (pending || !dirty) return
    if (!name.trim()) {
      setErrors({ name: ['Donne un nom à ton groupe.'] })
      return
    }
    setErrors({})
    startTransition(async () => {
      try {
        const result = await updateCommunity({ communityId: community.id, name, description, visibility })
        if (!result.ok) {
          setErrors((result.fieldErrors ?? {}) as FieldErrors)
          toast.error('Modifications non enregistrées', result.error)
          return
        }
        toast.success('Modifications enregistrées')
      } catch (error) {
        toast.error('Modifications non enregistrées', humanizeError(error))
      }
    })
  }

  async function remove() {
    try {
      // Succès : la Server Action redirige vers /groupes.
      const result = await deleteCommunity(community.id)
      if (result && !result.ok) {
        toast.error('Le groupe n’a pas été supprimé', result.error)
        return false
      }
    } catch (error) {
      toast.error('Le groupe n’a pas été supprimé', humanizeError(error))
      return false
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <form onSubmit={submit} noValidate className="flex flex-col gap-5">
        <Field label="Nom du groupe" required error={errors.name}>
          <Input value={name} onChange={(event) => setName(event.target.value)} maxLength={LIMITS.communityName} autoComplete="off" />
        </Field>
        <Field label="Description" optional error={errors.description}>
          <Textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={LIMITS.communityDescription}
            showCount
          />
        </Field>
        <VisibilityChoice value={visibility} onChange={setVisibility} name={radioName} />
        {community.visibility === 'private' && visibility === 'public' ? (
          <p className="rounded-field bg-warning-soft px-3 py-2 text-sm text-ink">
            En passant le groupe en public, les demandes en attente seront acceptées automatiquement.
          </p>
        ) : null}
        <div className="flex justify-end">
          <Button type="submit" loading={pending} loadingText="Enregistrement…" disabled={!dirty}>
            Enregistrer les modifications
          </Button>
        </div>
      </form>

      {isOwner ? (
        <section aria-labelledby="titre-zone-danger" className="flex flex-col gap-3 rounded-card border border-danger/40 p-4">
          <h3 id="titre-zone-danger" className="font-extrabold text-ink">
            Supprimer le groupe
          </h3>
          <p className="text-sm text-muted">Le groupe, ses posts et leurs commentaires seront effacés pour tout le monde.</p>
          <Button variant="secondary" icon={Trash2} onClick={() => setConfirmDelete(true)} className="self-start text-danger">
            Supprimer le groupe
          </Button>
          <ConfirmDialog
            open={confirmDelete}
            onOpenChange={setConfirmDelete}
            title={`Supprimer « ${community.name} » ?`}
            description="Le groupe, ses posts et leurs commentaires seront effacés pour tout le monde. Impossible de revenir en arrière."
            confirmLabel="Supprimer le groupe"
            cancelLabel="Garder le groupe"
            onConfirm={remove}
          />
        </section>
      ) : null}
    </div>
  )
}
