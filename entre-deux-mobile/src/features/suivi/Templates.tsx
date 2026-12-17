/**
 * Modèles de messages copiables (expo-clipboard) : relance, remerciement.
 */
import ChevronDown from 'lucide-react-native/icons/chevron-down'
import ChevronUp from 'lucide-react-native/icons/chevron-up'
import Copy from 'lucide-react-native/icons/copy'
import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { copyText } from '@/features/posts/share'
import { hapticSelection } from '@/features/taff/haptics'
import { MIN_TOUCH, radii, space, useTheme } from '@/theme'
import { Button, Card, Text, useToast } from '@/ui'
import { MESSAGE_TEMPLATES, type MessageTemplate } from './templates'

/** Copie un texte et le dit (toast + haptique). */
export function useCopyMessage() {
  const toast = useToast()
  return async (text: string) => {
    const copied = await copyText(text)
    if (copied) hapticSelection()
    toast.show(copied ? { message: 'Message copié. Complète les [crochets] avant d’envoyer.', tone: 'success' } : { message: 'Copie impossible.', tone: 'danger' })
  }
}

function TemplateCard({ template }: { template: MessageTemplate }) {
  const { colors } = useTheme()
  const [open, setOpen] = useState(false)
  const copy = useCopyMessage()
  const Chevron = open ? ChevronUp : ChevronDown
  return (
    <Card variant="flat" testID={`template-${template.id}`}>
      <Pressable
        onPress={() => setOpen((value) => !value)}
        accessibilityRole="button"
        accessibilityLabel={template.title}
        accessibilityHint={template.when}
        accessibilityState={{ expanded: open }}
        style={styles.header}
      >
        <View style={styles.texts}>
          <Text variant="bodyStrong">{template.title}</Text>
          <Text variant="meta">{template.when}</Text>
        </View>
        <Chevron color={colors.muted} size={20} aria-hidden />
      </Pressable>
      {open ? (
        <Text selectable variant="meta" tone="ink" style={[styles.body, { backgroundColor: colors.surface, borderColor: colors.line }]}>
          {template.body}
        </Text>
      ) : null}
      <Button label="Copier le message" icon={Copy} variant="secondary" size="sm" onPress={() => void copy(template.body)} />
    </Card>
  )
}

export function TemplatesSection() {
  return (
    <View style={styles.section}>
      <Text variant="heading">Modèles de messages</Text>
      <Text variant="meta">À copier puis adapter : remplace les [crochets] par tes infos.</Text>
      {MESSAGE_TEMPLATES.map((template) => (
        <TemplateCard key={template.id} template={template} />
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  section: { gap: space[3] },
  header: { flexDirection: 'row', alignItems: 'center', gap: space[3], minHeight: MIN_TOUCH },
  texts: { flex: 1, gap: 2 },
  body: { borderRadius: radii.field, borderWidth: 1, padding: space[3] },
})
