// Propriétaire : MOBILE-SOCIAL
/**
 * Modération (lecture seule, comme /moderation du site) : suspension en cours, décisions qui
 * concernent le membre (motifs, fondement, référence, demande de réexamen par e-mail), voies de
 * recours, et suivi de ses signalements.
 */
import Ban from 'lucide-react-native/icons/ban'
import Flag from 'lucide-react-native/icons/flag'
import Scale from 'lucide-react-native/icons/scale'
import { useState, type ReactNode } from 'react'
import { RefreshControl, StyleSheet, View } from 'react-native'
import {
  ARCOM_COMPLAINT_URL,
  describeSuspensionEnd,
  formatDateTimeFr,
  isPermanentSuspension,
  useMyModeration,
  type MemberDecision,
  type MemberReport,
} from '@/features/moderation/api'
import { REPORT_REASONS } from '@/features/signalement/reasons'
import { useAuth } from '@/lib/auth'
import { envResult } from '@/lib/env'
import { openContactEmail, openExternal } from '@/lib/links'
import { humanizeError } from '@/shared/errors'
import { MEMBER_ACTION_LABELS, REPORT_STATUS_LABELS, TARGET_LABELS, shortReference, type ModerationActionType, type ReportReason, type ReportStatus } from '@/shared/moderation/labels'
import { radii, space, useTheme } from '@/theme'
import { Badge, Button, Card, EmptyState, Screen, Skeleton, Text, type BadgeTone } from '@/ui'

const ACTION_TONES: Record<ModerationActionType, BadgeTone> = {
  content_removed: 'danger',
  account_suspended: 'danger',
  warning: 'warning',
  suspension_lifted: 'success',
  report_dismissed: 'neutral',
}
const STATUS_TONES: Record<ReportStatus, BadgeTone> = { open: 'warning', actioned: 'success', dismissed: 'neutral' }

const reasonLabel = (reason: ReportReason): string => REPORT_REASONS[reason]?.label ?? reason

function Field({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.field}>
      <Text variant="meta" tone="muted">
        {label}
      </Text>
      <Text variant="meta" tone="ink" selectable>
        {value}
      </Text>
    </View>
  )
}

function DecisionItem({ decision, hasContact }: { decision: MemberDecision; hasContact: boolean }) {
  const { colors } = useTheme()
  const reference = shortReference(decision.id)
  const restrictive = decision.action !== 'suspension_lifted'
  return (
    <Card style={styles.card} testID={`decision-${decision.id}`}>
      <View style={styles.headerRow}>
        <Badge label={MEMBER_ACTION_LABELS[decision.action]} tone={ACTION_TONES[decision.action]} variant="solid" />
        <Text variant="bodyStrong" accessibilityRole="header">
          {TARGET_LABELS[decision.targetType]} · {formatDateTimeFr(decision.createdAt)}
        </Text>
      </View>
      <Field label="Référence" value={reference} />
      {decision.action === 'account_suspended' && decision.suspendedUntil ? <Field label="Suspension" value={describeSuspensionEnd(decision.suspendedUntil)} /> : null}
      {restrictive ? (
        <>
          <Field label="Catégorie" value={reasonLabel(decision.reasonCategory)} />
          <Field label="Fondement" value={`${decision.groundType === 'illegal' ? 'Contenu illicite' : 'Règles d’Entre-Deux'} — ${decision.groundReference}`} />
        </>
      ) : null}
      <Field label="Outil automatisé" value={decision.automated ? 'oui' : 'non : décision prise par une personne'} />
      <View style={[styles.statement, { backgroundColor: colors.surface2 }]}>
        <Text variant="meta" tone="ink">
          Exposé des motifs
        </Text>
        <Text selectable>{decision.statement}</Text>
      </View>
      {restrictive ? (
        <>
          <Text variant="meta" tone="ink">
            Tu n’es pas d’accord ? Demande un réexamen en indiquant la référence {reference}, dans les 6 mois.
          </Text>
          {hasContact ? (
            <Button
              label="Demander un réexamen"
              variant="secondary"
              size="sm"
              onPress={() => void openContactEmail(`Demande de réexamen — décision ${reference}`)}
              accessibilityHint="Ouvre un e-mail avec la référence de la décision."
            />
          ) : null}
        </>
      ) : null}
    </Card>
  )
}

function ReportItem({ report }: { report: MemberReport }) {
  return (
    <Card style={styles.card} testID={`report-${report.id}`}>
      <View style={styles.headerRow}>
        <Badge label={REPORT_STATUS_LABELS[report.status]} tone={STATUS_TONES[report.status]} />
        <Text variant="bodyStrong" accessibilityRole="header">
          {TARGET_LABELS[report.targetType]} · {reasonLabel(report.reason)}
        </Text>
      </View>
      <Text variant="meta">
        Envoyé le {formatDateTimeFr(report.createdAt)}
        {report.resolvedAt ? ` · traité le ${formatDateTimeFr(report.resolvedAt)}` : ''}
      </Text>
      {report.excerpt ? (
        <Text variant="meta" tone="ink" numberOfLines={2}>
          « {report.excerpt} »
        </Text>
      ) : null}
      <Text variant="meta" tone="ink">
        {report.status === 'actioned'
          ? 'Une mesure a été prise sur ce contenu. Merci pour ton signalement.'
          : report.status === 'dismissed'
            ? (report.resolutionNote ?? 'Après examen, aucune mesure n’a été prise.')
            : 'Une personne de l’équipe de modération va l’examiner.'}
      </Text>
    </Card>
  )
}

