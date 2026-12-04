import Link from 'next/link'
import { cn } from '@/lib/cn'

/** Pages d'information et de conformité (écrites par les agents JURIDIQUE et MODÉRATION). */
export const COMMUNITY_LINKS = [
  { href: '/regles', label: 'Règles de la communauté' },
  { href: '/signaler', label: 'Signaler un contenu illicite' },
] as const

export const LEGAL_LINKS = [
  { href: '/mentions-legales', label: 'Mentions légales' },
  { href: '/cgu', label: "Conditions d'utilisation" },
  { href: '/confidentialite', label: 'Confidentialité' },
  { href: '/cookies', label: 'Cookies' },
] as const

export type LegalLinksProps = {
  /** inline : liens à la suite, petits (pied de page de la coquille, rail) ; list : un lien par ligne. */
  variant?: 'inline' | 'list'
  /** Nom de la navigation (repère). */
  label?: string
  className?: string
}

/**
 * Liens « Règles, Signaler, Mentions légales, CGU, Confidentialité, Cookies ».
 * Utilisé par le pied de page public, celui de la coquille et le panneau « Mon espace ».
 */
export function LegalLinks({ variant = 'inline', label = 'Informations légales', className }: LegalLinksProps) {
  const links = [...COMMUNITY_LINKS, ...LEGAL_LINKS]
  return (
    <nav aria-label={label} className={className}>
      <ul className={cn(variant === 'inline' ? 'flex flex-wrap gap-x-4 gap-y-0.5' : 'flex flex-col')}>
        {links.map((link) => (
          <li key={link.href}>
            <Link
              href={link.href}
              className={cn(
                'inline-flex items-center text-muted underline-offset-4 transition-colors hover:text-ink hover:underline',
                variant === 'inline' ? 'min-h-11 text-[0.8125rem]' : 'min-h-11 text-sm font-semibold',
              )}
            >
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}
