# Entre-Deux iPhone — fonctionnalités

Cahier du coordinateur. Il complète `ARCHITECTURE.md`, qui décrit la technique.

## 1. Objectif

Une appli pour les jeunes au chômage. Elle doit servir à trois choses, chaque jour :

1. **Discuter entre pairs** : ne pas rester seul, garder le moral, sortir.
2. **S'entraider pour trouver du taff** : tips, retours d'entretien, offres repérées.
3. **Avancer concrètement** : suivre ses candidatures, ne pas oublier une relance, avoir les bons
   outils sous la main.

Le ton reste celui du site : entre pairs, chaleureux, jamais culpabilisant. On ne promet rien qu'on
ne peut pas tenir : pas de « trouve un job en 7 jours ». On ne donne aucun chiffre ni aucune règle
de droit sans source officielle datée.

## 2. Onglets

La barre d'onglets est native (Liquid Glass sur iOS 26 et plus) et compte cinq onglets :

| Onglet | Contenu |
|---|---|
| **Fil** | Posts des membres, filtre par catégorie (Astuce, Discut', Sortie, Moral), recherche |
| **Taff** | Trois segments : **Offres**, **Mon suivi**, **Outils** |
| **Poster** | Onglet mis en avant (`prominent`, iOS 27). Écran de création d'un post |
| **Messages** | Conversations privées et de groupe, en temps réel |
| **Groupes** | Communautés : par ville, par métier, par situation |

L'en-tête porte la cloche des notifications et l'avatar, qui ouvre le menu « Mon espace » : profil,
amis, paramètres, modération, déconnexion.

## 3. Ce qui reprend le site (parité)

Fil, posts (texte, jusqu'à 4 photos ou 1 vidéo), commentaires, « j'aime », profils, offres (intérim,
CDD, CDI, alternance, saisonnier) avec « ça m'intéresse », messages et groupes de discussion, amis,
blocage, communautés, notifications, signalement, page « Modération » du membre, paramètres, export
des données et suppression du compte.

## 4. Nouveautés de l'appli

### 4.1 Mon suivi (segment de l'onglet Taff)

Le suivi des candidatures de la personne. **Données gardées uniquement sur le téléphone**
(AsyncStorage) : rien n'est envoyé au serveur ni visible par les autres membres.

- **Une candidature** contient :
  - l'entreprise et le poste ;
  - le type de contrat ;
  - un lien (facultatif) ;
  - la date d'envoi et des notes ;
  - un statut : *À envoyer*, *Envoyée*, *Relancée*, *Entretien*, *Refus*, *Embauché·e !*.
- **Création rapide** depuis une offre de l'onglet Offres, avec le bouton « Je postule, je le suis ».
- **Relance** : on choisit une date de relance (7 jours après l'envoi par défaut, modifiable). Le
  téléphone envoie alors un **rappel local** (`expo-notifications`, notification programmée sur
  l'appareil, sans serveur).
  - L'autorisation est demandée au premier rappel programmé, jamais au lancement de l'appli.
  - Si la personne refuse, l'appli continue de fonctionner sans rappel.
- **Ma semaine** : candidatures envoyées cette semaine et objectif hebdomadaire réglable. Le message
  reste neutre et encourageant, sans culpabiliser.
- **Statut « Embauché·e ! »** :
  - petite célébration, coupée si « Réduire les animations » est actif ;
  - proposition (facultative) de partager un tip dans le fil.
- **Modèles de messages copiables** : relance après candidature, remerciement après entretien.
- Effacer tout son suivi en un geste, depuis Paramètres.

### 4.2 Outils (segment de l'onglet Taff)

Des fiches pratiques courtes, rédigées pour l'appli, sur le CV, la lettre, l'entretien et la relance,
plus une liste de contrôle avant un entretien.

- **Démarches et aides** (inscription, accompagnement des jeunes) :
  - **liens vers les sites officiels uniquement**, vérifiés au moment de la rédaction ;
  - chaque fiche indique sa date de vérification ;
  - aucun montant, aucune condition d'âge ni de durée sans source officielle citée.
- Le contenu vit dans l'appli (`src/features/outils/content.ts`). Chaque lien externe y a sa source et
  sa date de vérification.
- Liens ouverts dans le navigateur intégré (`expo-web-browser`).

### 4.3 Offres : recherche, filtres, favoris, partage

- Filtres par type de contrat et par ville, et recherche par mot.
- **Favoris** : enregistrer une offre, sur le téléphone uniquement.
- **Partager** une offre ou un post avec la feuille de partage native d'iOS. Le lien pointe vers la
  page du site.

### 4.4 Recherche

Dans le Fil : chercher des posts, des membres et des groupes. Requêtes Supabase soumises à la RLS,
limitées en nombre de résultats, avec un délai entre les frappes.

### 4.5 Sensations natives

- Retour haptique léger (`expo-haptics`) sur « j'aime », envoi et changement de statut.
- Tirer pour rafraîchir sur toutes les listes.
- Menus contextuels à l'appui long : copier, partager, signaler, bloquer, supprimer.
- Feuilles natives avec plusieurs hauteurs (detents) pour les actions.
- Barre de saisie des messages en verre (`expo-glass-effect`), avec repli si « Réduire la
  transparence » est actif.

## 5. Confidentialité des nouveautés

- **Mon suivi** et les **favoris** restent sur l'appareil : l'éditeur n'y a pas accès.
- La politique de confidentialité du site doit le dire en une phrase. L'agent de l'appli le
  signale ; la page du site est mise à jour par le coordinateur.
- Les rappels de relance sont des notifications locales : aucun jeton push, aucun serveur.
- À vérifier par le juriste : la qualification RGPD de données stockées uniquement sur l'appareil.

## 6. Répartition

| Agent | Périmètre |
|---|---|
| MOBILE-FIL | Fil, filtres, recherche, post, commentaires, j'aime, profils, signaler, bloquer, Poster |
| MOBILE-TAFF | Onglet Taff : Offres (filtres, favoris, partage, détail, publier, « ça m'intéresse »), Mon suivi, Outils |
| MOBILE-SOCIAL | Messages, amis, groupes, notifications, Mon espace, paramètres, modération |
| QA | Vérifications, captures d'écran, revue de sécurité, `APP_STORE.md` |
