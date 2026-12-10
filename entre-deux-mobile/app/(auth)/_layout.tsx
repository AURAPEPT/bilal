/** Espace de connexion (sans session). Propriétaire : MOBILE-SOCLE. */
import { Stack } from 'expo-router'
import { useTheme } from '@/theme'

export default function AuthLayout() {
  const { colors } = useTheme()
  return (
    <Stack screenOptions={{ contentStyle: { backgroundColor: colors.bg }, headerBackButtonDisplayMode: 'minimal', headerShadowVisible: false }}>
      <Stack.Screen name="connexion" options={{ headerShown: false, title: 'Connexion' }} />
      <Stack.Screen name="code" options={{ title: '', headerTransparent: true }} />
    </Stack>
  )
}
