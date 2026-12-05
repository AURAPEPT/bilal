# Passation COMPTES (connexion, onboarding, profils, amis, notifications, paramètres)

État : terminé ; `npx tsc --noEmit` et `npx eslint --max-warnings 0` propres. **Non testé dans un navigateur** (phase 3).

## Routes
- `/connexion` : Google, Apple, lien par e-mail (réponse identique que l'adresse ait un compte ou non) ; `?error=`, `?next=`.
- `GET /auth/callback` : `code` (PKCE) ou `token_hash` + `type` ; → `/bienvenue?next=` si profil non terminé, sinon `next` (`safeNextPath`, pas de redirection ouverte).
- `POST /auth/deconnexion` : contrôle d'origine (Origin, sinon Sec-Fetch-Site ou Referer), session fermée, cookies effacés en secours, 303 vers `/` ; GET → 405.
- `/bienvenue` (hors coquille, `requireUser`) : D1 — deux cases distinctes non pré-cochées (âge `MIN_SIGNUP_AGE`, CGU + confidentialité), revalidées par zod ; aucune date de naissance.
- `/u/[username]` (404 identique si inexistant, non onboardé ou blocage), `/amis` (`?onglet=demandes|envoyees|trouver`, `&q=`), `/notifications` (ouvrir = tout marquer lu), `/parametres` + `GET /parametres/export` (JSON en pièce jointe, `no-store`).

## API
- `src/lib/profiles/types.ts` : `ProfileSummary` (contrat), `FriendRequestView`, `MemberSearchResult`, `BlockedMember`, `MEMBER_SEARCH_LIMIT`, `PROFILE_STATUS_LABELS`, `USERNAME_PATTERN`.
- `src/lib/profiles/queries.ts` (server-only) : `getProfileByUsername`, `getFriendshipState`, `listFriends`, `getFriendshipDetails`, `listFriendRequests`, `searchMembers(q)` (deux `.ilike()` échappés, aucune saisie dans `.or()`), `listBlockedMembers`.
- `src/lib/profiles/notifications.ts` : `getNotifications(cursor?)`. `validation.ts` : `onboardingSchema`, `profileSettingsSchema`. `auth-redirect.ts` : `safeNextPath`. `session-cookies.ts` : `clearSupabaseCookies`.
- Actions : `auth.ts` (`signInWithProvider`, `requestMagicLink`), `profile.ts` (`completeOnboarding`, `updateProfile`), `friends.ts` (`sendFriendRequest`, `cancelFriendRequest`, `removeFriend`, `respondToFriendRequest`, `unblockUser`), `notifications.ts` (`markAllNotificationsRead`, `loadMoreNotifications`), `settings.ts` (`deleteAccount(confirmation)`). Bloquer : `blockAuthor` de FIL (implémentation unique).
- Composants : `FriendPicker` (contrat), `RealtimeNotificationsBadge` (monté dans `src/app/(app)/layout.tsx`), `useNotificationInserts`, `useFriendAction`, `useOpenConversation`.

## Sécurité
Zod + revérification de session dans chaque action ; avatar vérifié par `verifyUploadedMedia('avatars', …, 'image')`, ancien fichier supprimé s'il est dans le dossier de l'utilisateur ; client admin seulement dans `deleteAccount` (pseudo retapé ; fichiers `{uid}/` des 3 buckets, puis `auth.admin.deleteUser`) ; pas de `dangerouslySetInnerHTML`, pas de `'use cache'`.

## Configuration à faire par l'éditeur (Supabase, production)
- Auth → URL Configuration : `site_url` = URL du site ; Redirect URLs : `${SITE_URL}/auth/callback`.
- Activer les fournisseurs Google et Apple (identifiants OAuth à créer chez eux).
- Gabarit d'e-mail du lien magique : `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=email` (sinon le lien ne fonctionne que sur l'appareil qui l'a demandé).

## Limites connues
- Liste « Membres bloqués » sans nom (la RLS cache le profil bloqué) → RPC `my_blocked_members()` demandée à BACKEND.
- Après suppression du compte, le client appelle `POST /auth/deconnexion` puis revient à `/`. Si `deleteUser` échoue après l'effacement des fichiers, l'erreur s'affiche et l'on peut réessayer.
- Photo envoyée mais jamais enregistrée : purgée par le nettoyage des fichiers orphelins (BACKEND B3).
- Pseudos proposés non réservés (doublon 23505 rattrapé avec deux variantes).
