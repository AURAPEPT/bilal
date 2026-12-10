/**
 * Champ « Pseudo » (repris de src/components/profile/username-field.tsx du site) : saisie
 * normalisée (minuscules, sans accents), disponibilité vérifiée en direct
 * (`rpc('username_available')`, après 400 ms sans frappe), variantes proposées quand il est
 * pris. La base revérifie à l'enregistrement.
 */
import AtSign from 'lucide-react-native/icons/at-sign'
import Check from 'lucide-react-native/icons/check'
import Sparkles from 'lucide-react-native/icons/sparkles'
import { useEffect, useState } from 'react'
import { ActivityIndicator, StyleSheet, View } from 'react-native'
import { USERNAME_PATTERN } from '@/shared/profiles/types'
import { USERNAME_HINT, normalizeUsernameInput, usernameCandidates, usernameFromName } from '@/shared/profiles/validation'
import { space, useTheme } from '@/theme'
import { Chip, Text, TextField } from '@/ui'
import { isUsernameAvailable } from './onboarding'

const DEBOUNCE_MS = 400

type Availability =
  | { status: 'idle' }
  | { status: 'checking'; name: string }
  | { status: 'available'; name: string }
  | { status: 'taken'; name: string; suggestions: string[] }
  | { status: 'unknown'; name: string }

export type UsernameFieldProps = {
  value: string
  onChange: (value: string) => void
  /** Nom saisi : sert à proposer un pseudo quand le champ est vide. */
  suggestFrom?: string
  city?: string
  /** Erreur renvoyée à l'enregistrement (affichée tant que le pseudo n'a pas changé). */
  error?: string | null
}

export function UsernameField({ value, onChange, suggestFrom = '', city = '', error }: UsernameFieldProps) {
  const { colors } = useTheme()
  const [availability, setAvailability] = useState<Availability>({ status: 'idle' })
  const valid = USERNAME_PATTERN.test(value)

  useEffect(() => {
    if (!valid) return
    let cancelled = false
    const timer = setTimeout(async () => {
      setAvailability({ status: 'checking', name: value })
      const free = await isUsernameAvailable(value)
      if (cancelled) return
      if (free === null) return setAvailability({ status: 'unknown', name: value })
      if (free) return setAvailability({ status: 'available', name: value })
      const suggestions: string[] = []
      for (const candidate of usernameCandidates(value, city).slice(0, 3)) {
        const ok = await isUsernameAvailable(candidate)
        if (cancelled) return
        if (ok) suggestions.push(candidate)
        if (suggestions.length === 2) break
      }
      setAvailability({ status: 'taken', name: value, suggestions })
    }, DEBOUNCE_MS)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [value, valid, city])

  const current = availability.status !== 'idle' && availability.name === value ? availability : null
  const suggestion = value === '' ? usernameFromName(suggestFrom) : ''
  const showServerError = Boolean(error) && (current === null || current.status === 'taken')

  let status: { tone: 'success' | 'danger' | 'muted'; text: string } | null = null
  if (value.length > 0 && !valid) status = { tone: 'danger', text: USERNAME_HINT }
  else if (current?.status === 'checking') status = { tone: 'muted', text: 'Vérification…' }
  else if (current?.status === 'available') status = { tone: 'success', text: `@${value} est libre.` }
  else if (current?.status === 'taken' && !showServerError) {
    status = {
      tone: 'danger',
      text: current.suggestions.length
        ? `Ce pseudo est déjà pris. Essaie ${current.suggestions.join(' ou ')}.`
        : 'Ce pseudo est déjà pris. Essaie une variante.',
    }
  } else if (current?.status === 'unknown') {
    status = { tone: 'muted', text: 'Impossible de vérifier pour l’instant : on vérifiera en enregistrant.' }
  }

  return (
    <View style={styles.wrapper}>
      <TextField
        label="Pseudo"
        required
        hint={USERNAME_HINT}
        error={showServerError ? error : null}
        icon={AtSign}
        value={value}
        onChangeText={(text) => onChange(normalizeUsernameInput(text))}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="username"
        textContentType="username"
        spellCheck={false}
        maxLength={20}
        placeholder="lina_lyon"
        labelAside={
          current?.status === 'checking' ? (
            <ActivityIndicator size="small" color={colors.muted} accessibilityLabel="Vérification du pseudo" />
          ) : current?.status === 'available' ? (
            <Check color={colors.success} size={18} aria-hidden />
          ) : null
        }
        status={
          status ? (
            <Text variant="meta" tone={status.tone === 'muted' ? 'muted' : status.tone}>
              {status.text}
            </Text>
          ) : null
        }
      />
      {current?.status === 'taken' && current.suggestions.length ? (
        <View style={styles.chips}>
          {current.suggestions.map((name) => (
            <Chip key={name} label={`@${name}`} onPress={() => onChange(name)} accessibilityHint="Choisir ce pseudo" />
          ))}
        </View>
      ) : null}
      {suggestion ? (
        <Chip label={`Utiliser @${suggestion}`} icon={Sparkles} tone="accent" onPress={() => onChange(suggestion)} />
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  wrapper: { gap: space[2] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
})
