/**
 * Ancre de la navigation : redirige vers l'espace autorisé (gateHref), ou affiche l'attente /
 * l'erreur de lecture du profil. Ne contient aucun écran « réel ».
 */
import { Redirect } from 'expo-router'
import { useState } from 'react'
import { ActivityIndicator, StyleSheet, View } from 'react-native'
import { GateErrorScreen } from '@/features/coquille/StatusScreens'
import { gateHref, useAuth } from '@/lib/auth'
import { useTheme } from '@/theme'

export default function Index() {
  const { gate, refreshProfile, signOut } = useAuth()
  const { colors } = useTheme()
  const [retrying, setRetrying] = useState(false)

  if (gate === 'loading') {
    return (
      <View style={[styles.center, { backgroundColor: colors.bg }]} accessibilityLabel="Chargement" accessible>
        <ActivityIndicator color={colors.muted} />
      </View>
    )
  }
  if (gate === 'error') {
    return (
      <GateErrorScreen
        retrying={retrying}
        onRetry={() => {
          setRetrying(true)
          refreshProfile().finally(() => setRetrying(false))
        }}
        onSignOut={() => void signOut()}
      />
    )
  }
  return <Redirect href={gateHref(gate)} />
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
})
