// Propriétaire : MOBILE-FIL
/**
 * Signaler un contenu ou un compte : feuille native à hauteur réglable (détentes 75 % et plein
 * écran, voir src/features/coquille/routes.ts). Ouverte par `useReportAction()`
 * (src/features/signalement/actions.ts).
 *
 * Paramètres : `type` (post | comment | message | profile | offer | community), `id` (uuid),
 * `label` facultatif (« le post de Lina »).
 */
import { useLocalSearchParams, useRouter } from 'expo-router'
import Flag from 'lucide-react-native/icons/flag'
import { isUuid } from '@/features/posts/api'
import { isReportTargetType } from '@/features/signalement/reasons'
import { ReportForm } from '@/features/signalement/ReportForm'
import { EmptyState, Screen } from '@/ui'

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value
}

export default function Report() {
  const router = useRouter()
  const params = useLocalSearchParams<{ type?: string; id?: string; label?: string }>()
  const type = first(params.type)
  const id = first(params.id)
  const label = first(params.label)
  const close = () => {
    if (router.canGoBack()) router.back()
    else router.replace('/fil')
  }

  if (!isReportTargetType(type) || !isUuid(id)) {
    return (
      <Screen title="Signaler" largeTitle={false}>
        <EmptyState
          icon={Flag}
          title="Rien à signaler ici"
          message="Ce contenu n’existe pas (ou plus). Ferme cette fenêtre et réessaie depuis le contenu concerné."
          action={{ label: 'Fermer', onPress: close, variant: 'secondary' }}
        />
      </Screen>
    )
  }

  return (
    <Screen title="Signaler" largeTitle={false} testID="screen-signaler">
      <ReportForm targetType={type} targetId={id} targetLabel={label} onClose={close} />
    </Screen>
  )
}
