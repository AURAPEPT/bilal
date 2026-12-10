import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'
import { Bricolage_Grotesque, Figtree } from 'next/font/google'
import { cn } from '@/lib/cn'
import { ThemeScript } from '@/components/ui/theme-script'
import { ThemeSync } from '@/components/ui/theme'
import { ToastProvider } from '@/components/ui/toast'
import './globals.css'

/* Texte courant : Figtree, ronde et très lisible sur petit écran. */
const figtree = Figtree({
  subsets: ['latin'],
  variable: '--font-figtree',
  display: 'swap',
})

/* Titres : Bricolage Grotesque (axes taille optique + largeur) — du caractère. */
const bricolage = Bricolage_Grotesque({
  subsets: ['latin'],
  variable: '--font-bricolage',
  axes: ['opsz', 'wdth'],
  display: 'swap',
})

export const metadata: Metadata = {
  title: {
    default: 'Entre-Deux — l’entraide entre jeunes qui cherchent du taff',
    template: '%s · Entre-Deux',
  },
  description:
    'Le réseau social d’entraide des jeunes en recherche d’emploi : bons plans taff, conseils, messages et groupes, dans un espace bienveillant.',
  applicationName: 'Entre-Deux',
  appleWebApp: { title: 'Entre-Deux', capable: true, statusBarStyle: 'default' },
  openGraph: { siteName: 'Entre-Deux', locale: 'fr_FR', type: 'website' },
}

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#fbf7f0' },
    { media: '(prefers-color-scheme: dark)', color: '#0e0d22' },
  ],
  colorScheme: 'dark light',
  viewportFit: 'cover',
  // Le clavier mobile redimensionne la page : le composeur de messages reste visible.
  interactiveWidget: 'resizes-content',
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fr" className={cn(figtree.variable, bricolage.variable)} suppressHydrationWarning>
      <head>
        <ThemeScript />
      </head>
      <body>
        <a
          href="#contenu"
          className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:rounded-full focus:bg-ink focus:px-5 focus:py-3 focus:font-semibold focus:text-bg"
        >
          Aller au contenu
        </a>
        <ToastProvider>{children}</ToastProvider>
        <ThemeSync />
      </body>
    </html>
  )
}
