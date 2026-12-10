// Propriétaire : MOBILE-SOCIAL
/**
 * Nouvelle conversation (feuille « page » d'iOS), comme new-conversation-sheets.tsx et
 * group-sheets.tsx du site. Paramètre `mode` :
 * - `message` : choisir un·e ami·e → conversation privée (`get_or_create_dm`) ;
 * - `groupe` : nom facultatif + 2 à 49 ami·es → `create_group_chat` ;
 * - `ajout` (+ `id`) : ajouter des ami·es à un groupe existant → `add_group_chat_members`.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import * as Haptics from 'expo-haptics'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import Search from 'lucide-react-native/icons/search'
import Smile from 'lucide-react-native/icons/smile'
import X from 'lucide-react-native/icons/x'
import { useCallback, useMemo, useState } from 'react'
import { FlatList, StyleSheet, View, type ListRenderItem } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useFriends } from '@/features/amis/api'
import { addGroupMembers, createGroupChat, fetchConversation } from '@/features/messages/api'
import { normalizeSearch } from '@/features/messages/format'
import { messageKeys } from '@/features/messages/keys'
import { isUuid } from '@/features/messages/realtime'
import { getOrCreateDirectConversation } from '@/features/messages/startConversation'
import { HeaderActions } from '@/features/messages/ui/HeaderActions'
import { FriendRow } from '@/features/messages/ui/FriendRow'
import { useAuth } from '@/lib/auth'
import { queryKeys } from '@/lib/query'
import { LIMITS } from '@/shared/config/policy'
import { humanizeError } from '@/shared/errors'
import { GROUP_CHAT_MAX_MEMBERS, GROUP_CHAT_MAX_OTHERS, GROUP_CHAT_MIN_OTHERS } from '@/shared/messages/types'
import type { ProfileSummary } from '@/shared/profiles/types'
import { space, useTheme } from '@/theme'
import { Button, Divider, EmptyState, Skeleton, Text, TextField, useToast } from '@/ui'

type Mode = 'message' | 'groupe' | 'ajout'

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value
}

const TITLES: Record<Mode, string> = { message: 'Nouveau message', groupe: 'Nouveau groupe', ajout: 'Ajouter des membres' }

export default function NewConversation() {
  const params = useLocalSearchParams<{ mode?: string; id?: string }>()
  const rawMode = first(params.mode)
  const mode: Mode = rawMode === 'groupe' || rawMode === 'ajout' ? rawMode : 'message'
  const conversationId = first(params.id)
  const router = useRouter()
  const toast = useToast()
  const queryClient = useQueryClient()
  const insets = useSafeAreaInsets()
  const { colors } = useTheme()
  const { user, isSuspended } = useAuth()
  const userId = user?.id ?? ''
  const friends = useFriends()
  const [query, setQuery] = useState('')
  const [title, setTitle] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const conversation = useQuery({
    queryKey: messageKeys.detail(conversationId ?? ''),
    queryFn: () => fetchConversation(conversationId ?? '', userId),
    enabled: mode === 'ajout' && isUuid(conversationId) && Boolean(userId),
  })

  const memberIds = useMemo(() => new Set(conversation.data?.members.map((m) => m.user_id) ?? []), [conversation.data])
  const remaining = mode === 'ajout' ? Math.max(0, GROUP_CHAT_MAX_MEMBERS - memberIds.size) : GROUP_CHAT_MAX_OTHERS
  const candidates = useMemo(() => (friends.data ?? []).filter((f) => !memberIds.has(f.id)), [friends.data, memberIds])
  const visible = useMemo(() => {
    const needle = normalizeSearch(query)
    if (!needle) return candidates
    return candidates.filter((f) => normalizeSearch(f.display_name).includes(needle) || normalizeSearch(f.username).includes(needle))
  }, [candidates, query])

  const close = useCallback(() => {
    if (router.canGoBack()) router.back()
    else router.replace('/messages')
  }, [router])

  const openConversation = useCallback(
    (id: string) => {
      close()
      router.push({ pathname: '/messages/[id]', params: { id } })
    },
    [close, router],
  )

  const startDirect = useCallback(
    async (friend: ProfileSummary) => {
      if (busyId) return
      setBusyId(friend.id)
      const result = await getOrCreateDirectConversation(friend.id, userId)
      setBusyId(null)
      if (!result.ok) {
        toast.show({ message: result.error, tone: 'danger' })
        return
      }
      void queryClient.invalidateQueries({ queryKey: messageKeys.inbox() })
      openConversation(result.conversationId)
    },
    [busyId, openConversation, queryClient, toast, userId],
  )

  const toggle = useCallback(
    (friend: ProfileSummary) => {
      setError(null)
      setSelected((current) => {
        if (current.includes(friend.id)) return current.filter((id) => id !== friend.id)
        if (current.length >= remaining) {
          setError(mode === 'ajout' ? `Tu peux ajouter ${remaining} personne${remaining > 1 ? 's' : ''} au plus.` : `${GROUP_CHAT_MAX_OTHERS} ami·es au plus.`)
          return current
        }
        return [...current, friend.id]
      })
    },
    [mode, remaining],
  )

  const submit = useCallback(async () => {
    if (submitting) return
    if (mode === 'groupe' && selected.length < GROUP_CHAT_MIN_OTHERS) {
      setError(`Choisis au moins ${GROUP_CHAT_MIN_OTHERS} ami·es pour créer un groupe.`)
      return
    }
    if (mode === 'ajout' && selected.length === 0) {
      setError('Choisis au moins une personne à ajouter.')
      return
    }
    setSubmitting(true)
    try {
      if (mode === 'groupe') {
        const result = await createGroupChat({ title, memberIds: selected }, userId)
        if (!result.ok) {
          setError(result.error)
          return
        }
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined)
        void queryClient.invalidateQueries({ queryKey: messageKeys.inbox() })
        openConversation(result.data)
        return
      }
      if (mode === 'ajout' && conversationId) {
        const result = await addGroupMembers(conversationId, selected, userId)
        if (!result.ok) {
          setError(result.error)
          return
        }
        const n = result.data
        toast.show({ message: n > 1 ? `${n} personnes ajoutées au groupe` : 'Personne ajoutée au groupe', tone: 'success' })
        void queryClient.invalidateQueries({ queryKey: queryKeys.conversations.all })
        close()
      }
    } catch (cause) {
      setError(humanizeError(cause))
    } finally {
      setSubmitting(false)
    }
  }, [close, conversationId, mode, openConversation, queryClient, selected, submitting, title, toast, userId])

  const renderItem = useCallback<ListRenderItem<ProfileSummary>>(
    ({ item }) =>
      mode === 'message' ? (
        <FriendRow friend={item} onPress={startDirect} busy={busyId === item.id} disabled={busyId !== null && busyId !== item.id} hint="Ouvre la conversation." />
      ) : (
        <FriendRow friend={item} onPress={toggle} checked={selected.includes(item.id)} />
      ),
    [busyId, mode, selected, startDirect, toggle],
  )

  const loading = friends.isPending || (mode === 'ajout' && conversation.isPending)
  const loadError = friends.isError ? friends.error : mode === 'ajout' && conversation.isError ? conversation.error : null

  const intro =
    mode === 'message'
      ? 'Choisis à qui écrire : les messages privés se font entre ami·es.'
      : mode === 'groupe'
        ? `Une discussion à plusieurs, avec ${GROUP_CHAT_MIN_OTHERS} à ${GROUP_CHAT_MAX_OTHERS} de tes ami·es.`
        : remaining > 0
          ? `Tu peux encore ajouter ${remaining} personne${remaining > 1 ? 's' : ''} parmi tes ami·es. Elles verront tout l’historique du groupe.`
          : 'Le groupe est complet (50 membres).'

  const header = (
    <View style={styles.header}>
      <Text variant="meta">{intro}</Text>
      {mode === 'groupe' ? (
        <TextField
          label="Nom du groupe"
          optional
          hint="Ex. Prépa entretiens. Sans nom, on affiche les prénoms des membres."
          value={title}
          onChangeText={setTitle}
          maxLength={LIMITS.groupChatTitle}
          placeholder="Prépa entretiens"
          showCount
        />
      ) : null}
      {candidates.length > 0 ? (
        <TextField
          label="Chercher un·e ami·e"
          icon={Search}
          value={query}
          onChangeText={setQuery}
          placeholder="Nom ou pseudo"
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
        />
      ) : null}
      {error ? (
        <Text tone="danger" variant="bodyStrong" accessibilityRole="alert" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  )

  let empty = null
  if (loading)
    empty = (
      <View style={styles.header} accessible accessibilityLabel="Chargement de tes ami·es">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} height={44} />
        ))}
      </View>
    )
  else if (loadError)
    empty = <EmptyState title="Tes ami·es n’ont pas pu s’afficher" message={humanizeError(loadError)} action={{ label: 'Réessayer', onPress: () => void friends.refetch() }} />
  else if (mode === 'ajout' && remaining === 0) empty = null
  else if (candidates.length === 0)
    empty = (
      <EmptyState
        icon={Smile}
        title={(friends.data?.length ?? 0) === 0 ? 'Ajoute des amis pour discuter' : 'Tous tes ami·es sont déjà là'}
        message={
          (friends.data?.length ?? 0) === 0
            ? 'Les messages privés et les groupes se font entre ami·es. Trouve des gens de ta ville ou de ton secteur.'
            : 'Ajoute de nouveaux ami·es pour les inviter dans ce groupe.'
        }
        action={{
          label: 'Trouver des gens',
          variant: 'secondary',
          onPress: () => {
            close()
            router.push('/amis')
          },
        }}
      />
    )
  else if (query) empty = <EmptyState icon={Search} title={`Aucun résultat pour « ${query.trim()} »`} message="Vérifie l’orthographe ou essaie un autre mot." />

  const showSubmit = mode !== 'message' && candidates.length > 0 && remaining > 0 && !loading
  const submitLabel = mode === 'groupe' ? 'Créer le groupe' : 'Ajouter au groupe'

  return (
    <>
      <Stack.Screen options={{ title: TITLES[mode] }} />
      <HeaderActions placement="left" actions={[{ key: 'fermer', label: 'Fermer', sf: 'xmark', icon: X, onPress: close }]} />
      <FlatList
        style={{ backgroundColor: colors.bg }}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
        data={loading || loadError ? [] : visible}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        ItemSeparatorComponent={Divider}
        ListHeaderComponent={isSuspended ? <Text style={styles.header}>Ton compte est suspendu : tu ne peux pas lancer de conversation pour l’instant.</Text> : header}
        ListEmptyComponent={empty ?? undefined}
        testID="nouveau-liste"
      />
      {showSubmit ? (
        <View style={[styles.bar, { borderTopColor: colors.line, backgroundColor: colors.bg, paddingBottom: insets.bottom + space[3] }]}>
          <Button
            label={selected.length > 0 ? `${submitLabel} (${selected.length})` : submitLabel}
            onPress={() => void submit()}
            loading={submitting}
            loadingLabel={mode === 'groupe' ? 'Création…' : 'Ajout…'}
            disabled={isSuspended}
            block
            testID="nouveau-valider"
          />
        </View>
      ) : null}
    </>
  )
}

const styles = StyleSheet.create({
  header: { padding: space[4], gap: space[4] },
  bar: { paddingHorizontal: space[4], paddingTop: space[3], borderTopWidth: StyleSheet.hairlineWidth },
})
