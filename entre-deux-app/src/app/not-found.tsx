import type { Metadata } from 'next'
import { Compass } from 'lucide-react'
import { Button, EmptyState, Logo } from '@/components/ui'

/*
 * Page 404 générale (coordinateur) : remplace la page anglaise par défaut de Next.js.
 * Rendue dans le layout racine, sans la coquille (le visiteur n'est pas forcément connecté).
 */

export const metadata: Metadata = {
  title: 'Page introuvable',
  robots: { index: false },
}

export default function NotFound() {
  return (
    <main id="contenu" className="flex min-h-dvh flex-col items-center justify-center gap-6 px-4 py-12">
      <Logo />
      <h1 className="sr-only">Page introuvable</h1>
      <EmptyState
        icon={Compass}
        tone="lilac"
        title="Cette page n’existe pas (ou plus)"
        description="Le lien est peut-être cassé, ou le contenu a été supprimé. Pas de panique, on te ramène en terrain connu."
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button href="/fil">Aller au fil</Button>
            <Button href="/" variant="secondary">
              Accueil
            </Button>
          </div>
        }
      />
    </main>
  )
}
