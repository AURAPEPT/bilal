'use client'

import type { ReactNode } from 'react'
import { useFormStatus } from 'react-dom'
import { ButtonContent, buttonVariants, type ButtonProps } from './button'

type NativeProps = Extract<ButtonProps, { href?: undefined }>

export type SubmitButtonControlProps = Omit<NativeProps, 'type' | 'icon' | 'iconRight'> & {
  /** Icônes déjà rendues par <SubmitButton> (les composants ne traversent pas la frontière client). */
  iconNode?: ReactNode
  iconRightNode?: ReactNode
}

/** Partie client de <SubmitButton> : lit l'état d'envoi du <form> parent. @internal */
export function SubmitButtonControl({
  iconNode,
  iconRightNode,
  variant = 'primary',
  size = 'md',
  block = false,
  loading = false,
  loadingText,
  disabled,
  className,
  children,
  ...buttonProps
}: SubmitButtonControlProps) {
  const { pending } = useFormStatus()
  const busy = pending || loading
  return (
    <button
      {...buttonProps}
      type="submit"
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={buttonVariants({ variant, size, block, className })}
    >
      <ButtonContent size={size} loading={busy} loadingText={loadingText} icon={iconNode} iconRight={iconRightNode}>
        {children}
      </ButtonContent>
    </button>
  )
}
