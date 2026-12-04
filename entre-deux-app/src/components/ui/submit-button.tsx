'use client'

import { useFormStatus } from 'react-dom'
import { Button, type ButtonProps } from './button'

export type SubmitButtonProps = Omit<Extract<ButtonProps, { href?: undefined }>, 'type' | 'loading'> & {
  /** Force l'état de chargement (en plus de l'état du formulaire parent). */
  loading?: boolean
}

/**
 * Bouton d'envoi d'un <form action={serverAction}> : passe automatiquement en
 * chargement pendant l'envoi (useFormStatus). Doit être rendu DANS le <form>.
 *
 * @example <SubmitButton loadingText="Publication…">Publier</SubmitButton>
 */
export function SubmitButton({ loading, ...props }: SubmitButtonProps) {
  const { pending } = useFormStatus()
  return <Button {...props} type="submit" loading={pending || loading} />
}
