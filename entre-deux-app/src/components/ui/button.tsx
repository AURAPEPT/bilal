import Link from 'next/link'
import type { ComponentPropsWithRef, ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/cn'
import { Spinner } from './spinner'

export type ButtonVariant = 'primary' | 'secondary' | 'soft' | 'ghost' | 'danger'
export type ButtonSize = 'sm' | 'md' | 'lg'

const variantClasses: Record<ButtonVariant, string> = {
  /** Action principale de l'écran (une seule par zone). Corail + encre. */
  primary: 'bg-accent text-accent-ink shadow-[inset_0_-2px_0_rgb(0_0_0/0.16)] hover:bg-accent-hover',
  /** Action secondaire neutre. */
  secondary: 'border border-line bg-surface-2 text-ink hover:bg-surface-3',
  /** Action secondaire mise en avant (rejoindre, intéressé·e…). */
  soft: 'bg-accent/12 text-accent-text hover:bg-accent/20',
  /** Action discrète (annuler, voir plus…). */
  ghost: 'text-ink hover:bg-surface-2',
  /** Action destructive confirmée (supprimer, bloquer). */
  danger: 'bg-danger text-danger-ink hover:bg-danger-hover',
}

const sizeClasses: Record<ButtonSize, string> = {
  sm: 'tap-target h-9 gap-1.5 px-3.5 text-sm',
  md: 'h-11 gap-2 px-5 text-[0.9375rem]',
  lg: 'h-13 gap-2.5 px-7 text-base',
}

const iconSizes: Record<ButtonSize, string> = { sm: 'size-4', md: 'size-[1.125rem]', lg: 'size-5' }

/**
 * Classes d'un bouton, pour styler un autre élément (ex. <label> d'upload).
 * @example <label className={buttonVariants({ variant: 'secondary' })}>…</label>
 */
export function buttonVariants({
  variant = 'primary',
  size = 'md',
  block = false,
  className,
}: { variant?: ButtonVariant; size?: ButtonSize; block?: boolean; className?: string } = {}) {
  return cn(
    'relative inline-flex shrink-0 cursor-pointer select-none items-center justify-center whitespace-nowrap rounded-full font-semibold',
    'transition-[background-color,color,box-shadow,transform] duration-150 ease-out-soft active:translate-y-px',
    'disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50',
    // En chargement : reste lisible (le spinner suffit à signaler l'attente).
    'disabled:aria-busy:opacity-80',
    variantClasses[variant],
    sizeClasses[size],
    block && 'w-full',
    className,
  )
}

type CommonProps = {
  variant?: ButtonVariant
  size?: ButtonSize
  /** Icône lucide affichée avant le texte. */
  icon?: LucideIcon
  /** Icône lucide affichée après le texte. */
  iconRight?: LucideIcon
  /** Affiche un spinner, désactive le bouton et pose aria-busy. */
  loading?: boolean
  /** Texte affiché pendant le chargement (ex. « Publication… »). */
  loadingText?: string
  /** Pleine largeur. */
  block?: boolean
  className?: string
  children?: ReactNode
}

type NativeButtonProps = CommonProps &
  Omit<ComponentPropsWithRef<'button'>, keyof CommonProps> & { href?: undefined }

type LinkButtonProps = CommonProps &
  Omit<ComponentPropsWithRef<'a'>, keyof CommonProps | 'href'> & {
    /** Chemin interne (« /fil ») → <Link> ; URL https externe → <a target="_blank">. */
    href: string
    prefetch?: boolean | null
    replace?: boolean
    scroll?: boolean
  }

export type ButtonProps = NativeButtonProps | LinkButtonProps

/** Classe de taille des icônes d'un bouton. @internal */
export function buttonIconClass(size: ButtonSize) {
  return cn('shrink-0', iconSizes[size])
}

/**
 * Contenu d'un bouton (spinner, icônes, texte), partagé avec SubmitButton.
 * Les icônes arrivent déjà rendues : utilisable des deux côtés de la frontière client. @internal
 */
export function ButtonContent({
  size,
  loading,
  loadingText,
  icon,
  iconRight,
  children,
}: {
  size: ButtonSize
  loading: boolean
  loadingText?: string
  icon?: ReactNode
  iconRight?: ReactNode
  children?: ReactNode
}) {
  return (
    <>
      {loading ? <Spinner size={size === 'lg' ? 'md' : 'sm'} label={null} /> : icon}
      {loading && loadingText ? loadingText : children}
      {loading ? null : iconRight}
    </>
  )
}

function isExternal(href: string) {
  return /^(https?:|mailto:|tel:)/.test(href)
}

/**
 * Bouton du design system. Rend un <button>, ou un lien si `href` est fourni.
 *
 * @example <Button icon={Plus} href="/fil?compose=1">Poster</Button>
 * @example <Button variant="danger" loading={pending} loadingText="Suppression…">Supprimer</Button>
 */
export function Button(props: ButtonProps) {
  const {
    variant = 'primary',
    size = 'md',
    icon: Icon,
    iconRight: IconRight,
    loading = false,
    loadingText,
    block = false,
    className,
    children,
    ...rest
  } = props
  const classes = buttonVariants({ variant, size, block, className })
  const iconClass = buttonIconClass(size)
  const content = (
    <ButtonContent
      size={size}
      loading={loading}
      loadingText={loadingText}
      icon={Icon ? <Icon className={iconClass} /> : null}
      iconRight={IconRight ? <IconRight className={iconClass} /> : null}
    >
      {children}
    </ButtonContent>
  )

  if (rest.href !== undefined) {
    const { href, prefetch, replace, scroll, target, rel, ...anchorProps } = rest
    if (isExternal(href)) {
      const opensNewTab = href.startsWith('http')
      return (
        <a
          href={href}
          target={target ?? (opensNewTab ? '_blank' : undefined)}
          rel={rel ?? (opensNewTab ? 'noopener noreferrer nofollow ugc' : undefined)}
          className={classes}
          aria-busy={loading || undefined}
          {...anchorProps}
        >
          {content}
        </a>
      )
    }
    return (
      <Link
        href={href}
        prefetch={prefetch}
        replace={replace}
        scroll={scroll}
        target={target}
        rel={rel}
        className={classes}
        aria-busy={loading || undefined}
        {...anchorProps}
      >
        {content}
      </Link>
    )
  }

  const { type = 'button', disabled, ...buttonProps } = rest
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={classes}
      {...buttonProps}
    >
      {content}
    </button>
  )
}
