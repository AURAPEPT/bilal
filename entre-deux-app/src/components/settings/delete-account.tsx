'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/dialog'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { useToast } from '@/components/ui/toast'
import { deleteAccount } from '@/lib/actions/settings'
import { humanizeError } from '@/lib/errors'

/** « Supprimer mon compte » : confirmation en retapant son pseudo, puis au revoir. */
export function DeleteAccount({ username }: { username: string }) {
  const router = useRouter()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState('')
  const [error, setError] = useState<string | null>(null)

  const onOpenChange = (next: boolean) => {
    setOpen(next)
    if (!next) {
      setTyped('')
      setError(null)
    }
  }

  const confirm = async () => {
    const value = typed.trim().toLowerCase().replace(/^@/, '')
    if (value !== username) {
      setError(`Tape ${username} pour confirmer.`)
      return false
    }
    try {
      const result = await deleteAccount(value)
      if (!result.ok) {
        setError(result.error)
        return false
      }
    } catch (deletionError) {
      setError(humanizeError(deletionError))
      return false
    }
    // Ferme la session de cet appareil (cookies effacés par la route de déconnexion).
    await fetch('/auth/deconnexion', { method: 'POST', credentials: 'same-origin' }).catch(() => undefined)
    toast.toast({
      title: 'Ton compte a été supprimé',
      description: 'Merci d’être passé·e par Entre-Deux. Prends soin de toi, et bonne recherche !',
      tone: 'success',
      duration: 10_000,
    })
    router.replace('/')
    router.refresh()
    return true
  }

  return (
    <>
      <Button variant="danger" icon={Trash2} onClick={() => setOpen(true)}>
        Supprimer mon compte
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={onOpenChange}
        title="Supprimer ton compte ?"
        description="Tes posts, messages et photos seront effacés définitivement. Pense à télécharger tes données avant."
        confirmLabel="Supprimer mon compte"
        onConfirm={confirm}
      >
        <Field label={`Pour confirmer, tape ton pseudo : ${username}`} error={error}>
          <Input
            value={typed}
            onChange={(event) => {
              setTyped(event.target.value)
              setError(null)
            }}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            maxLength={40}
            placeholder={username}
          />
        </Field>
      </ConfirmDialog>
    </>
  )
}
