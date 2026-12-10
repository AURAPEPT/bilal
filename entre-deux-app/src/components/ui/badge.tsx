import Link from 'next/link'
import type { ComponentPropsWithRef, ReactNode } from 'react'
import { HeartHandshake, Lightbulb, MessagesSquare, Ticket, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/cn'

/* ---------------------------------------------------------------------------
   Vocabulaire partagé (mêmes valeurs que les enums Postgres)
--------------------------------------------------------------------------- */

export type PostCategory = 'tip' | 'discut' | 'sortie' | 'moral'
export type ContractType = 'interim' | 'cdd' | 'cdi' | 'alternance' | 'saisonnier'

export const CATEGORY_LABELS: Record<PostCategory, string> = {
  tip: 'Astuce',
  discut: "Discut'",
  sortie: 'Sortie',
  moral: 'Moral',
}

/** Aide courte pour le choix de la catégorie (compositeur de post). */
export const CATEGORY_HINTS: Record<PostCategory, string> = {
  tip: 'Un conseil, une méthode, un bon réflexe',
  discut: 'Une question, un avis, un débat',
  sortie: 'Un salon, un job dating, un événement',
  moral: 'Un coup de mou ou une victoire à partager',
}

export const CATEGORY_ICONS: Record<PostCategory, LucideIcon> = {
  tip: Lightbulb,
  discut: MessagesSquare,
  sortie: Ticket,
  moral: HeartHandshake,
}

export const CONTRACT_LABELS: Record<ContractType, string> = {
  interim: 'Intérim',
  cdd: 'CDD',
  cdi: 'CDI',
  alternance: 'Alternance',
  saisonnier: 'Saisonnier',
}

export const CATEGORY_OPTIONS = (Object.keys(CATEGORY_LABELS) as PostCategory[]).map((value) => ({
  value,
  label: CATEGORY_LABELS[value],
}))
export const CONTRACT_OPTIONS = (Object.keys(CONTRACT_LABELS) as ContractType[]).map((value) => ({
  value,
  label: CONTRACT_LABELS[value],
}))

/* ---------------------------------------------------------------------------
   Badge (statique)
--------------------------------------------------------------------------- */

export type BadgeTone = 'neutral' | 'accent' | 'success' | 'danger' | 'warning' | PostCategory | ContractType
export type BadgeVariant = 'soft' | 'solid'

const softTones: Record<BadgeTone, string> = {
  neutral: 'bg-surface-2 text-muted',
  accent: 'bg-accent-soft text-accent-text',
  success: 'bg-success-soft text-success',
  danger: 'bg-danger-soft text-danger',
  warning: 'bg-warning-soft text-warning',
  tip: 'bg-tip-soft text-tip-ink',
  discut: 'bg-discut-soft text-discut-ink',
  sortie: 'bg-sortie-soft text-sortie-ink',
  moral: 'bg-moral-soft text-moral-ink',
  interim: 'bg-interim-soft text-interim-ink',
  cdd: 'bg-cdd-soft text-cdd-ink',
  cdi: 'bg-cdi-soft text-cdi-ink',
  alternance: 'bg-alternance-soft text-alternance-ink',
  saisonnier: 'bg-saisonnier-soft text-saisonnier-ink',
}

const solidTones: Record<BadgeTone, string> = {
  neutral: 'bg-ink text-bg',
  accent: 'bg-accent text-accent-ink',
  success: 'bg-mint text-sticker-ink',
  danger: 'bg-danger text-danger-ink',
  warning: 'bg-sun text-sticker-ink',
  tip: 'bg-tip text-sticker-ink',
  discut: 'bg-discut text-sticker-ink',
  sortie: 'bg-sortie text-sticker-ink',
  moral: 'bg-moral text-sticker-ink',
  interim: 'bg-interim text-sticker-ink',
  cdd: 'bg-cdd text-sticker-ink',
  cdi: 'bg-cdi text-sticker-ink',
  alternance: 'bg-alternance text-sticker-ink',
  saisonnier: 'bg-saisonnier text-sticker-ink',
}

export type BadgeProps = {
  tone?: BadgeTone
  /** soft (défaut) : fond teinté discret. solid : « sticker » vif. */
  variant?: BadgeVariant
  size?: 'sm' | 'md'
  icon?: LucideIcon
  /** Légère rotation façon sticker collé (décoratif, à doser). */
  tilt?: boolean
  className?: string
  children: ReactNode
}

/**
 * Étiquette non interactive (catégorie, contrat, statut…).
 * @example <Badge tone="success" icon={Check}>Envoyé</Badge>
 */
export function Badge({ tone = 'neutral', variant = 'soft', size = 'md', icon: Icon, tilt = false, className, children }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex max-w-full shrink-0 items-center whitespace-nowrap rounded-[0.6rem] font-bold leading-none',
        size === 'sm' ? 'h-6 gap-1 px-2 text-xs' : 'h-7 gap-1.5 px-2.5 text-[0.8125rem]',
        variant === 'solid' ? solidTones[tone] : softTones[tone],
        variant === 'solid' && 'shadow-[inset_0_0_0_1px_rgb(29_27_75/0.12)]',
        tilt && '-rotate-2',
        className,
      )}
    >
      {Icon ? <Icon className={size === 'sm' ? 'size-3.5' : 'size-4'} strokeWidth={2.25} /> : null}
      <span className="truncate">{children}</span>
    </span>
  )
}

