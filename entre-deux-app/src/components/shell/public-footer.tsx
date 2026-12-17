import Link from 'next/link'
import { Logo } from '@/components/ui/logo'
import { ThemeSwitch } from '@/components/ui/theme'
import { COMMUNITY_LINKS, LEGAL_LINKS } from './legal-links'

const columns = [
  { title: 'Communauté', links: [...COMMUNITY_LINKS, { href: '/connexion', label: 'Se connecter' }] },
  { title: 'Informations légales', links: LEGAL_LINKS },
]

/** Pied de page des pages publiques (landing, connexion, pages légales). */
export function PublicFooter() {
  return (
    <footer className="border-t border-line bg-surface/40 pb-safe">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:grid-cols-2 sm:px-6 md:py-12 lg:grid-cols-[1.3fr_1fr_1fr_auto]">
        <div className="max-w-xs sm:col-span-2 lg:col-span-1">
          <Link href="/" aria-label="Entre-Deux, accueil" className="inline-flex rounded-xl p-1">
            <Logo size="sm" decorative />
          </Link>
          <p className="mt-3 text-sm text-muted">Le réseau d’entraide des jeunes qui cherchent du taff.</p>
        </div>
        {columns.map((column) => (
          <nav key={column.title} aria-label={column.title}>
            <h2 className="font-sans text-xs font-bold uppercase tracking-[0.14em] text-ink">{column.title}</h2>
            <ul className="mt-2 flex flex-col">
              {column.links.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="inline-flex min-h-11 items-center text-sm font-medium text-muted underline-offset-4 transition-colors hover:text-ink hover:underline"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
        <ThemeSwitch legend="Thème d’affichage" showLegend className="sm:col-span-2 lg:col-span-1 lg:w-64" />
      </div>
    </footer>
  )
}
