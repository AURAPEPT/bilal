/**
 * Texte écrit par un membre : texte brut (aucun HTML ni Markdown), retours à la ligne gardés,
 * seules les adresses https:// deviennent des liens, ouverts dans le navigateur intégré
 * (`openExternal`). Comme RichText du site.
 * Propriétaire : MOBILE-FIL.
 */
import { openExternal } from '@/lib/links'
import { Text, type TextProps } from '@/ui'
import { shortLinkLabel, splitLinks } from './linkify'

export type MemberTextProps = Omit<TextProps, 'children'> & { text: string }

export function MemberText({ text, style, ...rest }: MemberTextProps) {
  const parts = splitLinks(text)
  return (
    <Text selectable style={style} {...rest}>
      {parts.map((part, index) =>
        part.type === 'text' ? (
          part.value
        ) : (
          <Text
            key={index}
            tone="accent"
            accessibilityRole="link"
            accessibilityHint="Ouvre le lien dans le navigateur"
            onPress={() => void openExternal(part.href)}
            style={{ textDecorationLine: 'underline' }}
          >
            {shortLinkLabel(part.label)}
          </Text>
        ),
      )}
    </Text>
  )
}
