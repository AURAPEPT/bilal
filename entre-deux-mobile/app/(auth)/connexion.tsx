/**
 * Connexion ou inscription : Apple (natif), Google (natif), ou code reçu par e-mail.
 * Textes repris du site (src/app/(public)/connexion/page.tsx), lien magique remplacé par un code.
 * Propriétaire : MOBILE-SOCLE.
 */
import Mail from 'lucide-react-native/icons/mail'
import { useRouter } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { StyleSheet, View, type TextInputInstance } from 'react-native'
import { LegalLinks } from '@/features/compte/LegalLinks'
import { AppleButton, GoogleButton } from '@/features/compte/SignInButtons'
import { isAppleSignInAvailable, isGoogleSignInEnabled, sendEmailCode, signInWithApple, signInWithGoogle, type SignInResult } from '@/lib/auth'
import { MIN_SIGNUP_AGE } from '@/shared/config/policy'
import { space, useTheme } from '@/theme'
import { Button, LogoMark, Screen, Text, TextField } from '@/ui'

type Pending = 'apple' | 'google' | 'email' | null

export default function Connexion() {
  const router = useRouter()
  const { colors } = useTheme()
  const emailRef = useRef<TextInputInstance>(null)
  const [appleAvailable, setAppleAvailable] = useState(false)
  const [email, setEmail] = useState('')
  const [emailError, setEmailError] = useState<string | null>(null)
  const [generalError, setGeneralError] = useState<string | null>(null)
  const [pending, setPending] = useState<Pending>(null)
  const googleEnabled = isGoogleSignInEnabled()

  useEffect(() => {
    let active = true
    isAppleSignInAvailable().then((available) => {
      if (active) setAppleAvailable(available)
    })
    return () => {
      active = false
    }
  }, [])

  // Si la connexion réussit, la garde de session change d'espace : rien d'autre à faire ici.
  const runProvider = async (provider: 'apple' | 'google', signIn: () => Promise<SignInResult>) => {
    setGeneralError(null)
    setPending(provider)
    const result = await signIn()
    setPending(null)
    if (result.status === 'error') setGeneralError(result.message)
  }

  const submitEmail = async () => {
    if (pending) return
    setGeneralError(null)
    setEmailError(null)
    setPending('email')
    const result = await sendEmailCode(email)
    setPending(null)
    if (result.ok) {
      router.push({ pathname: '/code', params: { email: result.email } })
      return
    }
    if (result.field) {
      setEmailError(result.message)
      emailRef.current?.focus()
    } else {
      setGeneralError(result.message)
    }
  }

  const hasProviders = appleAvailable || googleEnabled

  return (
    <Screen safeEdges={['top', 'bottom']} contentStyle={styles.content}>
      <View style={styles.header}>
        <LogoMark size={52} />
        <Text eyebrow tone="accent">
          Connexion ou inscription
        </Text>
        <Text variant="display">Content de te voir</Text>
        <Text tone="muted">
          Un seul compte pour échanger des bons plans, des conseils et du soutien avec d’autres jeunes qui cherchent du taff.
        </Text>
      </View>

      {generalError ? (
        <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.alert, { backgroundColor: colors.dangerSoft }]}>
          <Text tone="danger" variant="bodyStrong">
            {generalError}
          </Text>
        </View>
      ) : null}

      {hasProviders ? (
        <View style={styles.group}>
          {googleEnabled ? (
            <GoogleButton
              busy={pending === 'google'}
              disabled={pending !== null && pending !== 'google'}
              onPress={() => void runProvider('google', signInWithGoogle)}
            />
          ) : null}
          {appleAvailable ? <AppleButton disabled={pending !== null} onPress={() => void runProvider('apple', signInWithApple)} /> : null}
        </View>
      ) : null}

      {hasProviders ? (
        <View style={styles.divider} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <View style={[styles.line, { backgroundColor: colors.line }]} />
          <Text variant="meta">ou</Text>
          <View style={[styles.line, { backgroundColor: colors.line }]} />
        </View>
      ) : null}

      <View style={styles.group}>
        <TextField
          ref={emailRef}
          label="Ton adresse e-mail"
          hint="Ton e-mail sert uniquement à te connecter et à te prévenir des décisions importantes concernant ton compte."
          error={emailError}
          icon={Mail}
          value={email}
          onChangeText={setEmail}
          placeholder="prenom.nom@gmail.com"
          keyboardType="email-address"
          textContentType="emailAddress"
          autoComplete="email"
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          maxLength={254}
          returnKeyType="send"
          onSubmitEditing={() => void submitEmail()}
          testID="connexion-email"
        />
        <Button
          label="Recevoir un code par e-mail"
          variant={hasProviders ? 'secondary' : 'primary'}
          size="lg"
          icon={Mail}
          block
          loading={pending === 'email'}
          loadingLabel="Envoi du code…"
          disabled={pending !== null && pending !== 'email'}
          onPress={() => void submitEmail()}
          testID="connexion-envoyer"
        />
      </View>

      <View style={styles.legal}>
        <Text variant="meta">
          Entre-Deux est réservé aux personnes de {MIN_SIGNUP_AGE} ans et plus. À la création de ton compte, on te demandera
          d’accepter les conditions d’utilisation et la politique de confidentialité.
        </Text>
        <LegalLinks />
      </View>
    </Screen>
  )
}

const styles = StyleSheet.create({
  content: { gap: space[6], paddingTop: space[8] },
  header: { gap: space[3] },
  group: { gap: space[3] },
  alert: { borderRadius: 16, paddingHorizontal: space[4], paddingVertical: space[3] },
  divider: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  line: { flex: 1, height: StyleSheet.hairlineWidth },
  legal: { gap: space[1] },
})
