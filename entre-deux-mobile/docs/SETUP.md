# Entre-Deux iPhone — mise en place, de zéro à TestFlight

Pour l'éditeur de l'appli, **sans Mac** : tout se compile dans le cloud d'Expo (EAS Build) et
s'envoie à Apple depuis n'importe quel ordinateur (EAS Submit). Il faut seulement Node.js 22 et
un terminal.

Les pages de documentation citées ont été lues le 10/12/2026. Ces services changent souvent :
en cas d'écart avec ce qui s'affiche chez toi, la page officielle fait foi.

## 1. Les comptes nécessaires

| Compte | Pourquoi | Coût |
|---|---|---|
| Apple Developer Program | publier sur l'App Store, TestFlight, « Se connecter avec Apple » | payant (abonnement annuel) |
| Expo (expo.dev) | EAS Build (compilation) et EAS Submit (envoi à Apple) | offre gratuite suffisante pour démarrer |
| Supabase | le **même projet que le site** (comptes et données partagés) | déjà en place |
| Google Cloud | seulement pour « Continuer avec Google » (facultatif) | gratuit |

EAS Submit tourne sous macOS, Linux et Windows : « you don't need a Mac to ship iOS builds »
([Submit to the Apple App Store](https://docs.expo.dev/submit/ios/)).

## 2. Installer le projet

```bash
cd entre-deux-mobile
npm ci
cp .env.example .env.local     # puis remplis les valeurs (§ 4) ; .env.local n'est jamais commité
npm run typecheck && npm test  # vérifie que tout est en ordre
```

Les variables `EXPO_PUBLIC_*` finissent dans le code de l'appli : elles sont **publiques**. Jamais de
clé `service_role`, de clé `.p8` ni de mot de passe dedans.

## 3. Identifiant de l'appli et projet EAS

1. **Choisis l'identifiant de l'appli** (bundle ID), par exemple `fr.tondomaine.entredeux`. Il ne
   pourra plus changer une fois l'appli publiée. Mets-le dans `APP_BUNDLE_ID` (`.env.local` et
   variables EAS, § 4). Par défaut, le projet utilise `fr.entredeux.app`.
2. **Crée le projet EAS** :
   ```bash
   npx eas-cli@latest login
   npx eas-cli@latest init
   ```
   `app.config.ts` est un fichier dynamique : `eas init` affiche l'identifiant du projet au lieu de
   l'écrire. Recopie-le dans `EAS_PROJECT_ID` (`.env.local`, et variable EAS « plain text » dans les
   trois environnements). Pour les commandes `eas` lancées depuis ton terminal, exporte-le aussi :
   `export EAS_PROJECT_ID=…` (et `export APP_BUNDLE_ID=…`).
3. **Crée la fiche de l'appli dans App Store Connect** (Mes apps > +) avec le même bundle ID. Note
   l'« Apple ID » de l'appli (un nombre) : c'est `ascAppId` dans `eas.json`.
4. **Remplis `eas.json`**, section `submit.production.ios` : `appleId` (ton identifiant Apple),
   `ascAppId`, `appleTeamId` (Team ID, visible dans ton compte Apple Developer).

## 4. Variables d'environnement sur EAS

Les builds tournent sur les serveurs d'Expo : ils ne voient pas ton `.env.local`. Chaque profil de
`eas.json` lit son environnement EAS (`"environment": "development" | "preview" | "production"`).

```bash
npx eas-cli@latest env:set --name EXPO_PUBLIC_SUPABASE_URL --value https://xxxx.supabase.co \
  --environment production --visibility plaintext
```

À répéter pour chaque variable du tableau ci-dessous et pour chaque environnement utilisé
(`production`, `preview`, `development`). C'est la commande donnée par la doc d'EAS ; si ta
version d'EAS CLI ne la connaît pas, `npx eas-cli@latest env --help` liste les commandes. Le
tableau de bord d'expo.dev (projet > Environment variables) fait la même chose sans terminal.

| Variable | Valeur | Visibilité |
|---|---|---|
| `EXPO_PUBLIC_SUPABASE_URL` | URL du projet Supabase du site (`https://…`) | plain text |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | clé `anon` (publique : la RLS protège les données) | plain text ou sensitive |
| `EXPO_PUBLIC_SITE_URL` | adresse du site, sans `/` final (API `/api/v1`, pages légales) | plain text |
| `EXPO_PUBLIC_CONTACT_EMAIL` | adresse de contact affichée dans l'appli | plain text |
| `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` | identifiant OAuth « iOS » (facultatif, § 6.2) | plain text |
| `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` | identifiant OAuth « Web application » (facultatif, § 6.2) | plain text |
| `APP_BUNDLE_ID` | ton bundle ID | plain text |
| `EAS_PROJECT_ID` | identifiant du projet EAS | plain text |

