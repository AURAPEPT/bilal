/**
 * Boutons de connexion des fournisseurs.
 *
 * - Apple : bouton OFFICIEL `AppleAuthenticationButton` (texte traduit par iOS selon la langue de
 *   l'appli), noir sur fond clair, blanc sur fond sombre. Affiché seulement si
 *   `isAppleSignInAvailable()` (iPhone, iOS 13+).
 * - Google : couleurs imposées par la charte de Google (exception aux tokens, comme sur le site :
 *   components/auth/oauth-buttons.tsx), logo officiel.
 */
import * as AppleAuthentication from 'expo-apple-authentication'
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native'
import { MAX_FONT_SCALE, radii, space, typography, useTheme } from '@/theme'
import { Text } from '@/ui'
import { GoogleIcon } from './GoogleIcon'

const BUTTON_HEIGHT = 52

/** Charte Google (identique au site). */
const GOOGLE_COLORS = {
  light: { background: '#ffffff', border: '#747775', text: '#1f1f1f' },
  dark: { background: '#131314', border: '#8e918f', text: '#e3e3e3' },
} as const

export function GoogleButton({ onPress, busy, disabled }: { onPress: () => void; busy?: boolean; disabled?: boolean }) {
  const { name } = useTheme()
  const palette = GOOGLE_COLORS[name]
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || busy}
      accessibilityRole="button"
      accessibilityLabel="Continuer avec Google"
      accessibilityState={{ disabled: Boolean(disabled || busy), busy: Boolean(busy) }}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: palette.background, borderColor: palette.border, opacity: disabled && !busy ? 0.6 : pressed ? 0.85 : 1 },
      ]}
      testID="connexion-google"
    >
      {busy ? <ActivityIndicator color={palette.text} /> : <GoogleIcon size={20} />}
      <Text style={[styles.label, { color: palette.text }]} maxFontSizeMultiplier={MAX_FONT_SCALE.bodyStrong}>
        {busy ? 'Connexion…' : 'Continuer avec Google'}
      </Text>
    </Pressable>
  )
}

export function AppleButton({ onPress, disabled }: { onPress: () => void; disabled?: boolean }) {
  const { isDark } = useTheme()
  return (
    <View style={disabled ? styles.disabled : null} pointerEvents={disabled ? 'none' : 'auto'} testID="connexion-apple">
      <AppleAuthentication.AppleAuthenticationButton
        buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
        buttonStyle={isDark ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
        cornerRadius={BUTTON_HEIGHT / 2}
        style={styles.apple}
        onPress={onPress}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  button: {
    minHeight: BUTTON_HEIGHT,
    borderRadius: radii.pill,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space[3],
    paddingHorizontal: space[6],
  },
  label: { ...typography.bodyStrong },
  apple: { height: BUTTON_HEIGHT, width: '100%' },
  disabled: { opacity: 0.6 },
})
