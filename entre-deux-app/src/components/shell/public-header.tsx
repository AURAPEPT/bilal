'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Suspense } from 'react'
import { Button } from '@/components/ui/button'
import { Logo } from '@/components/ui/logo'

function Actions({ hidden }: { hidden: boolean }) {
  if (hidden) return null
  return (
    <div className="flex items-center gap-2">
      <Button href="/connexion" variant="ghost" size="sm" className="hidden sm:inline-flex">
        Se connecter
      </Button>
      <Button href="/connexion" variant="secondary" size="sm" className="sm:hidden">
        Se connecter
      </Button>
      <Button href="/connexion" size="sm" className="hidden sm:inline-flex">
        Créer mon compte
      </Button>
    </div>
  )
}

function ActionsForPath() {
  const pathname = usePathname()
  // Sur la page de connexion, les boutons pointeraient vers… la page elle-même.
  return <Actions hidden={pathname.startsWith('/connexion')} />
}

/** En-tête des pages publiques (landing, connexion, CGU, confidentialité). */
export function PublicHeader() {
  return (
    <header data-public-header="" className="glass sticky top-0 z-40 border-b border-line/60 pt-safe">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/" aria-label="Entre-Deux, accueil" className="rounded-xl p-1">
          <Logo size="sm" decorative />
        </Link>
        <Suspense fallback={<Actions hidden={false} />}>
          <ActionsForPath />
        </Suspense>
      </div>
    </header>
  )
}
