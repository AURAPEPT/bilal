/**
 * Registre des écrans de l'espace membre poussés sur la pile RACINE (au-dessus des onglets).
 *
 * app/_layout.tsx les déclare tous dans `<Stack.Protected guard={gate === 'app'}>` : un écran
 * absent de cette liste serait ajouté automatiquement par Expo Router SANS protection. Le test
 * src/features/coquille/__tests__/routes.test.ts compare cette liste aux fichiers de app/ :
 * ajouter un écran = créer le fichier ET l'ajouter ici.
 *
 * Choix de navigation (docs/ARCHITECTURE.md §3) : chaque onglet n'a que son écran racine ;
 * tout écran de détail est poussé sur la pile racine. Un même écran (un post, un profil) s'ouvre
 * ainsi depuis n'importe quel onglet avec la même adresse, et la barre d'onglets ne gêne pas
 * les écrans avec une barre de saisie en bas (conversation).
 */
import type { NativeStackNavigationOptions } from 'expo-router'

/** Agents propriétaires (docs/FONCTIONNALITES.md §6). */
export type ScreenOwner = 'MOBILE-SOCLE' | 'MOBILE-FIL' | 'MOBILE-TAFF' | 'MOBILE-SOCIAL'

export type MemberRoute = {
  /** Nom de la route Expo Router (chemin du fichier dans app/, sans extension). */
  name: string
  owner: ScreenOwner
  options: NativeStackNavigationOptions
}

/** Feuille native réglable (iOS) : moitié, puis plein écran. */
const sheet = (title: string, detents: number[] = [0.6, 1]): NativeStackNavigationOptions => ({
  title,
  presentation: 'formSheet',
  sheetAllowedDetents: detents,
  sheetGrabberVisible: true,
  sheetCornerRadius: 28,
})

/** Formulaire de création : feuille « page » d'iOS, fermée par un bouton ou un glissement. */
const form = (title: string): NativeStackNavigationOptions => ({ title, presentation: 'modal' })

export const MEMBER_ROUTES: readonly MemberRoute[] = [
  { name: '(tabs)', owner: 'MOBILE-SOCLE', options: { headerShown: false, title: 'Entre-Deux' } },
  { name: 'mon-espace', owner: 'MOBILE-SOCIAL', options: sheet('Mon espace') },

  { name: 'post/[id]', owner: 'MOBILE-FIL', options: { title: 'Post' } },
  { name: 'u/[username]', owner: 'MOBILE-FIL', options: { title: 'Profil' } },
  { name: 'signaler', owner: 'MOBILE-FIL', options: sheet('Signaler', [0.75, 1]) },
  // « Qui peut m'aider ? » (Coups de pouce, v1.1 : COMMU).
  { name: 'entraide', owner: 'MOBILE-FIL', options: { title: 'Qui peut m’aider ?' } },

  { name: 'taff/[id]', owner: 'MOBILE-TAFF', options: { title: 'Offre' } },
  { name: 'taff/nouveau', owner: 'MOBILE-TAFF', options: form('Publier une offre') },
  { name: 'taff/candidature', owner: 'MOBILE-TAFF', options: form('Candidature') },
  { name: 'taff/preparer', owner: 'MOBILE-TAFF', options: sheet('Prépare ton entretien', [0.75, 1]) },

  { name: 'messages/[id]', owner: 'MOBILE-SOCIAL', options: { title: 'Conversation' } },
  { name: 'messages/nouveau', owner: 'MOBILE-SOCIAL', options: form('Nouveau message') },
  { name: 'messages/infos', owner: 'MOBILE-SOCIAL', options: sheet('Infos du groupe', [0.75, 1]) },
  { name: 'groupes/[slug]', owner: 'MOBILE-SOCIAL', options: { title: 'Groupe' } },
  { name: 'groupes/nouveau', owner: 'MOBILE-SOCIAL', options: form('Créer un groupe') },
  { name: 'groupes/membres', owner: 'MOBILE-SOCIAL', options: { title: 'Membres' } },
  { name: 'groupes/a-propos', owner: 'MOBILE-SOCIAL', options: { title: 'À propos du groupe' } },
  { name: 'notifications', owner: 'MOBILE-SOCIAL', options: { title: 'Notifications' } },
  { name: 'amis', owner: 'MOBILE-SOCIAL', options: { title: 'Amis' } },
  { name: 'moderation', owner: 'MOBILE-SOCIAL', options: { title: 'Modération' } },
  { name: 'parametres/index', owner: 'MOBILE-SOCIAL', options: { title: 'Paramètres' } },
  { name: 'parametres/profil', owner: 'MOBILE-SOCIAL', options: { title: 'Mon profil' } },
  { name: 'parametres/compte', owner: 'MOBILE-SOCIAL', options: { title: 'Mon compte' } },
  { name: 'parametres/bloques', owner: 'MOBILE-SOCIAL', options: { title: 'Comptes bloqués' } },
  { name: 'parametres/a-propos', owner: 'MOBILE-SOCIAL', options: { title: 'À propos' } },
]

/** Onglets (app/(tabs)/<nom>/), dans l'ordre de la barre. */
export const TAB_NAMES = ['fil', 'taff', 'poster', 'messages', 'groupes'] as const
export type TabName = (typeof TAB_NAMES)[number]
