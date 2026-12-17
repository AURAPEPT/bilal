/** Espace de connexion (sans session). Propriétaire : MOBILE-SOCLE. */
import { Stack } from 'expo-router'
import { Platform } from 'react-native'
import { useTheme } from '@/theme'

export default function AuthLayout() {
  const { colors } = useTheme()
  return (
    <Stack screenOptions={{ contentStyle: { backgroundColor: colors.bg }, headerBackButtonDisplayMode: 'minimal', headerShadowVisible: false }}>
      <Stack.Screen name="connexion" options={{ headerShown: false, title: 'Connexion' }} />
      {/* En-tête transparent sur iOS (le défilement natif décale le contenu) ; opaque ailleurs,
          sinon le titre de l'écran passe sous la flèche de retour. */}
      <Stack.Screen name="code" options={{ title: '', headerTransparent: Platform.OS === 'ios' }} />
    </Stack>
  )
}
