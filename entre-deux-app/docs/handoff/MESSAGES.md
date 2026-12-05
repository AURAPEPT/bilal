# Passation MESSAGES (messagerie privée, discussions de groupe, communautés)

État : terminé ; `npx tsc --noEmit` et `npx eslint` propres. **Non testé dans un navigateur** (phase 3).

## Routes
`/messages` (liste ; deux colonnes sur grand écran), `/messages/[id]` (immersif sur mobile, `notFound()` si non membre), `/groupes` (« Mes groupes », « Découvrir » publics, `?q=`), `/groupes/nouveau`, `/groupes/[slug]` (fil avec `PostComposer`/`PostList`), `/groupes/[slug]/membres`, `/groupes/[slug]/a-propos` ; groupe privé non membre : en-tête + demande d'adhésion. Titres d'onglet génériques (pas de nom de personne dans l'historique).

## Actions
`messages.ts` : `startDirectMessage` (contrat), `createGroupChat`, `addGroupMembers`, `leaveConversation`, `blockConversationPartner`, `markConversationRead → { unread }`, `getUnreadConversationsCount`, `loadConversations`, `sendMessage({ conversationId, body, mediaPath? })` (photo : chemin `${uid}/…` + `verifyUploadedMedia('message-media', …, 'image')`), `deleteMessage`, `loadOlderMessages`, `loadNewerMessages`. `communities.ts` : `createCommunity`, `joinCommunity`, `leaveCommunity`, `approveMember`, `removeMember`, `setMemberRole`, `updateCommunity`, `deleteCommunity`, `loadCommunityMembers`. Écriture sans effet (RLS) détectée par `.select()`. Aucune promesse de chiffrement de bout en bout.

## Temps réel
Canaux `inbox:<uid>` et `conversation:<id>` (sujet unique par abonnement), rattrapage au premier abonnement, bandeau « Connexion instable » + relecture périodique (15 s / 45 s) et réabonnement progressif ; envoi optimiste en file avec « Réessayer » ; pastille `RealtimeMessagesBadge` montée dans `src/app/(app)/layout.tsx`.

## Limites connues
1. Suppression faite pendant une coupure du temps réel : visible au rechargement.
2. Liste : 500 conversations max ; pastilles : 100 max.
3. Supprimer un message efface sa photo du stockage, même si le message a été signalé (preuve perdue pour la modération) → à revoir en phase 3 (laisser la purge quotidienne, qui épargne les fichiers cités dans un signalement).
4. Pas d'accusés de lecture, d'indicateur de saisie, de renommage de groupe ni d'exclusion d'un membre de discussion de groupe.
5. « Masquer la conversation » (1:1) : elle revient si l'autre réécrit.
6. Suppression d'un groupe ayant encore des membres : couverte par `supabase/tests/50_communities.sql` (vert).
