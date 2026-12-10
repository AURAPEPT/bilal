/**
 * Saisie du code à 6 chiffres reçu par e-mail (`verifyOtp({ type: 'email' })`).
 * iOS propose le code au-dessus du clavier (`textContentType="oneTimeCode"`).
 * Propriétaire : MOBILE-SOCLE.
 */
import KeyRound from 'lucide-react-native/icons/key-round'
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { StyleSheet, View, type TextInputInstance } from 'react-native'
import { OTP_LENGTH, OTP_RESEND_DELAY_SECONDS, normalizeCode, sendEmailCode, verifyEmailCode } from '@/lib/auth'
import { space } from '@/theme'
import { Button, Screen, Text, TextField, useToast } from '@/ui'

function useCountdown(seconds: number) {
  const [deadline, setDeadline] = useState(() => Date.now() + seconds * 1000)
  const [now, setNow] = useState(() => Date.now())
  const remaining = Math.max(0, Math.ceil((deadline - now) / 1000))
  useEffect(() => {
    if (remaining <= 0) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [remaining])
  const restart = () => {
    const current = Date.now()
    setNow(current)
    setDeadline(current + seconds * 1000)
  }
  return { remaining, restart }
}

export default function Code() {
  const router = useRouter()
  const toast = useToast()
  const params = useLocalSearchParams<{ email?: string }>()
  const email = typeof params.email === 'string' ? params.email : ''
  const inputRef = useRef<TextInputInstance>(null)
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [verifying, setVerifying] = useState(false)
  const [resending, setResending] = useState(false)
  const { remaining, restart } = useCountdown(OTP_RESEND_DELAY_SECONDS)

  if (!email) return <Redirect href="/connexion" />

  const verify = async (value: string) => {
    if (verifying) return
    setError(null)
    setVerifying(true)
    const result = await verifyEmailCode(email, value)
    // En cas de succès, la garde de session quitte cet écran toute seule.
    if (!result.ok) {
      setVerifying(false)
      setError(result.message)
      inputRef.current?.focus()
    }
  }

  const onChange = (raw: string) => {
    const next = normalizeCode(raw)
    setCode(next)
    if (error) setError(null)
    if (next.length === OTP_LENGTH) void verify(next)
  }

  const resend = async () => {
    setResending(true)
    const result = await sendEmailCode(email)
    setResending(false)
    if (result.ok) {
      restart()
      setCode('')
      toast.show({ message: 'Nouveau code envoyé.', tone: 'success' })
    } else {
      setError(result.message)
    }
  }

  return (
    <Screen contentStyle={styles.content}>
      <View style={styles.texts}>
        <Text variant="display">Vérifie ta boîte mail</Text>
        <Text tone="muted">
          Si l’adresse <Text variant="bodyStrong">{email}</Text> peut recevoir un code, il arrive dans un instant. Il te connecte, ou
          crée ton compte si c’est ta première fois.
        </Text>
        <Text variant="meta">Le code ne sert qu’une fois. Rien reçu ? Regarde dans les spams.</Text>
      </View>

      <TextField
        ref={inputRef}
        label={`Code à ${OTP_LENGTH} chiffres`}
        icon={KeyRound}
        value={code}
        onChangeText={onChange}
        error={error}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="one-time-code"
        maxLength={OTP_LENGTH}
        autoFocus
        returnKeyType="done"
        onSubmitEditing={() => void verify(code)}
        testID="code-saisie"
      />

      <View style={styles.actions}>
        <Button
          label="Me connecter"
          size="lg"
          block
          loading={verifying}
          loadingLabel="Vérification…"
          disabled={code.length !== OTP_LENGTH}
          onPress={() => void verify(code)}
          testID="code-valider"
        />
        <Button
          label={remaining > 0 ? `Renvoyer le code (${remaining} s)` : 'Renvoyer le code'}
          variant="secondary"
          block
          loading={resending}
          loadingLabel="Envoi…"
          disabled={remaining > 0 || verifying}
          onPress={() => void resend()}
        />
        <Button label="Utiliser une autre adresse" variant="ghost" block onPress={() => (router.canGoBack() ? router.back() : router.replace('/connexion'))} />
      </View>
    </Screen>
  )
}

const styles = StyleSheet.create({
  content: { gap: space[6] },
  texts: { gap: space[2] },
  actions: { gap: space[2] },
})
