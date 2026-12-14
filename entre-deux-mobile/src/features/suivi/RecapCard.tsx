/**
 * « Mon récap » : choix de la période, partage du récap en texte (feuille de partage d'iOS,
 * `Share.share`) ou export CSV (fichier du cache partagé avec expo-sharing, puis effacé).
 * « Pratique pour faire le point avec ton conseiller » : ce n'est pas une preuve officielle.
 */
import FileSpreadsheet from 'lucide-react-native/icons/file-spreadsheet'
import Share2 from 'lucide-react-native/icons/share-2'
import { useMemo, useState } from 'react'
import { Share, StyleSheet, View } from 'react-native'
import { space } from '@/theme'
import { Button, Card, SegmentedControl, Text, useToast } from '@/ui'
import { shareCsvFile } from './exportFiles'
import { RECAP_PERIODS, recapApplications, recapCsv, recapFileName, recapSummary, recapText, summaryLine, type RecapPeriod } from './recap'
import type { Application } from './store'

export function RecapCard({ applications, now }: { applications: readonly Application[]; now: Date }) {
  const toast = useToast()
  const [period, setPeriod] = useState<RecapPeriod>('this_month')
  const [exporting, setExporting] = useState(false)
  const items = useMemo(() => recapApplications(applications, period, now), [applications, period, now])
  const empty = items.length === 0

  const shareText = async () => {
    try {
      await Share.share({ message: recapText(applications, period, now), title: 'Mon récap' })
    } catch {
      toast.show({ message: 'Partage impossible ici. Réessaie depuis l’appli iPhone.', tone: 'danger' })
    }
  }

  const exportCsv = async () => {
    if (exporting) return
    setExporting(true)
    try {
      const outcome = await shareCsvFile(recapFileName(period, now), recapCsv(applications, period, now), 'Mon récap (CSV)')
      if (outcome === 'unavailable') toast.show({ message: 'L’export CSV fonctionne sur l’appli iPhone.', tone: 'info' })
      if (outcome === 'failed') toast.show({ message: 'Export impossible pour le moment. Réessaie dans un instant.', tone: 'danger' })
    } finally {
      setExporting(false)
    }
  }

  return (
    <Card testID="suivi-recap">
      <Text variant="heading">Mon récap</Text>
      <Text variant="meta">Pratique pour faire le point avec ton conseiller.</Text>
      <SegmentedControl<RecapPeriod> accessibilityLabel="Période du récap" options={RECAP_PERIODS} value={period} onChange={setPeriod} testID="recap-period" />
      <Text variant="bodyStrong" accessibilityLiveRegion="polite" testID="recap-summary">
        {empty ? 'Rien de noté sur cette période pour l’instant.' : summaryLine(recapSummary(items))}
      </Text>
      <View style={styles.actions}>
        <Button label="Partager le récap" icon={Share2} onPress={() => void shareText()} disabled={empty} block testID="recap-share" />
        <Button
          label="Exporter en CSV"
          icon={FileSpreadsheet}
          variant="secondary"
          onPress={() => void exportCsv()}
          loading={exporting}
          loadingLabel="Préparation du fichier…"
          disabled={empty}
          block
          accessibilityHint="Crée un fichier pour un tableur, puis ouvre la feuille de partage."
          testID="recap-csv"
        />
      </View>
      <Text variant="micro" tone="muted">
        Entreprise, poste, contrat, dates, statut, relances et entretiens. Tes notes et tes liens n’y sont pas. C’est toi qui choisis à qui l’envoyer.
      </Text>
    </Card>
  )
}

const styles = StyleSheet.create({
  actions: { gap: space[2] },
})
