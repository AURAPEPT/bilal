/**
 * Segment « Outils » de l'onglet Taff (docs/FONCTIONNALITES.md §4.2) : fiches pratiques (CV,
 * lettre, entretien, relance), liste de contrôle avant un entretien (gardée sur le téléphone),
 * « Entraîne-toi » (questions d'entretien), démarches et aides (liens officiels datés, ouverts
 * dans le navigateur intégré), « Besoin de parler ? » (lignes d'écoute vérifiées).
 *
 * `SheetCard` et `InterviewChecklist` servent aussi à l'écran « Prépare ton entretien »
 * (app/taff/preparer.tsx).
 */
import ChevronDown from 'lucide-react-native/icons/chevron-down'
import ChevronUp from 'lucide-react-native/icons/chevron-up'
import ExternalLink from 'lucide-react-native/icons/external-link'
import FileText from 'lucide-react-native/icons/file-text'
import Mail from 'lucide-react-native/icons/mail'
import MessageSquareText from 'lucide-react-native/icons/message-square-text'
import Repeat from 'lucide-react-native/icons/repeat'
import type { LucideIcon } from 'lucide-react-native'
import { useState, type ReactElement } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { formatShortDate } from '@/features/posts/format'
import { hapticSelection } from '@/features/taff/haptics'
import { SupportCard } from '@/features/soutien/SupportCard'
import { parseLocalDate } from '@/features/suivi/dates'
import { openExternal } from '@/lib/links'
import { MIN_TOUCH, space, useTheme } from '@/theme'
import { Button, Card, Checkbox, Divider, Screen, Text } from '@/ui'
import { useChecklist } from './checklist'
import { INTERVIEW_CHECKLIST, OFFICIAL_LINKS_NOTICE, OFFICIAL_LINK_GROUPS, TOOL_SHEETS, type OfficialLink, type ToolSheet, type ToolSheetId } from './content'
import { Practice } from './Practice'

const SHEET_ICONS: Record<ToolSheetId, LucideIcon> = {
  cv: FileText,
  lettre: Mail,
  entretien: MessageSquareText,
  relance: Repeat,
}

/** « Vérifié le 10 déc. 2026 ». */
export function verifiedLabel(verifiedAt: string): string {
  const date = parseLocalDate(verifiedAt)
  return `Vérifié le ${formatShortDate(date, 0)}`
}

export function SheetCard({ sheet, initiallyOpen = false }: { sheet: ToolSheet; initiallyOpen?: boolean }) {
  const { colors } = useTheme()
  const [open, setOpen] = useState(initiallyOpen)
  const Icon = SHEET_ICONS[sheet.id]
  const Chevron = open ? ChevronUp : ChevronDown
  return (
    <Card padded={false} testID={`sheet-${sheet.id}`}>
      <Pressable
        onPress={() => setOpen((value) => !value)}
        accessibilityRole="button"
        accessibilityLabel={sheet.title}
        accessibilityHint={sheet.summary}
        accessibilityState={{ expanded: open }}
        style={({ pressed }) => [styles.sheetHeader, pressed ? { backgroundColor: colors.surface2 } : null]}
      >
        <View style={[styles.sheetIcon, { backgroundColor: colors.accentSoft }]}>
          <Icon color={colors.accentText} size={22} aria-hidden />
        </View>
        <View style={styles.flex}>
          <Text variant="bodyStrong">{sheet.title}</Text>
          <Text variant="meta">{sheet.summary}</Text>
        </View>
        <Chevron color={colors.muted} size={20} aria-hidden />
      </Pressable>
      {open ? (
        <View style={styles.sheetBody}>
          {sheet.sections.map((section) => (
            <View key={section.heading} style={styles.section}>
              <Text variant="bodyStrong">{section.heading}</Text>
              {section.points.map((point) => (
                <View key={point} style={styles.point}>
                  <Text variant="body" tone="accent" accessibilityElementsHidden importantForAccessibility="no">
                    •
                  </Text>
                  <Text variant="body" style={styles.flex}>
                    {point}
                  </Text>
                </View>
              ))}
            </View>
          ))}
        </View>
      ) : null}
    </Card>
  )
}

