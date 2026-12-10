# Phase écrans : règles communes aux agents FIL, TAFF et SOCIAL

À lire avant de coder, avec `docs/ARCHITECTURE.md`, `docs/FONCTIONNALITES.md` et `src/ui/index.ts`.
Le site (`../entre-deux-app`) est la référence fonctionnelle : requêtes, règles et textes. Lis ses
pages, ses actions (`src/lib/actions/*`) et ses requêtes (`src/lib/*/queries.ts`) avant de refaire une
fonctionnalité.

## 1. Qui possède quoi

| Agent | Routes (`app/`) | Code (`src/features/`) |
|---|---|---|
| FIL | `(tabs)/fil/*`, `(tabs)/poster/*`, `post/[id]`, `u/[username]`, `signaler` | `fil/`, `posts/`, `profil/`, `signalement/`, `recherche/` |
| TAFF | `(tabs)/taff/*`, `taff/[id]`, `taff/nouveau` | `taff/`, `suivi/`, `outils/` |
| SOCIAL | `(tabs)/messages/*`, `messages/[id]`, `(tabs)/groupes/*`, `groupes/*`, `amis`, `notifications`, `mon-espace`, `parametres/*`, `moderation` | `messages/`, `amis/`, `groupes/`, `notifications/`, `parametres/`, `moderation/` |

- Ne modifie pas un fichier d'un autre agent, ni `src/ui`, `src/lib`, `src/shared`, `app/_layout.tsx`,
  `app/(tabs)/_layout*.tsx`, `package.json`, `app.config.ts`.
- Si tu as besoin d'une modification ailleurs, fais au plus simple chez toi et note la demande dans ton rapport.
- **Nouvelle route** : crée le fichier ET ajoute-le dans `src/features/coquille/routes.ts` (le test
  des routes l'exige). Ce fichier est partagé : n'ajoute que tes lignes, sans réorganiser.
- **Clés de requête** : utilise `queryKeys` de `src/lib/query.ts` comme racines, et définis tes
  sous-clés dans ton dossier (par exemple `src/features/fil/keys.ts`).
- **Aucune installation de paquet** (`npm install` en parallèle casse `node_modules`). Les modules
  prévus sont déjà là : expo-notifications, expo-haptics, expo-clipboard, expo-sharing, expo-image,
  expo-video, expo-image-picker, expo-web-browser. Partage de lien : `Share.share` de React Native.

## 2. Contrats entre agents

Celui qui fournit l'écrit **en premier**, même dans une version simple, puis l'enrichit. Celui qui
consomme attend quelques minutes et réessaie si le fichier n'existe pas encore.

| Fourni par | Contrat | Utilisé par |
|---|---|---|
| FIL | `src/features/posts/PostList.tsx` : `<PostList scope={{ kind: 'feed', category? } \| { kind: 'community', communityId } \| { kind: 'author', authorId }} header?={ReactNode} />` (liste paginée, tirer pour rafraîchir, cartes de post) | SOCIAL (page d'un groupe) |
| FIL | `src/features/signalement/actions.ts` : `useReportAction()` renvoie `report(target: { type: 'post' \| 'comment' \| 'message' \| 'profile' \| 'offer' \| 'community', id: string })`, qui ouvre l'écran `/signaler` ; `useBlockAction()` renvoie `block(userId, displayName)`, avec confirmation et invalidation des requêtes | TAFF, SOCIAL |
| FIL | La route `/poster` accepte les paramètres facultatifs `category` (`tip` \| `discut` \| `sortie` \| `moral`), `body` (texte prérempli) et `communityId` | TAFF (« Partager un tip » après une embauche), SOCIAL (publier dans un groupe) |
| SOCIAL | `src/features/notifications/useBadgeCounts.ts` alimente `useBadges()` | coquille |
| SOCIAL | `src/features/messages/startConversation.ts` : `useStartConversation()` renvoie `start(userId)`, qui ouvre ou crée la conversation privée puis navigue vers `/messages/[id]` | FIL (bouton « Message » du profil) |
| TAFF | rien d'exporté | — |

## 3. Règles de code

- TypeScript strict, aucun `any`. Données typées avec `Database` (`src/shared/database.types.ts`).
- Données : TanStack Query, `useInfiniteQuery` pour les listes, avec pagination par curseur comme le site.
  Mises à jour optimistes pour « j'aime » et « ça m'intéresse ».
- Erreurs : `humanizeError()` de `src/shared/errors.ts`, affichées par `useToast()` ou dans le formulaire.
  `content_filtered` et `invalid_media` ont leurs messages ; ne les réécris pas.
- Lecture des profils : jamais `select('*')` sur `profiles` (colonnes réservées refusées). Ton propre
  profil : `useAuth().profile`.
- Médias : `uploadMedia()` de `src/lib/media.ts`, puis l'insertion avec les mêmes chemins. Affichage
  des médias privés : URL signées, comme le site.
- Temps réel : seules `messages` et `notifications` sont publiées (voir `src/lib/messages/realtime.ts`
  du site). La pile locale ne fournit pas Realtime : code-le proprement, et garde un rafraîchissement
  au retour au premier plan et en tirant pour rafraîchir.
- Natif d'abord : `useActionSheet` et `confirm` du kit, menus à l'appui long, `expo-haptics` (léger,
  jamais en boucle), `Share.share`. Le verre (`GlassSurface`) seulement pour les éléments flottants.
- Accessibilité : rôle, libellé et état sur chaque contrôle, cibles de 44 points, Dynamic Type.
- Textes en français, au tutoiement, dans le ton du site : chaleureux, jamais culpabilisant.
  Dates relatives `Intl.RelativeTimeFormat('fr')`.
- Contenu des membres en texte brut. Liens externes en `https://` uniquement, ouverts par `openExternal`.

## 4. Vérifications avant de rendre la main

- `npm run typecheck`, `npm run lint` et `npx jest` : tout vert. Ajoute des tests pour ta logique pure
  (formatage, réducteurs, validation, stockage local) et au moins un test de composant par écran principal.
- **Ne lance pas** `expo export`, `expo prebuild` ni le serveur web local : QA s'en charge, et les
  exports en parallèle se gênent.
- Pas de commit : le coordinateur commite.

## 5. Rapport (en français, concis)

Écrans faits, contrats fournis ou consommés, demandes de modification hors de ton périmètre,
résultats exacts des commandes, ce qui reste à vérifier sur un iPhone.
