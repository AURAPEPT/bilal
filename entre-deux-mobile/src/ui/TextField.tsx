import type { LucideIcon } from 'lucide-react-native'
import CircleAlert from 'lucide-react-native/icons/circle-alert'
import { forwardRef, useState, type ReactNode } from 'react'
import { Platform, StyleSheet, TextInput, View, type TextInputInstance, type TextInputProps, type TextStyle } from 'react-native'
import { MAX_FONT_SCALE, MIN_TOUCH, radii, space, typography, useTheme } from '@/theme'
import { Text } from './Text'

export type TextFieldProps = Omit<TextInputProps, 'style' | 'editable'> & {
  label: string
  /** Aide sous le champ. */
  hint?: string
  /** Message d'erreur (le champ passe en rouge et VoiceOver le lit). */
  error?: string | null
  required?: boolean
  /** Affiche « (facultatif) » après le libellé. */
  optional?: boolean
  /** Affiche « 12/160 » quand `maxLength` est fourni. */
  showCount?: boolean
  icon?: LucideIcon
  /** Élément à droite du libellé (état de vérification…). */
  labelAside?: ReactNode
  disabled?: boolean
  /** Texte sous le champ, mis à jour en direct (annoncé poliment). */
  status?: ReactNode
}

/** Champ texte avec libellé, aide, erreur et compteur. */
export const TextField = forwardRef<TextInputInstance, TextFieldProps>(function TextField(
  { label, hint, error, required, optional, showCount, icon: Icon, labelAside, disabled, status, multiline, value, maxLength, onFocus, onBlur, ...rest },
  ref,
) {
  const { colors } = useTheme()
  const [focused, setFocused] = useState(false)
  const invalid = Boolean(error)
  const borderColor = invalid ? colors.danger : focused ? colors.ink : colors.lineStrong
  const count = typeof value === 'string' ? value.length : 0
  // L'aide n'est pas répétée quand l'erreur dit déjà la même chose (ex. format du pseudo).
  const visibleHint = hint && hint !== error ? hint : undefined
  const description = [error, visibleHint, required ? 'obligatoire' : null].filter(Boolean).join('. ')

  return (
    <View style={styles.field}>
      <View style={styles.labelRow}>
        <Text variant="bodyStrong" style={styles.label} accessibilityElementsHidden importantForAccessibility="no">
          {label}
          {required ? <Text tone="danger"> *</Text> : null}
          {optional ? <Text variant="meta"> (facultatif)</Text> : null}
        </Text>
        {labelAside}
      </View>
      <View
        style={[
          styles.inputRow,
          multiline ? styles.multiline : null,
          { borderColor, backgroundColor: disabled ? colors.surface2 : colors.surface, borderWidth: focused || invalid ? 2 : 1 },
        ]}
      >
        {Icon ? <Icon color={colors.muted} size={20} aria-hidden /> : null}
        <TextInput
          ref={ref}
          accessibilityLabel={label}
          accessibilityHint={description || undefined}
          accessibilityState={{ disabled }}
          aria-invalid={invalid}
          editable={!disabled}
          value={value}
          maxLength={maxLength}
          multiline={multiline}
          placeholderTextColor={colors.muted}
          selectionColor={colors.accent}
          cursorColor={colors.accent}
          maxFontSizeMultiplier={MAX_FONT_SCALE.body}
          onFocus={(event) => {
            setFocused(true)
            onFocus?.(event)
          }}
          onBlur={(event) => {
            setFocused(false)
            onBlur?.(event)
          }}
          style={[styles.input, { color: colors.ink }, multiline ? styles.inputMultiline : null]}
          {...rest}
        />
      </View>
      {error ? (
        <View style={styles.messageRow} accessibilityLiveRegion="polite">
          <CircleAlert color={colors.danger} size={16} aria-hidden />
          <Text variant="meta" tone="danger" style={styles.message}>
            {error}
          </Text>
        </View>
      ) : null}
      {status ? <View accessibilityLiveRegion="polite">{status}</View> : null}
      {visibleHint || (showCount && maxLength) ? (
        <View style={styles.footer}>
          {visibleHint ? (
            <Text variant="meta" style={styles.message}>
              {visibleHint}
            </Text>
          ) : (
            <View style={styles.message} />
          )}
          {showCount && maxLength ? (
            <Text variant="meta" tone={count >= maxLength ? 'danger' : 'muted'} accessibilityLabel={`${count} caractères sur ${maxLength}`}>
              {count}/{maxLength}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  )
})

export type TextAreaProps = Omit<TextFieldProps, 'multiline' | 'icon'> & {
  /** Hauteur minimale en lignes (défaut 4). */
  minLines?: number
}

/** Zone de texte sur plusieurs lignes (posts, bio, messages longs). */
export const TextArea = forwardRef<TextInputInstance, TextAreaProps>(function TextArea({ minLines = 4, showCount = true, ...props }, ref) {
  return (
    <TextField
      ref={ref}
      multiline
      textAlignVertical="top"
      showCount={showCount}
      {...props}
      // Hauteur minimale selon le nombre de lignes demandé.
      numberOfLines={minLines}
    />
  )
})

// Web : pas d'anneau de focus du navigateur à l'intérieur du champ, la bordure du cadre change
// déjà de couleur au focus (l'indicateur reste visible). `none` existe en CSS mais pas dans les
// types de React Native, d'où la conversion.
const WEB_NO_OUTLINE = { outlineStyle: 'none' } as unknown as TextStyle

const styles = StyleSheet.create({
  field: { gap: space[2] },
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space[2] },
  label: { flexShrink: 1 },
  inputRow: {
    minHeight: MIN_TOUCH + 4,
    borderRadius: radii.field,
    paddingHorizontal: space[3],
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
  },
  multiline: { alignItems: 'flex-start', paddingVertical: space[2] },
  input: { flex: 1, ...typography.body, paddingVertical: space[2], minHeight: MIN_TOUCH, ...(Platform.OS === 'web' ? WEB_NO_OUTLINE : null) },
  inputMultiline: { minHeight: 112 },
  messageRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space[1] },
  message: { flex: 1 },
  footer: { flexDirection: 'row', alignItems: 'flex-start', gap: space[2] },
})