export function InterviewChecklist() {
  const checklist = useChecklist()
  const done = checklist.checked.length
  const total = INTERVIEW_CHECKLIST.length
  return (
    <Card testID="interview-checklist">
      <View style={styles.titleRow}>
        <Text variant="heading" style={styles.flex}>
          Avant l’entretien
        </Text>
        <Text variant="meta" accessibilityLabel={`${done} sur ${total} cochées`}>
          {done}/{total}
        </Text>
      </View>
      <Text variant="meta">Coche au fur et à mesure. La liste reste sur ton téléphone.</Text>
      {INTERVIEW_CHECKLIST.map((item) => (
        <Checkbox
          key={item.id}
          label={item.label}
          checked={checklist.checked.includes(item.id)}
          onChange={() => {
            hapticSelection()
            void checklist.toggle(item.id).catch(() => undefined)
          }}
          testID={`checklist-${item.id}`}
        />
      ))}
      {done > 0 ? <Button label="Tout décocher" variant="ghost" size="sm" onPress={() => void checklist.reset()} /> : null}
    </Card>
  )
}

function LinkRow({ link }: { link: OfficialLink }) {
  const { colors } = useTheme()
  return (
    <Pressable
      onPress={() => void openExternal(link.url)}
      accessibilityRole="link"
      accessibilityLabel={`${link.title}. ${link.description}`}
      accessibilityHint={`Ouvre le site ${link.source} dans le navigateur. ${verifiedLabel(link.verifiedAt)}.`}
      style={({ pressed }) => [styles.link, pressed ? { backgroundColor: colors.surface2 } : null]}
      testID={`link-${link.id}`}
    >
      <View style={styles.flex}>
        <Text variant="bodyStrong">{link.title}</Text>
        <Text variant="meta" tone="ink">
          {link.description}
        </Text>
        <Text variant="micro" tone="muted">
          {link.source} · {verifiedLabel(link.verifiedAt)}
        </Text>
      </View>
      <ExternalLink color={colors.accentText} size={18} aria-hidden />
    </Pressable>
  )
}

export function OutilsSegment({ header }: { header: ReactElement }) {
  return (
    <Screen testID="outils-segment">
      {header}
      <Text variant="body" tone="muted">
        Des fiches courtes pour avancer, et les bons liens officiels pour tes démarches.
      </Text>

      <View style={styles.group}>
        <Text variant="heading">Fiches pratiques</Text>
        {TOOL_SHEETS.map((sheet) => (
          <SheetCard key={sheet.id} sheet={sheet} />
        ))}
      </View>

      <InterviewChecklist />

      <Practice />

      <View style={styles.group}>
        <Text variant="heading">Démarches et aides</Text>
        {OFFICIAL_LINK_GROUPS.map((group) => (
          <Card key={group.id} padded={false}>
            <Text eyebrow style={styles.groupTitle}>
              {group.title}
            </Text>
            {group.links.map((link, index) => (
              <View key={link.id}>
                {index > 0 ? <Divider inset={16} /> : null}
                <LinkRow link={link} />
              </View>
            ))}
          </Card>
        ))}
        <Text variant="meta">{OFFICIAL_LINKS_NOTICE}</Text>
      </View>

      <SupportCard />
    </Screen>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 2 },
  group: { gap: space[3] },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', gap: space[3], padding: space[4], minHeight: MIN_TOUCH },
  sheetIcon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  sheetBody: { paddingHorizontal: space[4], paddingBottom: space[4], gap: space[4] },
  section: { gap: space[2] },
  point: { flexDirection: 'row', gap: space[2] },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  groupTitle: { paddingHorizontal: space[4], paddingTop: space[4] },
  link: { flexDirection: 'row', alignItems: 'center', gap: space[3], paddingHorizontal: space[4], paddingVertical: space[3], minHeight: MIN_TOUCH + 8 },
})