La doc d'EAS le dit : les variables lues par le code de l'appli doivent être « plain text or
sensitive, not secret », et « anything that is included in your client-side code should be
considered public » ([Environment variables in EAS](https://docs.expo.dev/eas/environment-variables/)).

Une variable manquante ou invalide n'empêche pas la compilation : l'appli affiche au démarrage un
écran « L'appli n'est pas encore configurée » qui nomme la variable (jamais sa valeur).

## 5. Image de compilation : `sdk-58`, et pourquoi

`eas.json` fixe `"image": "sdk-58"` (profil `base`, hérité par les trois profils). Sur la page
[Build server infrastructure](https://docs.expo.dev/build-reference/infrastructure/), `sdk-58`
désigne l'image `macos-tahoe-26.6-xcode-27.1` (macOS Tahoe 26.6.2, Xcode 27.1). Sans `image`,
EAS choisit `auto` ; on préfère une image nommée pour que deux builds du même code utilisent le
même Xcode. Les alias `sdk-XX` sont mis à jour à chaque nouvelle version du SDK.

**Cycle de vie par scènes.** La même page indique qu'une appli compilée avec une image Xcode 27
ne se lance sur iOS 27 que si elle utilise le cycle de vie par scènes d'UIKit. Le projet généré
par Expo SDK 58 l'utilise : `npm run prebuild:check` le vérifie à chaque fois
(`UIApplicationSceneManifest` dans `Info.plist` et `SceneDelegate.swift` présents).

**Exigences d'Apple.** Depuis le 28 avril 2026, « Apps uploaded to App Store Connect must be built
with Xcode 26 or later using an SDK for iOS 26 » ([Upcoming requirements](https://developer.apple.com/news/upcoming-requirements/)).
Xcode 27.1 respecte cette règle. À cette date, la page n'annonce **aucune** obligation de compiler
avec Xcode 27. Elle annonce en revanche, à partir du 9 septembre 2026, une cible minimale iOS 13 :
l'appli vise iOS 16.4 (cible du projet généré, contrôlée par `npm run prebuild:check`).

## 6. Connexion : réglages Supabase

Dans le tableau de bord Supabase du **projet du site** (Authentication > Providers). Les réglages
du site (`entre-deux-app/docs/SETUP.md`, § 5) restent en place : on **ajoute** ceux de l'appli.

### 6.1 Apple (obligatoire si l'appli propose Google : règle 4.8 de l'App Store)

- Dans ton compte Apple Developer, l'identifiant de l'appli (App ID) doit avoir la capacité
  « Sign in with Apple ». `app.config.ts` déclare `usesAppleSignIn: true` ; le droit
  correspondant est vérifié par `npm run prebuild:check`.
- Supabase, fournisseur **Apple** : ajoute le bundle ID de l'appli dans **Client IDs** (à côté du
  Services ID du site, séparés par une virgule). Pour une connexion native, la doc Supabase
  précise : « If you're building a native app only, you do not need to configure the OAuth
  settings » ([Login with Apple](https://supabase.com/docs/guides/auth/social-login/auth-apple)).
  Le site, lui, en a besoin : ne touche pas à son secret.
- La même page rappelle que le jeton d'Apple ne contient pas le nom de la personne, donné
  seulement à la première connexion. L'appli l'enregistre alors dans les métadonnées du compte
  (`updateUser`) pour préremplir « Ton nom » à l'inscription.
- Suppression de compte avec révocation Apple : variables `APPLE_*` du site
  (`entre-deux-app/docs/SETUP.md`, § 5.3), avec le bundle ID **en premier** dans `APPLE_CLIENT_IDS`.

### 6.2 Google (facultatif)

Sans les deux identifiants Google, le bouton « Continuer avec Google » est simplement masqué.

1. Google Cloud Console : crée un identifiant OAuth de type **iOS** avec ton bundle ID. Garde
   l'identifiant de type **Web application** déjà créé pour le site.
2. `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` = l'identifiant iOS, `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` =
   l'identifiant Web (il sert d'audience au jeton vérifié par Supabase). `app.config.ts` en déduit
   le schéma d'URL inversé (`com.googleusercontent.apps.…`), vérifié par `npm run prebuild:check`.
3. Supabase, fournisseur **Google** : liste **Client IDs** = identifiant Web **en premier**, puis
   l'identifiant iOS, séparés par une virgule (« make sure the web's client ID is first in the
   list », [Login with Google](https://supabase.com/docs/guides/auth/social-login/auth-google)).
4. **« Skip nonce check »** : la même page demande de l'activer pour le SDK Google natif d'iOS
   (sections Swift et Flutter). La bibliothèque utilisée par l'appli
   (`@react-native-google-signin/google-signin`) s'appuie sur ce même SDK iOS, qui place dans le
   jeton un nonce que l'appli ne connaît pas : active l'option. Le flux web du site n'utilise pas
   de jeton d'identité, il n'est pas concerné. À vérifier sur un iPhone (docs/TESTING.md).

### 6.3 Code reçu par e-mail

Les modèles d'e-mail **Magic Link** et **Confirm signup** doivent contenir `{{ .Token }}` (le code
à 6 chiffres) : voir `entre-deux-app/docs/SETUP.md`, § 5.1 bis. Avant l'ouverture au public, un
SMTP est nécessaire (§ 5.4 du même fichier).

## 7. Premier build et essai sur iPhone

```bash
npx eas-cli@latest build -p ios --profile production
```

Au premier build, EAS propose de se connecter à ton compte Apple et de créer le certificat et le
profil de distribution : accepte (ils restent sur les serveurs d'Expo). `appVersionSource:
"remote"` et `autoIncrement` gèrent le numéro de build.

Puis l'envoi à Apple :

```bash
npx eas-cli@latest submit -p ios --latest   # ou : eas build -p ios --profile production --auto-submit
```

Pour un envoi sans questions (CI), crée une clé API App Store Connect avec
`npx eas-cli@latest credentials -p ios` (profil production, « API key for EAS Submit »). Après le
traitement chez Apple (« 10-15 minutes » selon la doc d'EAS Submit), le build apparaît dans
**TestFlight** : ajoute-toi comme testeur interne, installe TestFlight sur l'iPhone, et déroule la
liste « Sur un vrai iPhone » de `docs/TESTING.md`.

Profil `development` (build de développement, `expo-dev-client`) : pour les développeurs, à
installer sur des iPhone enregistrés (`npx eas-cli@latest device:create`). Pas nécessaire pour
publier.

## 8. Avant la soumission à l'App Store

- **Chiffrement (« export compliance »)** : `ITSAppUsesNonExemptEncryption` n'est volontairement
  **pas** défini dans `app.config.ts`. C'est une déclaration légale de l'éditeur : App Store
  Connect la demandera à chaque build tant qu'elle n'est pas faite. L'appli utilise HTTPS et
  chiffre la session sur l'appareil (AES-GCM, clé dans le trousseau).
- **Confidentialité (App Privacy)** : à remplir dans App Store Connect. Données à déclarer d'après
  ce que fait l'appli : adresse e-mail, nom, pseudo, photo de profil, contenus publiés (texte,
  photos, vidéos), messages, ville facultative, identifiant de compte. Pas de publicité, pas de
  suivi. Le manifeste `PrivacyInfo.xcprivacy` (API à raison déclarée) est généré depuis
  `app.config.ts` et contrôlé par `__tests__/privacy-manifest.test.ts`.
- **Notifications** : la v1 n'envoie que des rappels **locaux** (suivi des candidatures). Le
  module `expo-notifications` est configuré sans push (`enableRemoteNotifications: false` : pas de
  droit APNs), et iOS ne demande pas de texte d'autorisation pour ça : « No usage description is
  required » ([Notifications](https://docs.expo.dev/versions/latest/sdk/notifications/)). Les
  push (v2) demanderont une clé APNs et de passer cette option à `true`.
- Compte de démonstration, notes pour la revue, questionnaire d'âge, App Privacy, chiffrement :
  `docs/APP_STORE.md`. Règles de l'App Store visées : `docs/ARCHITECTURE.md` § 5.

## 9. Icône

L'icône est fournie en trois PNG 1024 × 1024 (clair, sombre, teinté : `assets/icon*.png`,
générés par `npm run icons`). Expo accepte aussi un dossier `.icon` produit par **Icon Composer**
d'Apple (« supported in SDK 54 and later », [App icons](https://docs.expo.dev/develop/user-interface/app-icons/)) :
il remplace les trois variantes et apporte l'aspect Liquid Glass de l'icône. Icon Composer ne
tourne que sur Mac : si un graphiste en dispose, il place `assets/entre-deux.icon` et on change
`ios.icon` dans `app.config.ts`. Le dépôt n'en contient pas (pas de faux fichier `.icon`).

## 10. Vérifications à chaque version

```bash
npm run typecheck && npm run lint && npm test
npm run sync:shared -- --check   # src/shared/ à jour avec le site
npm run doctor                   # npx expo-doctor
npm run prebuild:check           # projet iOS généré : scènes, droits, schémas, icônes, textes
```

Détail des commandes et des tests : `docs/TESTING.md`.
