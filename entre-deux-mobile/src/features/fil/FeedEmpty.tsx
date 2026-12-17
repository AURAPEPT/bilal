/**
 * Fil vide : invitation à poster (et à trouver des gens), dans le ton du site.
 * Propriétaire : MOBILE-FIL.
 */
import { useRouter } from 'expo-router'
import Coffee from 'lucide-react-native/icons/coffee'
import PenLine from 'lucide-react-native/icons/pen-line'
import UserPlus from 'lucide-react-native/icons/user-plus'
import { StyleSheet, View } from 'react-native'
import { CATEGORY_LABELS } from '@/shared/labels'
import type { PostCategory } from '@/shared/posts/types'
import { space, useTheme } from '@/theme'
import { Button, Text } from '@/ui'
import { CATEGORY_ICONS } from '../posts/categories'

export function FeedEmpty({ category }: { category?: PostCategory }) {
  const router = useRouter()
  const { colors } = useTheme()
  const Icon = category ? CATEGORY_ICONS[category] : Coffee
  return (
    <View style={styles.root} testID="feed-empty">
      <View style={[styles.icon, { backgroundColor: colors.accentSoft }]}>
        <Icon color={colors.accentText} size={28} aria-hidden />
      </View>
      <Text variant="heading" align="center">
        {category ? `Rien dans « ${CATEGORY_LABELS[category]} » pour l’instant` : 'Ton fil est encore calme'}
      </Text>
      <Text tone="muted" align="center">
        {category
          ? 'Lance le sujet : ton post peut aider quelqu’un.'
          : 'Une astuce, une question, un coup de mou : lance le premier post. Tu peux aussi ajouter des amis pour voir ce qu’ils partagent.'}
      </Text>
      <View style={styles.buttons}>
        <Button
          label="Écrire un post"
          icon={PenLine}
          onPress={() => router.navigate(category ? { pathname: '/poster', params: { category } } : '/poster')}
          testID="feed-empty-post"
        />
        <Button label="Trouver des gens" icon={UserPlus} variant="secondary" onPress={() => router.push('/amis')} />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { alignItems: 'center', gap: space[3], paddingVertical: space[10], paddingHorizontal: space[4] },
  icon: { width: 64, height: 64, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space[2], marginTop: space[2] },
})
