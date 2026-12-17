/**
 * Racine de l'appli : fournisseurs, polices, écran de lancement et garde de session.
 *
 * Garde (src/lib/auth/gate.ts) : chaque espace est un groupe `Stack.Protected`. Quand l'état
 * change (connexion, inscription terminée, déconnexion), Expo Router retire les écrans devenus
 * interdits et revient au premier écran disponible, `index`, qui redirige vers l'espace autorisé.
 * Pas d'`initialRouteName` : `index` ne reste pas SOUS les onglets (sinon flèche « retour » et
 * geste de retour vers un écran vide).
 *   - pas de session → (auth)/connexion
 *   - session sans `onboarded_at` → bienvenue
 *   - sinon → (tabs) et les écrans de MEMBER_ROUTES
 *
 * L'écran de lancement reste affiché tant que les polices, le thème enregistré et la session ne
 * sont pas prêts (10 s au plus : au-delà, l'ancre affiche un indicateur de chargement).
 */
import { QueryClientProvider } from '@tanstack/react-query'
import { DarkTheme, DefaultTheme, Stack, ThemeProvider as NavigationThemeProvider, type ErrorBoundaryProps, type Theme as NavigationTheme } from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import { StatusBar } from 'expo-status-bar'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Platform, Pressable, Text as RNText, StyleSheet, View } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { ConfigErrorScreen } from '@/features/coquille/StatusScreens'
import { MEMBER_ROUTES } from '@/features/coquille/routes'
import { useNativeHeaderOptions } from '@/features/coquille/TabStack'
import { ReminderTapHandler } from '@/features/suivi/reminderTaps'
import { AuthProvider, useAuth } from '@/lib/auth'
import { BadgesProvider } from '@/lib/badges'
import { envResult } from '@/lib/env'
import { queryClient } from '@/lib/query'
import { MIN_TOUCH, ThemeProvider, colors as palette, radii, space, useAppFonts, useTheme } from '@/theme'
import { ActionSheetProvider, ToastProvider } from '@/ui'

SplashScreen.preventAutoHideAsync().catch(() => {})

const SPLASH_TIMEOUT_MS = 10_000

export default function RootLayout() {
  const [fontsLoaded, fontError] = useAppFonts()
  return (
    <GestureHandlerRootView style={styles.fill}>
      <SafeAreaProvider>
        <ThemeProvider>
          <AppShell fontsReady={fontsLoaded || fontError !== null} />
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  )
}

function AppShell({ fontsReady }: { fontsReady: boolean }) {
  const theme = useTheme()
  const navigationTheme = useNavigationTheme()
  const ready = fontsReady && theme.ready

  if (!envResult.ok) {
    return (
      <SplashGate ready={ready}>
        <StatusBar style="auto" />
        <ConfigErrorScreen problems={envResult.problems} />
      </SplashGate>
    )
  }

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BadgesProvider>
          <NavigationThemeProvider value={navigationTheme}>
            <ToastProvider>
              <ActionSheetProvider>
                <StatusBar style="auto" />
                <RootNavigator ready={ready} />
              </ActionSheetProvider>
            </ToastProvider>
          </NavigationThemeProvider>
        </BadgesProvider>
      </AuthProvider>
    </QueryClientProvider>
  )
}

/**
 * Cache l'écran de lancement une fois `ready` (ou après SPLASH_TIMEOUT_MS). Verrouillé : une fois
 * affiché, le contenu reste monté même si `ready` repasse à faux (profil relu après connexion).
 */
function SplashGate({ ready, children }: { ready: boolean; children: ReactNode }) {
  const [shown, setShown] = useState(false)
  // État dérivé (mis à jour pendant le rendu, motif documenté par React) : verrou une fois prêt.
  if (ready && !shown) setShown(true)
  useEffect(() => {
    if (shown) return
    const timer = setTimeout(() => setShown(true), SPLASH_TIMEOUT_MS)
    return () => clearTimeout(timer)
  }, [shown])
  useEffect(() => {
    if (shown) SplashScreen.hideAsync().catch(() => {})
  }, [shown])
  return shown || ready ? children : null
}

function RootNavigator({ ready }: { ready: boolean }) {
  const { gate, user } = useAuth()
  const headerOptions = useNativeHeaderOptions()

  return (
    <SplashGate ready={ready && gate !== 'loading'}>
      <Stack screenOptions={headerOptions}>
        <Stack.Screen name="index" options={{ headerShown: false, animation: 'none' }} />
        <Stack.Protected guard={gate === 'auth'}>
          <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={gate === 'onboarding'}>
          <Stack.Screen name="bienvenue" options={{ headerShown: false, gestureEnabled: false }} />
        </Stack.Protected>
        <Stack.Protected guard={gate === 'app'}>
          {MEMBER_ROUTES.map((route) => (
            <Stack.Screen key={route.name} name={route.name} options={route.options} />
          ))}
        </Stack.Protected>
        <Stack.Screen name="+not-found" options={{ title: 'Page introuvable' }} />
      </Stack>
      {/* Rappels de relance de Mon suivi : notifications locales, iPhone seulement. */}
      {Platform.OS !== 'web' && gate === 'app' ? <ReminderTapHandler userId={user?.id ?? null} /> : null}
    </SplashGate>
  )
}

/** Thème de React Navigation aligné sur nos tokens (en-têtes web, fonds des transitions, pastilles). */
function useNavigationTheme(): NavigationTheme {
  const { colors, isDark } = useTheme()
  return useMemo(() => {
    const base = isDark ? DarkTheme : DefaultTheme
    return {
      ...base,
      dark: isDark,
      colors: {
        ...base.colors,
        primary: colors.ink,
        background: colors.bg,
        card: Platform.OS === 'web' ? colors.surface : colors.bg,
        text: colors.ink,
        border: colors.line,
        notification: colors.accent,
      },
    }
  }, [colors, isDark])
}

/**
 * Erreur de rendu imprévue : message en français et bouton pour réessayer. Rendue HORS des
 * fournisseurs (thème compris) : composants React Native simples, couleurs du thème sombre.
 */
export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  const dark = palette.dark
  return (
    <View style={[styles.fill, styles.error, { backgroundColor: dark.bg }]}>
      <RNText accessibilityRole="header" style={[styles.errorTitle, { color: dark.ink }]}>
        Oups, quelque chose a coincé
      </RNText>
      <RNText style={[styles.errorText, { color: dark.muted }]}>
        Cet écran n’a pas pu s’afficher. Réessaie : si ça continue, ferme l’appli et rouvre-la.
      </RNText>
      <Pressable
        accessibilityRole="button"
        onPress={() => void retry()}
        style={[styles.errorButton, { backgroundColor: dark.accent }]}
      >
        <RNText style={[styles.errorText, { color: dark.accentInk, fontWeight: '700' }]}>Réessayer</RNText>
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  error: { alignItems: 'center', justifyContent: 'center', gap: space[4], padding: space[6] },
  errorTitle: { fontSize: 24, fontWeight: '800', textAlign: 'center' },
  errorText: { fontSize: 16, lineHeight: 22, textAlign: 'center' },
  errorButton: { minHeight: MIN_TOUCH, paddingHorizontal: space[6], borderRadius: radii.pill, alignItems: 'center', justifyContent: 'center' },
})
