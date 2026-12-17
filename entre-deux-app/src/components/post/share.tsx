'use client'

import { useRef } from 'react'
import { Copy } from 'lucide-react'
import { Button, Dialog, Field, Input, useToast } from '@/components/ui'

/** Copie un texte : API Clipboard, puis repli execCommand. Renvoie false si rien n'a marché. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // Permission refusée ou API indisponible : repli ci-dessous.
  }
  try {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    const done = document.execCommand('copy')
    document.body.removeChild(area)
    return done
  } catch {
    return false
  }
}

/** Dernier recours : affiche le lien sélectionné pour une copie manuelle. */
export function ShareFallbackDialog({ url, onClose }: { url: string | null; onClose: () => void }) {
  const toast = useToast()
  const inputRef = useRef<HTMLInputElement>(null)
  return (
    <Dialog
      open={url !== null}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title="Partager ce post"
      description="La copie automatique n’a pas marché : sélectionne le lien et copie-le."
      size="sm"
      footer={
        <Button
          icon={Copy}
          onClick={async () => {
            inputRef.current?.select()
            if (url && (await copyText(url))) {
              toast.success('Lien copié')
              onClose()
            }
          }}
        >
          Copier le lien
        </Button>
      }
    >
      <Field label="Lien du post">
        <Input
          ref={inputRef}
          readOnly
          value={url ?? ''}
          onFocus={(e) => e.currentTarget.select()}
          data-autofocus
        />
      </Field>
    </Dialog>
  )
}
