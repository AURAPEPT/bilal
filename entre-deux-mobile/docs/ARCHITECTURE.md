# Entre-Deux iPhone — architecture

Appli iOS du réseau social Entre-Deux, construite avec Expo (React Native). Elle utilise **le même
projet Supabase que le site** (`../entre-deux-app`) : mêmes comptes, mêmes données, mêmes règles de
sécurité en base (RLS). Le site reste la référence fonctionnelle : en cas de doute sur un comportement,
lire le code du site.

Document du coordinateur. Les agents le suivent ; s'ils doivent s'en écarter, ils l'écrivent dans
leur rapport, avec la raison.

## 1. Périmètre de la v1

Inclus (parité avec l'espace membre du site) :
- Connexion : Apple (natif), Google (natif), code reçu par e-mail. Inscription : pseudo, nom, attestation
  d'âge (15 ans et plus), acceptation des CGU et de la politique de confidentialité (deux cases distinctes,
  jamais pré-cochées : `docs/CONFORMITE.md` du site, décision D1).
- Fil (catégories Astuce, Discut', Sortie, Moral), post avec texte et jusqu'à 4 photos ou 1 vidéo,
  commentaires, « j'aime », profil public, suppression de ses contenus.
- Taff : offres (intérim, CDD, CDI, alternance, saisonnier), publication, « ça m'intéresse ».
- Messages privés et groupes de discussion, en temps réel, avec photo.
- Amis (demandes, liste), blocage et liste des comptes bloqués.
- Groupes (communautés) : liste, rejoindre, créer, gérer les membres.
- Notifications dans l'appli, en temps réel.
- Signaler un contenu ou un compte, bloquer, page « Modération » du membre (décisions qui le visent).
- Paramètres : profil, avatar, thème, export des données, suppression du compte, liens légaux, contact.

Hors v1, assumé et écrit dans le rapport final :
- **Notifications push** : il faut une clé APNs, une table de jetons et un envoi côté serveur. Prévu en v2.
- **Back-office de modération** (`/admin`) : reste sur le site.
- **Liens universels** (`https://…` qui ouvrent l'appli) : il faut un fichier
  `apple-app-site-association` sur le domaine définitif. Schéma `entredeux://` seulement en v1.
- Android : le code est en React Native, mais ni la configuration ni les tests ne visent Android.

## 2. Pile technique

| Besoin | Choix | Note |
|---|---|---|
| Cadre | Expo SDK 58 (`expo` 58.1, React Native 0.88, React 19.3), TypeScript strict | Versions posées par `npx expo install` (jamais à la main) ; `npx expo-doctor` sans erreur |
| Navigation | Expo Router (fichiers dans `app/`), routes typées | `experiments.typedRoutes` ; garde par `Stack.Protected` |
| Onglets | `NativeTabs` (`expo-router/native-tabs`) : barre système, SF Symbols, Poster `prominent` | Web seulement : `app/(tabs)/_layout.web.tsx` (barre JS `expo-router/js-tabs`), voir § 6 |
| En-têtes | Pile native par onglet, grands titres, boutons de barre `Stack.Toolbar` | Pas de fond ni de flou forcés : la barre système (verre sur iOS 26+) |
| Données | `@supabase/supabase-js` v2 + `@tanstack/react-query` v5 | Pagination par curseur avec `useInfiniteQuery` |
| Session | Modèle « LargeSecureStore » de la doc Supabase | Clé AES-256 dans `expo-secure-store`, session chiffrée en **AES-GCM** (`expo-crypto`, au lieu d'`aes-js` en CTR dans l'exemple Supabase : contenu authentifié, une dépendance de moins) dans AsyncStorage ; `localStorage` sur le web |
| Apple | `expo-apple-authentication` + `signInWithIdToken({ provider: 'apple', token, nonce })` | Nonce brut à Supabase, haché (SHA-256, `expo-crypto`) à Apple |
| Google | `@react-native-google-signin/google-signin` + `signInWithIdToken({ provider: 'google' })` | Nécessite un build de développement (pas Expo Go) |
| E-mail | `signInWithOtp({ email })` puis `verifyOtp({ email, token, type: 'email' })` | Le modèle d'e-mail doit contenir `{{ .Token }}` (agent API-MOBILE) |
| Images | `expo-image`, `expo-image-picker`, `expo-image-manipulator` | Redimensionner avant envoi (2048 px max) |
| Vidéo | `expo-video` | Lecture ; pas de transcodage (50 Mo max, comme le site) |
| Polices | `@expo-google-fonts/bricolage-grotesque`, `@expo-google-fonts/figtree` | Embarquées dans l'appli |
| Icônes | `lucide-react-native` (comme `lucide-react` sur le site) + `react-native-svg` ; SF Symbols (`expo-symbols`) dans la barre d'onglets et les en-têtes | |
| Verre | `expo-glass-effect` via `GlassSurface` (`src/ui`) | Éléments flottants seulement, repli opaque (§ 6) |
| Contrôles natifs | Alertes (`Alert`), menus d'actions (`ActionSheetIOS`), `Switch`, `@react-native-segmented-control/segmented-control`, feuilles `formSheet` à détentes | Exposés par `src/ui` (`confirm`, `useActionSheet`, `Switch`, `SegmentedControl`) |
| Rappels | `expo-notifications`, **locaux** seulement | Plugin avec `enableRemoteNotifications: false` (pas de droit APNs) ; autorisation demandée au premier rappel |
| Retours | `expo-haptics` (vibrations légères), `expo-clipboard` (copier un lien), `expo-sharing` (partager un **fichier**) | Partager une adresse : `Share.share` de React Native (feuille de partage native). Le plugin `expo-sharing` (extension de partage entrante) n'est pas activé |
| Validation | `zod` (même version majeure que le site) | |
| Tests | `jest-expo` + `@testing-library/react-native` ; export web + Playwright pour les parcours | |
| Build | EAS Build et EAS Submit (dans le cloud : pas besoin de Mac) | `eas.json` : `development`, `preview`, `production`, image `sdk-58` (Xcode 27.1), cible iOS 16.4 ; `docs/SETUP.md` |

## 3. Arborescence

```
entre-deux-mobile/
  app/                           Expo Router (un commentaire « Propriétaire : AGENT » en tête des écrans)
    _layout.tsx                  polices, thème, QueryClient, AuthProvider, pastilles, toasts, garde (Stack.Protected)
    index.tsx                    aiguillage selon la garde (connexion, inscription, Fil, erreur)
    (auth)/connexion.tsx         Apple, Google, e-mail
    (auth)/code.tsx              saisie du code à 6 chiffres
    bienvenue.tsx                inscription (photo, nom, pseudo, situation, âge, CGU)
    (tabs)/_layout.tsx           NativeTabs : Fil, Taff, Poster (prominent), Messages, Groupes
    (tabs)/_layout.web.tsx       web seulement : barre d'onglets JS en bas
    (tabs)/<onglet>/_layout.tsx  pile native de l'onglet (grand titre), via TabStack
    (tabs)/<onglet>/index.tsx    écran racine de l'onglet (Poster = formulaire de création)
    mon-espace.tsx               feuille ouverte par l'avatar de l'en-tête
    post/[id].tsx, u/[username].tsx, signaler.tsx
    taff/[id].tsx, taff/nouveau.tsx
    messages/[id].tsx, groupes/[slug].tsx, groupes/nouveau.tsx
    notifications.tsx, amis.tsx, moderation.tsx
    parametres/                  index, profil, compte, bloques, a-propos
    +not-found.tsx
  src/
    theme/                       tokens des deux thèmes, ThemeProvider, polices, réglages d'accessibilité, contraste
    ui/                          kit de composants (index.ts unique)
    lib/
      supabase.ts                client unique (LargeSecureStore, autoRefresh lié à AppState)
      secure-storage.ts          session chiffrée (AES-GCM, clé dans le trousseau)
      auth/                      AuthProvider/useAuth, gate, apple, google, otp, nonce, profile
      api.ts                     client de /api/v1 (docs/API_V1.md du site), jeton Bearer, 1 nouvel essai sur 401
      media.ts                   choix, compression, envoi dans Storage, vérification par /api/v1/media/verify
      query.ts                   QueryClient, queryKeys
      badges.tsx                 useBadges() (compteurs fournis par features/notifications)
      env.ts, links.ts, avatar.ts, activity.ts
    shared/                      copie générée de modules isomorphes du site (ne pas modifier à la main)
    features/
      coquille/                  registre des routes, en-têtes, écrans d'attente et d'erreur (socle)
      compte/                    connexion et inscription (socle)
      notifications/             useBadgeCounts (MOBILE-SOCIAL)
      …                          un dossier par domaine, créé par l'agent propriétaire
  assets/                        icônes clair/sombre/teinté, écran de lancement (npm run icons)
  scripts/                       sync-shared, prebuild-check, web-local (export web sur la pile locale), make-icons
  __tests__/                     configuration de l'appli, manifeste de confidentialité
  docs/                          ARCHITECTURE.md, FONCTIONNALITES.md, SETUP.md, TESTING.md (APP_STORE.md : QA)
```

**Code partagé avec le site.** `scripts/sync-shared.mjs` copie dans `src/shared/` des fichiers du site
qui n'importent ni Next, ni `server-only`, ni `@/…` (ou dont les imports sont réécrits par le script) :
`database.types.ts`, `errors.ts` (`humanizeError`), les libellés (catégories, contrats, statuts de
modération) et les limites (longueurs maximales, nombre de médias). Chaque fichier copié commence par
un en-tête « Généré par scripts/sync-shared.mjs ». Si un fichier du site n'est pas isomorphe, on n'y
touche pas : on recopie la donnée utile dans `src/features/…` avec un commentaire qui cite la source.

**Routes.** `src/features/coquille/routes.ts` déclare chaque écran membre avec son agent
propriétaire et sa présentation (feuille, modale). `Stack.Protected` n'ajoute que les routes
déclarées : une route oubliée serait accessible sans connexion. Un test compare le registre aux
fichiers de `app/`. Pour un nouvel écran : créer le fichier **et** l'ajouter au registre (à
demander au socle dans le rapport).

## 4. Sécurité

- Aucune clé secrète dans l'appli. Seules l'URL Supabase et la clé `anon` (publique, la RLS protège
  les données) sont embarquées. Tout ce qui demande `service_role` passe par `/api/v1`.
- Session stockée chiffrée (clé dans le trousseau iOS). Jamais de jeton dans les journaux.
- `detectSessionInUrl: false`. Rafraîchissement automatique arrêté en arrière-plan
  (`AppState` → `startAutoRefresh` / `stopAutoRefresh`, recommandation de la doc Supabase).
- HTTPS obligatoire en production (ATS d'iOS) ; `http://localhost` seulement en développement.
- Fichiers : envoyés dans `{uid}/{uuid}.ext`, vérifiés par `/api/v1/media/verify` avant d'être
  rattachés. La base refuse un fichier non vérifié (`docs/API_V1.md`, §5).
- Liens externes (offres, sites) : ouverts dans le navigateur intégré (`expo-web-browser`),
  `https://` uniquement.
- Contenu des membres affiché en texte brut (pas de HTML, pas de Markdown interprété).

## 5. Règles de l'App Store visées

Vérifiées dans les App Review Guidelines d'Apple (developer.apple.com/app-store/review/guidelines) :

| Règle | Exigence | Réponse dans l'appli |
|---|---|---|
| 1.2 | Contenu créé par les membres : filtre du contenu choquant, signalement avec réponse rapide, blocage des membres abusifs, contact publié | Filtre en base (`content_filtered`), « Signaler » sur chaque contenu et profil, « Bloquer », contact dans Paramètres |
| 5.1.1(v) | Suppression du compte depuis l'appli | Paramètres > Compte > Supprimer (`/api/v1/account/delete`) |
| 4.8 | Une option de connexion respectueuse de la vie privée si une connexion tierce est proposée | « Se connecter avec Apple » |
| 4.2 | Pas un simple site emballé | Écrans natifs, pas de WebView pour l'espace membre |
| 2.1 | Compte de démonstration pour la revue | Procédure dans `docs/APP_STORE.md` |
| 2.3.6 | Questionnaire d'âge rempli honnêtement | Réponses proposées dans `docs/APP_STORE.md` (contenu des membres, messagerie) |

## 6. Design

Mêmes tokens que le site (`../entre-deux-app/src/app/globals.css`, `docs/DESIGN.md`) : nuit indigo
(sombre, par défaut) et papier crème (clair), corail `#ff5a46` pour l'action principale, stickers,
avatars « squircle », Bricolage Grotesque pour les titres, Figtree pour le texte.

- Thème : « Auto » (réglage de l'iPhone), « Sombre » ou « Clair », choix gardé dans AsyncStorage.
- Accessibilité : `accessibilityRole` et `accessibilityLabel` sur chaque contrôle, cibles de 44 points
  au moins, texte qui suit la taille choisie dans iOS (Dynamic Type, plafonnée pour ne pas casser la
  mise en page), contrastes du site (AA), animations coupées si « Réduire les animations » est actif.
- Textes en français, tutoiement, ton du site. Dates relatives avec `Intl.RelativeTimeFormat('fr')`.
- Contraste : le corail `#ff5a46` sur le fond crème fait 2,89:1 (moins de 3) : il sert de fond
  (texte `accentInk` dessus) ; icônes et textes « corail » utilisent `accentText`.

### iOS 26 et 27 : Liquid Glass

Choix de l'équipe (pas une consigne d'Apple citée) : **verre pour la navigation et les
contrôles, surfaces pleines pour le contenu.**

- Barre d'onglets : `NativeTabs`, donc la barre système (verre sur iOS 26+), icônes SF Symbols
  (`<NativeTabs.Trigger.Icon sf={…} md={…} />`), pastille de Messages, réduction au défilement.
  Pas de `backgroundColor` ni de `blurEffect` imposés.
- Poster : vrai onglet `prominent` (un seul). D'après la doc d'Expo, l'option « has an effect on
  iOS 27 and later » ; avant, c'est un onglet normal. Son écran est le formulaire de création :
  après publication, il se vide et renvoie au Fil.
- En-têtes : pile native par onglet, grands titres sur les écrans racines, cloche et avatar en
  boutons de barre (`Stack.Toolbar`). Quand le verre est disponible, l'en-tête garde l'apparence
  système (polices et couleurs du système) ; sinon il prend les polices et l'encre d'Entre-Deux.
- `GlassSurface` (`src/ui`) : verre (`GlassView`) pour les éléments **flottants** seulement
  (toasts, barre de saisie des messages, boutons flottants), jamais pour les cartes. Repli opaque
  du thème si `isLiquidGlassAvailable()` ou `isGlassEffectAPIAvailable()` est faux (iOS < 26, web),
  si « Réduire la transparence » est actif (`AccessibilityInfo.isReduceTransparencyEnabled()`) ou
  si « Augmenter le contraste » est actif.
- Règle de lisibilité : aucun texte important sur du verre sans vérification aux deux extrêmes
  (fond très clair, fond très sombre) et dans les deux thèmes. `purpose="text"` teinte fortement
  le verre ; la vérification reste à faire sur iPhone (`docs/TESTING.md` § 4).
- Feuilles natives (`formSheet`, détentes, poignée) pour Mon espace et Signaler, alertes et menus
  d'actions du système, `Switch` et `SegmentedControl` natifs.
- `UIDesignRequiresCompatibility` : non utilisé (son sort avec Xcode 27 n'est pas vérifié).
- Build : Xcode 26 ou plus est exigé par Apple depuis le 28 avril 2026 ; EAS `sdk-58` compile avec
  Xcode 27.1 ; cycle de vie par scènes vérifié par `npm run prebuild:check` ; cible minimale
  iOS 16.4 (projet généré par Expo SDK 58). Détails et sources : `docs/SETUP.md` § 5.
- Icône : trois PNG (clair, sombre, teinté). Un dossier `.icon` d'Icon Composer pourra les
  remplacer (`docs/SETUP.md` § 9) ; le dépôt n'en contient pas.

### Web (cible de test)

`NativeTabs` n'a pas de barre système sur le web (doc d'Expo : « there is no standard system tab
bar on web ») et sa barre flottante recouvre l'en-tête sur un écran étroit. `_layout.web.tsx`
remplace la mise en page des onglets **sur le web seulement** par la barre JS d'Expo Router ; le
rendu iOS n'en dépend pas. L'export web sert aux captures et aux parcours Playwright
(`docs/TESTING.md` § 3), pas aux membres.

## 7. Variables d'environnement

| Variable | Rôle |
|---|---|
| `EXPO_PUBLIC_SUPABASE_URL` | URL du projet Supabase |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | Clé publique `anon` |
| `EXPO_PUBLIC_SITE_URL` | Adresse du site : API `/api/v1` et pages légales |
| `EXPO_PUBLIC_CONTACT_EMAIL` | Adresse de contact affichée dans Paramètres (règle 1.2) |
| `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` | Identifiant client OAuth Google pour iOS |
| `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` | Identifiant client OAuth Google « web » (audience du jeton vérifié par Supabase) |
| `APP_BUNDLE_ID` | Identifiant de l'appli (`fr.entredeux.app` par défaut, à remplacer par celui de l'éditeur) |

`.env.example` documente tout ; aucun `.env` n'est commité. Une variable manquante donne un écran
d'erreur clair au démarrage, jamais un plantage muet.

## 8. Tests

- `npm run typecheck`, `npm run lint`, `npm test` (jest-expo).
- `npx expo-doctor`, `npx expo export -p ios`, `npx expo export -p web`,
  `npx expo prebuild -p ios --no-install` (vérifie la configuration native sans Mac).
- Parcours : export web servi en local, contre la pile Supabase locale du site et `next start`
  (pour `/api/v1`). Le serveur statique de test relaie `/api/v1/*` vers le site pour rester sur la
  même origine (pas de CORS). Les fonctions natives (Apple, Google, trousseau) ne sont pas testables
  ici : la connexion de test passe par le code e-mail (boîte SMTP locale du site, port 54324).
- Ce qui reste à tester sur un vrai iPhone est listé dans `docs/TESTING.md` de l'appli.
- Mise en œuvre : `npm run web:local:export`, `npm run web:local:serve` (port 8081, relais
  `/auth/v1`, `/rest/v1`, `/storage/v1`, `/api/v1`) et `npm run web:local:code <adresse>` ;
  `npm run prebuild:check` pour le projet iOS. Procédure complète : `docs/TESTING.md`.

## 9. Répartition des agents

| Agent | Dossier | Fait |
|---|---|---|
| API-MOBILE | `entre-deux-app` | `/api/v1`, migration `20261206000800_mobile_api.sql` (médias vérifiés, filtre de contenu), modèle d'e-mail avec code, tests, docs |
| MOBILE-SOCLE | `entre-deux-mobile` | Projet Expo, config, thème, kit UI, client Supabase, connexion, inscription, onglets, `api.ts`, `media.ts`, `sync-shared`, registre des routes |
| MOBILE-FIL | `entre-deux-mobile/src/features/{fil,profil,signalement}` + écrans liés | Fil, filtres, recherche, posts, commentaires, j'aime, profils, signaler, bloquer, Poster |
| MOBILE-TAFF | `entre-deux-mobile/src/features/{taff,suivi,outils}` + `app/(tabs)/taff`, `app/taff/…` | Onglet Taff : Offres, Mon suivi, Outils (`docs/FONCTIONNALITES.md`) |
| MOBILE-SOCIAL | `entre-deux-mobile/src/features/{messages,amis,groupes,notifications,parametres,moderation}` + écrans liés | Messages temps réel, amis, groupes, notifications, Mon espace, paramètres, page modération |
| QA | les deux | Vérifications du §8, revue de sécurité, `docs/APP_STORE.md` |

Le propriétaire de chaque écran est écrit en tête du fichier et dans
`src/features/coquille/routes.ts` ; la répartition de référence est `docs/FONCTIONNALITES.md` § 6.

Règles pour tous : ne pas commiter (le coordinateur commite), ne pas modifier les fichiers d'un autre
agent (le demander dans le rapport), ne jamais lancer `playwright install`, tests contre `127.0.0.1`
seulement, aucun secret dans le dépôt.
