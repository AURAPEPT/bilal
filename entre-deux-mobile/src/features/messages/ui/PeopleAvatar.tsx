// Propriétaire : MOBILE-SOCIAL
/** Avatar d'une conversation : la personne (privée), ou deux avatars superposés (groupe). */
import { StyleSheet, View } from 'react-native'
import { personName, type ChatPerson } from '@/shared/messages/types'
import { useTheme } from '@/theme'
import { Avatar } from '@/ui'

export function PeopleAvatar({ people, fallback, size = 52 }: { people: (ChatPerson | null)[]; fallback: string; size?: number }) {
  const { colors } = useTheme()
  if (people.length <= 1) {
    const person = people[0] ?? null
    return <Avatar uri={person?.avatar_url} name={person ? personName(person) : fallback} seed={person?.username} size={size} />
  }
  const small = Math.round(size * 0.72)
  const [a, b] = people
  return (
    <View style={{ width: size, height: size }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Avatar uri={a?.avatar_url} name={personName(a)} seed={a?.username} size={small} style={styles.back} />
      <Avatar
        uri={b?.avatar_url}
        name={personName(b)}
        seed={b?.username}
        size={small}
        style={[styles.front, { borderColor: colors.bg, borderWidth: 2 }]}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  back: { position: 'absolute', top: 0, left: 0 },
  front: { position: 'absolute', right: 0, bottom: 0 },
})
