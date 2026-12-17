/**
 * Un commentaire : avatar, nom, date compacte, texte (liens https:// seulement), menu natif
 * (bouton « ⋯ » ou appui long) : copier, signaler (pas le sien), supprimer (le sien, ou tout
 * commentaire sous son propre post). Comme CommentItem du site.
 * Propriétaire : MOBILE-FIL.
 */
import { useRouter } from 'expo-router'
import Ellipsis from 'lucide-react-native/icons/ellipsis'
import { memo } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import type { CommentView } from '@/shared/posts/types'
import { radii, space, useTheme } from '@/theme'
import { Avatar, IconButton, Text, confirm, useActionSheet, useToast, type ActionSheetAction } from '@/ui'
import { useReportAction } from '../signalement/actions'
import { useDeleteComment } from './comments'
import { describeError } from './errors'
import { MemberText } from './MemberText'
import { RelativeTime } from './RelativeTime'
import { copyText } from './share'

/** Libellés du menu d'un commentaire (fonction pure, testée). */
export function commentMenuLabels(comment: Pick<CommentView, 'body' | 'is_mine' | 'can_delete'>): string[] {
  const labels: string[] = []
  if (comment.body.trim()) labels.push('Copier le texte')
  if (!comment.is_mine) labels.push('Signaler le commentaire')
  if (comment.can_delete) labels.push('Supprimer le commentaire')
  return labels
}

function CommentItemBase({ comment, postId }: { comment: CommentView; postId: string }) {
  const router = useRouter()
  const { colors } = useTheme()
  const toast = useToast()
  const { showActionSheet } = useActionSheet()
  const report = useReportAction()
  const remove = useDeleteComment(postId)
  const author = comment.author
  const name = author?.display_name ?? 'Compte supprimé'

  const openMenu = () => {
    const actions: ActionSheetAction[] = []
    if (comment.body.trim()) {
      actions.push({
        label: 'Copier le texte',
        onPress: () => void copyText(comment.body).then((ok) => toast.show(ok ? { message: 'Texte copié', tone: 'success' } : { message: 'Copie impossible.', tone: 'danger' })),
      })
    }
    if (!comment.is_mine) {
      actions.push({ label: 'Signaler le commentaire', onPress: () => report({ type: 'comment', id: comment.id, label: author ? `le commentaire de ${name}` : 'ce commentaire' }) })
    }
    if (comment.can_delete) {
      actions.push({
        label: 'Supprimer le commentaire',
        destructive: true,
        onPress: () => {
          void (async () => {
            const ok = await confirm({
              title: 'Supprimer ce commentaire ?',
              message: 'Il disparaîtra pour tout le monde. Impossible de revenir en arrière.',
              confirmLabel: 'Supprimer',
              cancelLabel: 'Garder',
              destructive: true,
            })
            if (!ok) return
            try {
              await remove(comment.id)
              toast.show({ message: 'Commentaire supprimé', tone: 'success' })
            } catch (error) {
              toast.show({ message: describeError(error), tone: 'danger' })
            }
          })()
        },
      })
    }
    if (actions.length > 0) showActionSheet({ title: `Commentaire de ${name}`, actions })
  }

  const openAuthor = () => {
    if (author) router.push({ pathname: '/u/[username]', params: { username: author.username } })
  }

  return (
    <View style={styles.row} testID={`comment-${comment.id}`}>
      <Pressable onPress={openAuthor} disabled={!author} accessibilityRole="link" accessibilityLabel={author ? `Profil de ${name}` : 'Compte supprimé'} hitSlop={4}>
        <Avatar uri={author?.avatar_url} name={author ? name : '?'} seed={author?.username ?? 'compte-supprime'} size={36} />
      </Pressable>
      <Pressable
        onLongPress={openMenu}
        delayLongPress={350}
        accessibilityHint="Appui long : options"
        style={[styles.bubble, { backgroundColor: colors.surface2 }]}
      >
        <View style={styles.head}>
          <Text variant="bodyStrong" numberOfLines={1} tone={author ? 'ink' : 'muted'} style={styles.name} onPress={author ? openAuthor : undefined}>
            {name}
          </Text>
          <RelativeTime date={comment.created_at} mode="compact" />
          <IconButton icon={Ellipsis} accessibilityLabel={`Options du commentaire de ${name}`} onPress={openMenu} style={styles.menu} />
        </View>
        <MemberText text={comment.body} style={styles.body} />
      </Pressable>
    </View>
  )
}

export const CommentItem = memo(CommentItemBase)

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space[3] },
  bubble: { flex: 1, minWidth: 0, borderRadius: radii.card, paddingLeft: space[4], paddingRight: space[1], paddingBottom: space[3] },
  head: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  name: { flexShrink: 1 },
  menu: { marginLeft: 'auto' },
  body: { paddingRight: space[3], fontSize: 15, lineHeight: 22 },
})
