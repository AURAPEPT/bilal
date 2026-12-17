/*
 * Kit d'interface Entre-Deux — point d'entrée unique.
 *   import { Button, Card, Field, Input, useToast } from '@/components/ui'
 * Doc : docs/DESIGN.md. Galerie (dev) : /design.
 */

/* Actions */
export { Button, buttonVariants, type ButtonProps, type ButtonSize, type ButtonVariant } from './button'
export { IconButton, type IconButtonProps } from './icon-button'
export { SubmitButton, type SubmitButtonProps } from './submit-button'
export { DropdownMenu, type DropdownMenuItem, type DropdownMenuProps } from './dropdown-menu'

/* Formulaires */
export { Field, useField, type FieldProps } from './field'
export { Input, type InputProps } from './input'
export { Textarea, type TextareaProps } from './textarea'
export { Select, type SelectOption, type SelectProps } from './select'
export { Checkbox, type CheckboxProps } from './checkbox'
export { Switch, type SwitchProps } from './switch'

/* Contenu */
export { Card, CardHeader, type CardHeaderProps, type CardProps } from './card'
export {
  Badge,
  CategoryBadge,
  ContractBadge,
  Chip,
  CATEGORY_HINTS,
  CATEGORY_ICONS,
  CATEGORY_LABELS,
  CATEGORY_OPTIONS,
  CONTRACT_LABELS,
  CONTRACT_OPTIONS,
  type BadgeProps,
  type BadgeTone,
  type BadgeVariant,
  type ChipProps,
  type ContractType,
  type PostCategory,
} from './badge'
export { Avatar, AvatarStack, type AvatarProps, type AvatarSize, type AvatarStackProps } from './avatar'
export { UserChip, type UserChipProps, type UserChipUser } from './user-chip'
export { RelativeTime, type RelativeTimeProps } from './relative-time'
export { MediaGrid, type MediaGridProps, type MediaItem } from './media-grid'
export { Lightbox, type LightboxImage, type LightboxProps } from './lightbox'
export { EmptyState, type EmptyStateProps, type EmptyStateTone } from './empty-state'
export { Divider, type DividerProps } from './divider'
export { Logo, LogoMark, type LogoProps } from './logo'

/* Navigation */
export { Tabs, TabList, Tab, TabPanel, TabsNav, type TabsNavItem, type TabsNavProps, type TabsProps } from './tabs'

/* Superpositions et retours */
export { Dialog, Sheet, ConfirmDialog, type ConfirmDialogProps, type DialogProps, type SheetProps } from './dialog'
export { ToastProvider, useToast, type ToastApi, type ToastOptions, type ToastTone } from './toast'
export { Spinner, type SpinnerProps } from './spinner'
export { Skeleton, SkeletonPost, SkeletonText, type SkeletonProps } from './skeleton'
export { VisuallyHidden } from './visually-hidden'

/* Thème */
export { ThemeSwitch, ThemeSync, setThemePreference, useThemePreference, type ThemePreference, type ThemeSwitchProps } from './theme'
export { ThemeScript, THEME_COOKIE } from './theme-script'

/* Utilitaires purs (serveur et client) */
export { fieldControlClasses, formatFullDate, formatRelative, formatShortDate, initialsOf, joinIds } from './helpers'
