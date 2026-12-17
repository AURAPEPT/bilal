import Link from 'next/link'
import type { ComponentPropsWithRef } from 'react'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/cn'

export type IconButtonVariant = 'ghost' | 'secondary' | 'soft' | 'primary' | 'danger'
export type IconButtonSize = 'sm' | 'md' | 'lg'

const variantClasses: Record<IconButtonVariant, string> = {
  ghost: 'text-ink hover:bg-surface-2',
  secondary: 'border border-line bg-surface-2 text-ink hover:bg-surface-3',
  soft: 'bg-accent/12 text-accent-text hover:bg-accent/20',
  primary: 'bg-accent text-accent-ink shadow-[inset_0_-2px_0_rgb(0_0_0/0.16)] hover:bg-accent-hover',
  danger: 'text-danger hover:bg-danger-soft',
}

const sizeClasses: Record<IconButtonSize, { box: string; icon: string }> = {
  sm: { box: 'tap-target size-9', icon: 'size-[1.125rem]' },
  md: { box: 'size-11', icon: 'size-5' },
  lg: { box: 'size-13', icon: 'size-6' },
}

/** Classes d'un bouton icône (pour un déclencheur fait main). */
export function iconButtonVariants({
  variant = 'ghost',
  size = 'md',
  className,
}: { variant?: IconButtonVariant; size?: IconButtonSize; className?: string } = {}) {
  return cn(
    'relative inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full transition-[background-color,color,transform] duration-150 ease-out-soft active:scale-95',
    'disabled:pointer-events-none disabled:opacity-50',
    variantClasses[variant],
    sizeClasses[size].box,
    className,
  )
}

/** Taille de l'icône dans un bouton icône. @internal */
export function iconButtonIconClass(size: IconButtonSize) {
  return sizeClasses[size].icon
}

type CommonProps = {
  icon: LucideIcon
  /** Nom accessible OBLIGATOIRE (aria-label), ex. « Options du post ». */
  label: string
  variant?: IconButtonVariant
  size?: IconButtonSize
  /** Pastille : nombre (99+ au-delà) ou `true` pour un simple point. Décorative : mets l'info dans `label`. */
  badge?: number | boolean
  /** Infobulle native au survol (desktop). */
  tooltip?: boolean
  className?: string
}

type AsButton = CommonProps & Omit<ComponentPropsWithRef<'button'>, keyof CommonProps | 'children'> & { href?: undefined }
type AsLink = CommonProps &
  Omit<ComponentPropsWithRef<'a'>, keyof CommonProps | 'children' | 'href'> & { href: string; prefetch?: boolean | null }

export type IconButtonProps = AsButton | AsLink

/**
 * Bouton icône rond (≥ 44 px de zone tactile). `label` est obligatoire.
 * Pour un bouton bascule (j'aime…), passe `aria-pressed`.
 *
 * @example <IconButton icon={Bell} label="Notifications, 3 non lues" badge={3} href="/notifications" />
 */
export function IconButton(props: IconButtonProps) {
  const { icon: Icon, label, variant = 'ghost', size = 'md', badge, tooltip = true, className, ...rest } = props
  const classes = iconButtonVariants({ variant, size, className })
  const inner = (
    <>
      <Icon className={sizeClasses[size].icon} />
      {badge ? (
        <span
          aria-hidden="true"
          className={cn(
            'absolute flex items-center justify-center rounded-full bg-accent font-bold text-accent-ink ring-2 ring-bg',
            typeof badge === 'number'
              ? 'right-0 top-0 h-[1.125rem] min-w-[1.125rem] px-1 text-[0.6875rem] leading-none tabular-nums'
              : 'right-1.5 top-1.5 size-2.5',
          )}
        >
          {typeof badge === 'number' ? (badge > 99 ? '99+' : badge) : null}
        </span>
      ) : null}
    </>
  )

  if (rest.href !== undefined) {
    const { href, prefetch, ...anchorProps } = rest
    return (
      <Link href={href} prefetch={prefetch} aria-label={label} title={tooltip ? label : undefined} className={classes} {...anchorProps}>
        {inner}
      </Link>
    )
  }
  const { type = 'button', ...buttonProps } = rest
  return (
    <button type={type} aria-label={label} title={tooltip ? label : undefined} className={classes} {...buttonProps}>
      {inner}
    </button>
  )
}
