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

/*
 * Bannière App Store de Safari sur iPhone (Smart App Banner), seulement si
 * NEXT_PUBLIC_IOS_APP_STORE_ID est un identifiant numérique (.env.example). Sans elle : aucune
 * balise. Métadonnée `itunes` de Next 16.5 (node_modules/next/dist/docs/app/api-reference/
 * functions/generate-metadata.md, « itunes » : `appId` obligatoire, rend
 * <meta name="apple-itunes-app" content="app-id=…">). Pas d'`appArgument` : les liens
 * universels (/.well-known/apple-app-site-association) mènent déjà au bon écran.
 * Doc d'Apple, lue le 11/12/2026 :
 * https://developer.apple.com/documentation/webkit/promoting-apps-with-smart-app-banners
 * (« app-id » : « Your app ID is the number between id and ? »). Propriétaire : CROISSANCE.
 */
const IOS_APP_STORE_ID = process.env.NEXT_PUBLIC_IOS_APP_STORE_ID?.trim() ?? ''
const itunes: Pick<Metadata, 'itunes'> = /^\d{1,20}$/.test(IOS_APP_STORE_ID) ? { itunes: { appId: IOS_APP_STORE_ID } } : {}

export const metadata: Metadata = {
  ...itunes,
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
