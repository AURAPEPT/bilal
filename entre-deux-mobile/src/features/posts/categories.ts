/**
 * Catégories de posts : ordre, icônes (mêmes que CATEGORY_ICONS du site,
 * src/components/ui/badge.tsx) et lecture d'un paramètre d'adresse.
 * Propriétaire : MOBILE-FIL.
 */
import type { LucideIcon } from 'lucide-react-native'
import HeartHandshake from 'lucide-react-native/icons/heart-handshake'
import Lightbulb from 'lucide-react-native/icons/lightbulb'
import MessagesSquare from 'lucide-react-native/icons/messages-square'
import Ticket from 'lucide-react-native/icons/ticket'
import { Constants } from '@/shared/database.types'
import type { PostCategory } from '@/shared/posts/types'

export const POST_CATEGORIES: readonly PostCategory[] = Constants.public.Enums.post_category

export const CATEGORY_ICONS: Record<PostCategory, LucideIcon> = {
  tip: Lightbulb,
  discut: MessagesSquare,
  sortie: Ticket,
  moral: HeartHandshake,
}

export function isPostCategory(value: unknown): value is PostCategory {
  return typeof value === 'string' && (POST_CATEGORIES as readonly string[]).includes(value)
}
