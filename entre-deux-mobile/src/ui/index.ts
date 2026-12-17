/**
 * Kit d'interface d'Entre-Deux : point d'entrée UNIQUE (`import { Button, Text } from '@/ui'`).
 *
 * Règles communes : tokens du thème seulement (`useTheme()`), cibles tactiles ≥ 44 points,
 * `accessibilityRole` / `accessibilityLabel` / `accessibilityState` sur chaque contrôle,
 * Dynamic Type plafonné, animations coupées avec « Réduire les animations ».
 * Natif d'abord : alertes (`confirm`), menus d'actions (`useActionSheet`), interrupteur
 * (`Switch`), en-têtes et onglets du système. Verre (`GlassSurface`) pour les éléments flottants
 * seulement.
 */
export { Avatar, type AvatarProps } from './Avatar'
export { Badge, CategoryBadge, Chip, ContractBadge, Sticker, type BadgeProps, type BadgeTone, type ChipProps, type StickerProps } from './Badge'
export { Button, type ButtonProps, type ButtonSize, type ButtonVariant } from './Button'
export { Card, type CardProps } from './Card'
export { Checkbox, type CheckboxProps } from './Checkbox'
export { Divider, EmptyState, Skeleton, type EmptyStateProps, type SkeletonProps } from './feedback'
export { GlassSurface, canUseLiquidGlass, type GlassSurfaceProps } from './GlassSurface'
export { countLabel, initialsOf } from './helpers'
export { IconButton, type IconButtonProps } from './IconButton'
export { ListItem, Switch, type ListItemProps, type SwitchProps } from './ListItem'
export { LogoMark } from './LogoMark'
export { Screen, type ScreenProps } from './Screen'
export { SegmentedControl, type SegmentedControlProps, type SegmentedOption } from './SegmentedControl'
export {
  ActionSheetProvider,
  Sheet,
  confirm,
  useActionSheet,
  type ActionSheetAction,
  type ActionSheetOptions,
  type ConfirmOptions,
  type SheetProps,
} from './Sheet'
export { Text, type TextProps, type TextTone } from './Text'
export { TextArea, TextField, type TextAreaProps, type TextFieldProps } from './TextField'
export { ToastProvider, useToast, type ToastOptions, type ToastTone } from './Toast'
