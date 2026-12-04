'use client'

import type { ReactNode } from 'react'
import { useFormStatus } from 'react-dom'
import { cn } from '@/lib/cn'
import { Spinner } from '@/components/ui/spinner'
import { signInWithProvider } from '@/lib/actions/auth'
import { AppleIcon, GoogleIcon } from './brand-icons'

type Provider = 'google' | 'apple'

const PROVIDERS: Record<Provider, { label: string; className: string; icon: (props: { className?: string }) => ReactNode }> = {
  google: {
    label: 'Continuer avec Google',
    // Charte Google : fond blanc / bordure grise (clair), fond quasi noir (sombre).
    className:
      'border border-[#747775] bg-[#ffffff] text-[#1f1f1f] hover:bg-[#f4f4f5] dark:border-[#8e918f] dark:bg-[#131314] dark:text-[#e3e3e3] dark:hover:bg-[#1f1f21]',
    icon: GoogleIcon,
  },
  apple: {
    label: 'Continuer avec Apple',
    // Charte Apple : bouton noir sur fond clair, blanc sur fond sombre.
    className: 'bg-[#000000] text-[#ffffff] hover:bg-[#1c1c1e] dark:bg-[#ffffff] dark:text-[#000000] dark:hover:bg-[#ececec]',
    icon: AppleIcon,
  },
}

function ProviderButton({ provider }: { provider: Provider }) {
  const { pending, data } = useFormStatus()
  const isMine = pending && data?.get('provider') === provider
  const { label, className, icon: Icon } = PROVIDERS[provider]
  return (
    <button
      type="submit"
      name="provider"
      value={provider}
      disabled={pending}
      aria-busy={isMine || undefined}
      className={cn(
        'relative flex h-13 w-full cursor-pointer items-center justify-center gap-3 rounded-full px-6 text-base font-semibold',
        'transition-[background-color,transform] duration-150 ease-out-soft active:translate-y-px',
        'disabled:cursor-wait disabled:opacity-70',
        className,
      )}
    >
      {isMine ? <Spinner size="md" label={null} /> : <Icon className="size-5 shrink-0" />}
      <span>{isMine ? 'Redirection…' : label}</span>
    </button>
  )
}

/**
 * Boutons « Continuer avec Google / Apple » : un formulaire POST vers la Server Action
 * signInWithProvider (fonctionne aussi sans JavaScript).
 */
export function OAuthButtons({ next }: { next: string }) {
  return (
    <form action={signInWithProvider} className="flex flex-col gap-3">
      <input type="hidden" name="next" value={next} />
      <ProviderButton provider="google" />
      <ProviderButton provider="apple" />
    </form>
  )
}
