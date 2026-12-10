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
| Cadre | Expo SDK 58, React Native, TypeScript strict | Versions posées par `npx expo install` (jamais à la main) |
| Navigation | Expo Router (fichiers dans `app/`), routes typées | `experiments.typedRoutes` |
| Données | `@supabase/supabase-js` v2 + `@tanstack/react-query` v5 | Pagination par curseur avec `useInfiniteQuery` |
| Session | Modèle « LargeSecureStore » de la doc Supabase | Clé AES dans `expo-secure-store`, session chiffrée dans AsyncStorage ; `localStorage` sur le web |
| Apple | `expo-apple-authentication` + `signInWithIdToken({ provider: 'apple', token, nonce })` | Nonce brut à Supabase, haché (SHA-256, `expo-crypto`) à Apple |
| Google | `@react-native-google-signin/google-signin` + `signInWithIdToken({ provider: 'google' })` | Nécessite un build de développement (pas Expo Go) |
| E-mail | `signInWithOtp({ email })` puis `verifyOtp({ email, token, type: 'email' })` | Le modèle d'e-mail doit contenir `{{ .Token }}` (agent API-MOBILE) |
| Images | `expo-image`, `expo-image-picker`, `expo-image-manipulator` | Redimensionner avant envoi (2048 px max) |
| Vidéo | `expo-video` | Lecture ; pas de transcodage (50 Mo max, comme le site) |
| Polices | `@expo-google-fonts/bricolage-grotesque`, `@expo-google-fonts/figtree` | Embarquées dans l'appli |
| Icônes | `lucide-react-native` (comme `lucide-react` sur le site) + `react-native-svg` | |
| Validation | `zod` (même version majeure que le site) | |
| Tests | `jest-expo` + `@testing-library/react-native` ; export web + Playwright pour les parcours | |
| Build | EAS Build et EAS Submit (dans le cloud : pas besoin de Mac) | `eas.json` : `development`, `preview`, `production` |

## 3. Arborescence

```
entre-deux-mobile/
  app/                         Expo Router
    _layout.tsx                polices, thème, QueryClient, AuthProvider, garde de session
    (auth)/connexion.tsx       Apple, Google, e-mail
    (auth)/code.tsx            saisie du code à 6 chiffres
    bienvenue.tsx              inscription (pseudo, nom, âge, CGU)
    (tabs)/_layout.tsx         onglets : Fil, Taff, Poster (modale), Messages, Groupes
    (tabs)/fil.tsx, taff.tsx, messages.tsx, groupes.tsx
    poster.tsx                 modale de création de post
    post/[id].tsx, u/[username].tsx, taff/[id].tsx, taff/nouveau.tsx
    messages/[id].tsx, groupes/[slug].tsx, groupes/nouveau.tsx
    notifications.tsx, amis.tsx, moderation.tsx, signaler.tsx
    parametres/…               profil, compte, bloqués, à propos
  src/
    theme/                     tokens (couleurs des deux thèmes, rayons, ombres, typo), ThemeProvider
    ui/                        kit de composants (index.ts unique)
    lib/
      supabase.ts              client unique (LargeSecureStore, autoRefresh lié à AppState)
      auth/                    AuthProvider, apple.ts, google.ts, otp.ts, nonce
      api.ts                   client de /api/v1 (docs/API_V1.md du site), jeton Bearer, 1 nouvel essai sur 401
      media.ts                 choix, compression, envoi dans Storage, vérification par /api/v1/media/verify
      query.ts                 QueryClient, clés de requête
      env.ts                   lecture et contrôle des variables EXPO_PUBLIC_*
    shared/                    copie générée de modules isomorphes du site (ne pas modifier à la main)
    features/                  fil/, taff/, messages/, amis/, groupes/, notifications/, parametres/, moderation/
  assets/                      icône, écran de lancement
  scripts/sync-shared.mjs      copie les modules partagés depuis ../entre-deux-app
  e2e/                         parcours Playwright sur l'export web
  docs/                        ARCHITECTURE.md, SETUP.md, APP_STORE.md, TESTING.md
```

**Code partagé avec le site.** `scripts/sync-shared.mjs` copie dans `src/shared/` des fichiers du site
qui n'importent ni Next, ni `server-only`, ni `@/…` (ou dont les imports sont réécrits par le script) :
`database.types.ts`, `errors.ts` (`humanizeError`), les libellés (catégories, contrats, statuts de
modération) et les limites (longueurs maximales, nombre de médias). Chaque fichier copié commence par
un en-tête « Généré par scripts/sync-shared.mjs ». Si un fichier du site n'est pas isomorphe, on n'y
touche pas : on recopie la donnée utile dans `src/features/…` avec un commentaire qui cite la source.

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

## 9. Répartition des agents

| Agent | Dossier | Fait |
|---|---|---|
| API-MOBILE | `entre-deux-app` | `/api/v1`, migration `20261206000800_mobile_api.sql` (médias vérifiés, filtre de contenu), modèle d'e-mail avec code, tests, docs |
| MOBILE-SOCLE | `entre-deux-mobile` | Projet Expo, config, thème, kit UI, client Supabase, connexion, inscription, onglets, `api.ts`, `media.ts`, `sync-shared` |
| MOBILE-FIL | `entre-deux-mobile/src/features/{fil,taff,profil,signalement}` + écrans liés | Fil, posts, commentaires, j'aime, offres, profils, signaler, bloquer |
| MOBILE-SOCIAL | `entre-deux-mobile/src/features/{messages,amis,groupes,notifications,parametres,moderation}` + écrans liés | Messages temps réel, amis, groupes, notifications, paramètres, page modération |
| QA | les deux | Vérifications du §8, revue de sécurité, `docs/APP_STORE.md` |

Règles pour tous : ne pas commiter (le coordinateur commite), ne pas modifier les fichiers d'un autre
agent (le demander dans le rapport), ne jamais lancer `playwright install`, tests contre `127.0.0.1`
seulement, aucun secret dans le dépôt.
