import { Text as RNText, type TextProps as RNTextProps, type TextStyle } from 'react-native'
import { MAX_FONT_SCALE, typography, useTheme, type ColorTokens, type TextVariant } from '@/theme'

export type TextTone = 'ink' | 'muted' | 'accent' | 'danger' | 'success' | 'warning' | 'onAccent' | 'onDanger'

const TONE: Record<TextTone, keyof ColorTokens> = {
  ink: 'ink',
  muted: 'muted',
  // Texte corail lisible : accentText, jamais accent (DESIGN.md du site).
  accent: 'accentText',
  danger: 'danger',
  success: 'success',
  warning: 'warning',
  onAccent: 'accentInk',
  onDanger: 'dangerInk',
}

export type TextProps = RNTextProps & {
  /** `display`, `title`, `heading`, `body` (défaut), `bodyStrong`, `meta`, `micro`. */
  variant?: TextVariant
  tone?: TextTone
  align?: TextStyle['textAlign']
  /** Sur-titre : capitales espacées, corail (DESIGN.md §4). */
  eyebrow?: boolean
}

/**
 * Texte de l'appli, aux polices et tailles de la marque. Suit Dynamic Type, avec un plafond par
 * variante (`MAX_FONT_SCALE`). Les variantes `display`, `title` et `heading` sont annoncées
 * comme titres par VoiceOver.
 */
export function Text({ variant = 'body', tone, align, eyebrow = false, style, maxFontSizeMultiplier, accessibilityRole, ...rest }: TextProps) {
  const { colors } = useTheme()
  const resolvedTone: TextTone = tone ?? (eyebrow ? 'accent' : variant === 'meta' ? 'muted' : 'ink')
  const isHeading = variant === 'display' || variant === 'title' || variant === 'heading'
  return (
    <RNText
      accessibilityRole={accessibilityRole ?? (isHeading ? 'header' : undefined)}
      maxFontSizeMultiplier={maxFontSizeMultiplier ?? MAX_FONT_SCALE[variant]}
      style={[
        typography[variant],
        { color: colors[TONE[resolvedTone]] },
        align ? { textAlign: align } : null,
        eyebrow ? { ...typography.micro, textTransform: 'uppercase', letterSpacing: 1.7 } : null,
        style,
      ]}
      {...rest}
    />
  )
}
