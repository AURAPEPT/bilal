// Propriétaire : MOBILE-FIL
/**
 * Poster (onglet `prominent`) : CET écran est le formulaire de création de post.
 *
 * Paramètres facultatifs (contrat ECRANS §2) : `category` (tip | discut | sortie | moral),
 * `body` (texte prérempli), `communityId` (publier dans un groupe).
 *   router.navigate({ pathname: '/poster', params: { category: 'tip', body: 'Embauché·e !' } })
 *
 * Après publication : formulaire vidé, paramètres effacés, `queryKeys.feed.all` invalidé, toast,
 * puis retour au Fil (ou au groupe si le post y a été publié). Après le tout premier post du
 * compte : demande d'avis App Store (v1.1, `maybeAskForReview('first_post')`, règles de CROISSANCE).
 * Garde <TabHeaderActions /> (cloche + Mon espace) et le premier enfant défilant (Screen).
 */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { TabHeaderActions } from '@/features/coquille/TabHeaderActions'
import { isUuid } from '@/features/posts/api'
import { isPostCategory } from '@/features/posts/categories'
import { askReviewAfterFirstPost } from '@/features/posts/composer/firstPost'
import { PostComposer } from '@/features/posts/composer/PostComposer'
import { SuspensionNotice } from '@/features/posts/SuspensionNotice'
import { useAuth } from '@/lib/auth'
import { queryKeys } from '@/lib/query'
import { supabase } from '@/lib/supabase'
import { Screen, useToast } from '@/ui'

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value
}

/** Nom et adresse du groupe ciblé (lecture RLS : groupe visible). */
function useCommunity(communityId: string | null) {
  return useQuery({
    queryKey: [...queryKeys.communities.all, 'by-id', communityId ?? ''],
    queryFn: async () => {
      const { data, error } = await supabase.from('communities').select('id, slug, name').eq('id', communityId ?? '').maybeSingle()
      if (error) throw error
      return data
    },
    enabled: communityId !== null,
    staleTime: 5 * 60_000,
  })
}

export default function PosterTab() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const toast = useToast()
  const { user, profile, isSuspended } = useAuth()
  const params = useLocalSearchParams<{ category?: string; body?: string; communityId?: string }>()

  const rawCategory = first(params.category)
  const category = isPostCategory(rawCategory) ? rawCategory : undefined
  const body = first(params.body)
  const rawCommunity = first(params.communityId)
  const communityId = isUuid(rawCommunity) ? rawCommunity : null
  const community = useCommunity(communityId)

  const onPublished = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.feed.all })
    const target = community.data
    router.setParams({ category: undefined, body: undefined, communityId: undefined })
    if (communityId && target) {
      toast.show({ message: `Post publié dans ${target.name}`, tone: 'success' })
      router.navigate({ pathname: '/groupes/[slug]', params: { slug: target.slug } })
    } else {
      toast.show({ message: 'Post publié', tone: 'success' })
      router.navigate('/fil')
    }
    if (user) void askReviewAfterFirstPost(user.id)
  }

  return (
    <>
      <TabHeaderActions />
      <Screen testID="screen-poster">
        {isSuspended && profile?.suspended_until ? <SuspensionNotice until={profile.suspended_until} /> : null}
        <PostComposer
          // Nouveaux paramètres (bouton « Partager un tip », publier dans un groupe…) : formulaire prérempli à neuf.
          key={`${category ?? ''}|${body ?? ''}|${communityId ?? ''}`}
          initialCategory={category}
          initialBody={body}
          communityId={communityId}
          communityName={community.data?.name ?? null}
          onPublished={onPublished}
          disabled={isSuspended}
        />
      </Screen>
    </>
  )
}