function ReexamHelp({ contactEmail }: { contactEmail: string | null }) {
  return (
    <Card variant="flat" style={styles.card}>
      <Text variant="bodyStrong" accessibilityRole="header">
        Contester une décision
      </Text>
      <Text variant="meta" tone="ink">
        • Réexamen gratuit, par une autre lecture humaine, pendant 6 mois après la décision : écris-nous
        {contactEmail ? ` à ${contactEmail}` : ''} avec la référence de la décision et tes explications.
      </Text>
      <Text variant="meta" tone="ink">
        • Tu peux aussi saisir le tribunal compétent, à tout moment.
      </Text>
      <Text variant="meta" tone="ink">
        • Si tu estimes qu’Entre-Deux ne respecte pas le règlement sur les services numériques, tu peux déposer une plainte auprès de l’Arcom.
      </Text>
      <Button label="Plainte auprès de l’Arcom" variant="ghost" size="sm" onPress={() => void openExternal(ARCOM_COMPLAINT_URL)} accessibilityHint="S’ouvre dans le navigateur." />
    </Card>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text variant="heading">{title}</Text>
      {children}
    </View>
  )
}

export default function Moderation() {
  const { colors } = useTheme()
  const { profile, isSuspended } = useAuth()
  const query = useMyModeration()
  const [pulling, setPulling] = useState(false)
  const contactEmail = envResult.ok ? envResult.env.contactEmail : null
  const until = isSuspended ? (profile?.suspended_until ?? null) : null

  const onRefresh = async () => {
    setPulling(true)
    await query.refetch()
    setPulling(false)
  }

  return (
    <Screen contentStyle={styles.content} refreshControl={<RefreshControl refreshing={pulling} onRefresh={() => void onRefresh()} />} testID="moderation">
      <Text tone="muted">Les décisions de modération qui te concernent et le suivi de tes signalements.</Text>

      {until ? (
        <View accessibilityRole="alert" style={[styles.banner, { backgroundColor: colors.dangerSoft, borderColor: colors.danger }]}>
          <Ban color={colors.danger} size={20} aria-hidden />
          <View style={styles.bannerTexts}>
            <Text variant="bodyStrong">
              {isPermanentSuspension(until) ? 'Ton compte est suspendu définitivement.' : `Ton compte est suspendu ${describeSuspensionEnd(until)}.`}
            </Text>
            <Text variant="meta" tone="ink">
              Tu peux toujours te connecter, lire les décisions ci-dessous, télécharger tes données ou supprimer ton compte, mais plus
              publier, commenter ni écrire. Le motif figure dans la décision.
            </Text>
          </View>
        </View>
      ) : null}

      {query.isPending ? (
        <View style={styles.section} accessible accessibilityLabel="Chargement">
          <Skeleton width="100%" height={140} radius={radii.card} />
          <Skeleton width="100%" height={140} radius={radii.card} />
        </View>
      ) : query.isError ? (
        <EmptyState
          icon={Scale}
          title="Cette page n’a pas pu s’afficher"
          message={humanizeError(query.error)}
          action={{ label: 'Réessayer', onPress: () => void query.refetch() }}
        />
      ) : (
        <>
          <Section title="Décisions qui te concernent">
            {query.data.decisions.length === 0 ? (
              <EmptyState icon={Scale} title="Aucune décision" message="Aucune mesure n’a été prise sur ton compte ou tes contenus." />
            ) : (
              query.data.decisions.map((decision) => <DecisionItem key={decision.id} decision={decision} hasContact={contactEmail !== null} />)
            )}
            {query.data.decisionsTruncated ? <Text variant="meta">Seules les 50 décisions les plus récentes sont affichées.</Text> : null}
            <ReexamHelp contactEmail={contactEmail} />
          </Section>

          <Section title="Mes signalements">
            {query.data.reports.length === 0 ? (
              <EmptyState
                icon={Flag}
                title="Aucun signalement"
                message="Quand tu signales un contenu, tu suis ici son traitement. La personne signalée ne sait jamais qui l’a signalée."
              />
            ) : (
              query.data.reports.map((report) => <ReportItem key={report.id} report={report} />)
            )}
            {query.data.reportsTruncated ? <Text variant="meta">Seuls les 50 signalements les plus récents sont affichés.</Text> : null}
          </Section>
        </>
      )}
    </Screen>
  )
}

const styles = StyleSheet.create({
  content: { gap: space[6], paddingBottom: space[10] },
  section: { gap: space[3] },
  card: { gap: space[2] },
  headerRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space[2] },
  field: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  statement: { borderRadius: radii.field, padding: space[3], gap: space[1], marginTop: space[1] },
  banner: { flexDirection: 'row', gap: space[3], borderWidth: 2, borderRadius: radii.card, padding: space[4] },
  bannerTexts: { flex: 1, gap: space[1] },
})
