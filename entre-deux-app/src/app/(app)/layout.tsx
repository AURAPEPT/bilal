import { Suspense, type ReactNode } from 'react'
import { RealtimeMessagesBadge } from '@/components/messages/realtime-badge'
import { RealtimeNotificationsBadge } from '@/components/notifications/realtime-badge'
import { AppShell } from '@/components/shell'
import { SkeletonPost } from '@/components/ui'
import { requireUser } from '@/lib/auth'
import { avatarUrl } from '@/lib/media/avatar'
import { createClient } from '@/lib/supabase/server'

/*
 * Espace connecté : garde d'authentification + coquille (AppShell).
 *
 * - Non connecté → /connexion (requireUser).
 * - Onboarding pas terminé → pas de coquille : seule /bienvenue doit s'afficher, et
 *   les autres pages y renvoient d'elles-mêmes via requireProfile(). On n'appelle pas
 *   requireProfile() ici : sur /bienvenue (qui est dans ce groupe), ce serait une boucle.
 * - Chaque page doit quand même appeler requireProfile() (ou requireUser()) : un layout
 *   n'est pas re-rendu à chaque navigation et ne protège pas les Server Actions.
 * - cacheComponents : la lecture des cookies se fait sous <Suspense>.
 */

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<ShellFallback />}>
      <AuthenticatedShell>{children}</AuthenticatedShell>
    </Suspense>
  )
}

function ShellFallback() {
  return (
    <AppShell viewer={null}>
      <div className="mx-auto w-full max-w-feed px-4 pt-6 md:px-6" aria-busy="true">
        <p className="sr-only" role="status">
          Chargement…
        </p>
        <div className="flex flex-col gap-4">
          <SkeletonPost />
          <SkeletonPost />
        </div>
      </div>
    </AppShell>
  )
}

/** Plafond de lignes lues pour compter les conversations non lues (pastille « 99+ » au-delà). */
const UNREAD_SCAN_LIMIT = 100

async function AuthenticatedShell({ children }: { children: ReactNode }) {
  const user = await requireUser()
  const supabase = await createClient()

  const [profileResult, notificationsResult, membershipsResult, moderatorResult] = await Promise.all([
    supabase.from('profiles').select('username, display_name, avatar_path, onboarded_at').eq('id', user.id).maybeSingle(),
    supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', user.id).is('read_at', null),
    supabase
      .from('conversation_members')
      .select('last_read_at, conversations!inner(last_message_at)')
      .eq('user_id', user.id)
      .not('conversations.last_message_at', 'is', null)
      .limit(UNREAD_SCAN_LIMIT),
    supabase.rpc('is_moderator'),
  ])

  const profile = profileResult.data
  if (!profile || profile.onboarded_at === null) {
    // Onboarding (/bienvenue) : plein écran, sans navigation.
    return (
      <main id="contenu" tabIndex={-1} className="min-h-dvh outline-none">
        {children}
      </main>
    )
  }

  // Pastilles : une erreur de lecture ne doit jamais casser la coquille (0 par défaut).
  const unreadNotifications = notificationsResult.count ?? 0
  const unreadMessages = (membershipsResult.data ?? []).filter((row) => {
    const lastMessageAt = row.conversations?.last_message_at
    if (!lastMessageAt) return false
    return row.last_read_at === null || new Date(lastMessageAt) > new Date(row.last_read_at)
  }).length

  return (
    <AppShell
      viewer={{
        username: profile.username,
        displayName: profile.display_name,
        avatarUrl: avatarUrl(profile.avatar_path),
      }}
      unreadNotifications={unreadNotifications}
      unreadMessages={unreadMessages}
      // Simple raccourci d'affichage : /admin revérifie is_moderator() côté serveur.
      isModerator={moderatorResult.data === true}
    >
      {/* Pastilles notifications et messages en temps réel (ne rendent rien ; sous le contexte useShellBadges). */}
      <RealtimeNotificationsBadge userId={user.id} />
      <RealtimeMessagesBadge userId={user.id} />
      {children}
    </AppShell>
  )
}