/** Badge de catégorie de post, avec icône et libellé officiels. */
export function CategoryBadge({
  category,
  ...props
}: { category: PostCategory } & Omit<BadgeProps, 'tone' | 'children' | 'icon'>) {
  return (
    <Badge tone={category} icon={CATEGORY_ICONS[category]} {...props}>
      {CATEGORY_LABELS[category]}
    </Badge>
  )
}

/** Badge de type de contrat (« sticker » vif par défaut : c'est l'info clé d'une offre). */
export function ContractBadge({
  contract,
  variant = 'solid',
  ...props
}: { contract: ContractType } & Omit<BadgeProps, 'tone' | 'children'>) {
  return (
    <Badge tone={contract} variant={variant} {...props}>
      {CONTRACT_LABELS[contract]}
    </Badge>
  )
}

/* ---------------------------------------------------------------------------
   Chip (interactif : filtres)
--------------------------------------------------------------------------- */

type ChipCommon = {
  selected?: boolean
  /** Couleur quand sélectionné (défaut : encre). */
  tone?: BadgeTone
  icon?: LucideIcon
  /** Compteur affiché à droite. */
  count?: number
  className?: string
  children: ReactNode
}
type ChipAsButton = ChipCommon & Omit<ComponentPropsWithRef<'button'>, keyof ChipCommon> & { href?: undefined }
type ChipAsLink = ChipCommon & Omit<ComponentPropsWithRef<'a'>, keyof ChipCommon | 'href'> & { href: string; scroll?: boolean }
export type ChipProps = ChipAsButton | ChipAsLink

const selectedTones: Partial<Record<BadgeTone, string>> = { neutral: 'bg-ink text-bg', accent: 'bg-accent text-accent-ink' }

/**
 * Pastille de filtre. Bouton bascule (aria-pressed) ou lien (aria-current).
 * @example <Chip href="/taff?contrat=cdi" selected={contract === 'cdi'} tone="cdi">CDI</Chip>
 */
export function Chip(props: ChipProps) {
  const { selected = false, tone = 'neutral', icon: Icon, count, className, children, ...rest } = props
  const classes = cn(
    'tap-target inline-flex h-10 shrink-0 cursor-pointer select-none items-center gap-1.5 whitespace-nowrap rounded-full border px-4 text-sm font-semibold',
    'transition-[background-color,color,border-color,transform] duration-150 active:scale-[0.97]',
    selected
      ? cn('border-transparent', selectedTones[tone] ?? solidTones[tone])
      : 'border-line bg-surface text-ink hover:border-line-strong hover:bg-surface-2',
    className,
  )
  const content = (
    <>
      {Icon ? <Icon className="size-4" strokeWidth={2.25} /> : null}
      {children}
      {count !== undefined ? (
        <span className={cn('rounded-full px-1.5 text-xs tabular-nums', selected ? 'bg-black/10' : 'bg-surface-3 text-muted')}>
          {count}
        </span>
      ) : null}
    </>
  )
  if (rest.href !== undefined) {
    const { href, scroll, ...anchorProps } = rest
    return (
      <Link href={href} scroll={scroll} aria-current={selected ? 'true' : undefined} className={classes} {...anchorProps}>
        {content}
      </Link>
    )
  }
  const { type = 'button', ...buttonProps } = rest
  return (
    <button type={type} aria-pressed={selected} className={classes} {...buttonProps}>
      {content}
    </button>
  )
}
