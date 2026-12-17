# Entre-Deux iPhone — tests

Trois niveaux : tests unitaires (Jest), contrôles de build sans Mac (exports, projet iOS généré),
parcours sur l'export web branché sur la pile locale du site. Ce qui demande un vrai iPhone est
listé à la fin.

## 1. Commandes

| Commande | Ce qu'elle vérifie |
|---|---|
| `npm run typecheck` | TypeScript strict, routes typées (`expo customize tsconfig.json` génère d'abord `.expo/types/router.d.ts`) |
| `npm run lint` | ESLint (`eslint-config-expo`, règles React Hooks comprises) |
| `npm test` | Jest (`jest-expo`) : 12 suites, 114 tests |
| `npm run sync:shared -- --check` | `src/shared/` identique aux fichiers du site (sinon : `npm run sync:shared`) |
| `npm run doctor` | `npx expo-doctor` : versions alignées sur le SDK, configuration |
| `npm run export:ios` | bundle iOS complet (`dist/ios`) |
| `npm run export:web` | bundle web (`dist/web`) |
| `npm run prebuild:check` | génère `ios/`, le contrôle, puis le supprime (voir ci-dessous) |

`npm run prebuild:check` contrôle sur le projet natif généré : cycle de vie par scènes
(obligatoire sur iOS 27 avec Xcode 27, `docs/SETUP.md` § 5), cible de déploiement (16.4), droit
« Se connecter avec Apple », absence de droit push (`aps-environment`), schémas d'URL
(`entredeux`, Google si l'identifiant iOS est fourni), textes d'autorisation en français,
`PrivacyInfo.xcprivacy`, icônes clair/sombre/teinté, absence de `ITSAppUsesNonExemptEncryption` et
de `UIDesignRequiresCompatibility`. Pour tester aussi le schéma Google :
`EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID=123-abc.apps.googleusercontent.com npm run prebuild:check`.

Après les exports, `rm -rf dist` libère la place (dossier ignoré par git).

## 2. Tests unitaires

| Suite | Ce qui est prouvé |
|---|---|
| `src/lib/__tests__/env.test.ts` | variables `EXPO_PUBLIC_*` : manquantes, `http://` refusé hors local, Google tout ou rien |
| `src/lib/__tests__/api.test.ts` | client `/api/v1` : jeton Bearer, 401 → rafraîchissement → un seul nouvel essai, erreurs typées, réponse illisible, délai, réseau |
| `src/lib/__tests__/media.test.ts` | chemins `{uid}/{uuid}.ext`, types MIME, limites (4 photos ou 1 vidéo, tailles) |
| `src/lib/__tests__/query.test.ts` | nouvel essai des requêtes seulement pour les erreurs passagères |
| `src/lib/__tests__/activity.test.ts` | activité envoyée une fois par jour (heure de Paris) |
| `src/lib/auth/__tests__/gate.test.ts` | garde de session : chargement, connexion, inscription, appli, erreur |
| `src/lib/auth/__tests__/nonce.test.ts` | nonce Apple : brut aléatoire, haché SHA-256 (vecteur de test « abc ») |
| `src/theme/__tests__/tokens.test.ts` | contrastes AA des deux thèmes (texte ≥ 4,5, éléments d'interface ≥ 3) |
| `src/ui/__tests__/components.test.tsx` | Button, Checkbox, IconButton, SegmentedControl (natif sur iOS, repli accessible) |
| `src/features/coquille/__tests__/routes.test.ts` | registre des routes = fichiers de `app/`, ordre des onglets, un seul onglet `prominent` (Poster), commentaire « Propriétaire » en tête des écrans |
| `__tests__/app-config.test.ts` | identité, bundle ID, icônes, plugins (Google, notifications sans push), textes en français, clés interdites absentes |
| `__tests__/privacy-manifest.test.ts` | le manifeste de l'appli couvre chaque API déclarée par les dépendances natives |

Résultat constaté : contraste du corail `#ff5a46` sur le fond crème = 2,89:1. Le corail sert donc
de **fond** (texte `accentInk` dessus) ; les icônes et textes corail utilisent `accentText`.

## 3. Export web sur la pile locale (captures et parcours)

L'export web est une **cible de test**, pas un produit. Il affiche les vrais écrans avec un vrai
compte de la base locale du site : pas de mode de démonstration, pas de contournement de la
connexion. Les comptes se créent à la volée avec le code reçu par e-mail, sur n'importe quelle
adresse `…@entre-deux.test`.

### Différences avec l'iPhone

- Onglets : sur le web, `NativeTabs` dessine une barre flottante en haut de l'écran (la doc
  d'Expo : « there is no standard system tab bar on web »), qui recouvre l'en-tête sur un écran
  de 390 points. `app/(tabs)/_layout.web.tsx` la remplace sur le web seulement par la barre JS
  d'Expo Router (`expo-router/js-tabs`), en bas, mêmes onglets dans le même ordre. L'iPhone garde
  `app/(tabs)/_layout.tsx` (fichier `.web.tsx` : « The web file completely replaces the layout on
  web », [Native tabs](https://docs.expo.dev/router/advanced/native-tabs/)).
- En-tête : boutons cloche et « Mon espace » dans `headerRight` (sur iPhone : `Stack.Toolbar`).
- Pas de bouton Apple ni Google (natifs seulement) : connexion par code e-mail.
- `SegmentedControl` : repli dessiné (boutons radio) au lieu du contrôle natif.
- Les onglets déjà visités restent montés mais masqués (`display: none`). Dans Playwright,
  préférer `getByRole(...)`, qui ignore les éléments masqués ; `getByTestId(...)` les compte
  (violation du mode strict) : ajouter `.filter({ visible: true })` ou viser l'écran actif.

### Procédure

Dans `entre-deux-app` (sans rien y modifier) :

```bash
npm run stack:up                                  # Supabase local (54321) + boîte mail (54324), écrit .env.e2e
set -a; . ./.env.e2e; set +a; npx next build      # seulement si le build du site n'est pas à jour
set -a; . ./.env.e2e; set +a; npx next start -p 3000
```

`next start` sert `/api/v1` (suppression de compte, vérification des médias, activité). Sans lui,
l'appli fonctionne, mais ces appels répondent 502 (l'enregistrement de l'activité après la
connexion est silencieux : une ligne « 502 » dans la console du navigateur est normale).

Dans `entre-deux-mobile` :

```bash
npm run web:local:export     # export dans dist/web-local, branché sur la pile locale
npm run web:local:serve      # http://127.0.0.1:8081 (laisser tourner)
```

Le serveur de test sert l'export et relaie, **sur la même origine** (pas de CORS) :
`/auth/v1`, `/rest/v1`, `/storage/v1` vers `127.0.0.1:54321` et `/api/v1` vers `127.0.0.1:3000`.
La clé `anon` locale est lue dans `../entre-deux-app/.env.e2e` au moment de l'export : elle n'est
jamais recopiée dans ce dépôt. Variables : `ENTRE_DEUX_APP_DIR`, `WEB_LOCAL_PORT` (8081),
`LOCAL_SUPABASE_ORIGIN`, `LOCAL_SITE_ORIGIN`, `LOCAL_MAIL_ORIGIN`.

Se connecter :
1. ouvrir `http://127.0.0.1:8081`, saisir une adresse neuve, par exemple
   `capture-1@entre-deux.test`, puis « Recevoir un code par e-mail » ;
2. lire le code : `npm run web:local:code capture-1@entre-deux.test`
   (ou `curl 'http://127.0.0.1:54324/messages/latest?to=capture-1@entre-deux.test'`, champ `otp`) ;
3. première connexion : écran « Bienvenue » (nom, pseudo unique, situation, les deux cases), puis
   « C'est parti » ; connexions suivantes : directement le Fil.

Le temps réel (`/realtime/v1`) n'existe pas dans la pile locale (réponse 501) : les pastilles et
les messages ne se mettent pas à jour tout seuls dans cette configuration.

Repartir d'une base vide : `npm run stack:reset` dans `entre-deux-app` efface **toute** la base
locale, y compris les données des tests du site. À coordonner avec l'agent qui travaille sur le site.

### Identifiants de test (`testID`)

| Écran | `testID` |
|---|---|
| Connexion | `connexion-email`, `connexion-envoyer`, `connexion-google`, `connexion-apple` |
| Code | `code-saisie`, `code-valider` |
| Bienvenue | `bienvenue-nom`, `bienvenue-age`, `bienvenue-cgu`, `bienvenue-valider` (pseudo : champ « Pseudo », situation : boutons radio) |
| En-tête des onglets | `header-notifications`, `header-mon-espace` |
| Taff | `taff-segments` |
| Mon espace | `mon-espace-deconnexion` |
| Écrans pas encore construits | `placeholder-<AGENT>` (ex. `placeholder-MOBILE-FIL`) |

### Parcours Playwright (exemple)

Playwright du site, déjà installé (ne jamais lancer `playwright install`) :

```js
// NODE_PATH vers le Playwright disponible ; viewport iPhone, français.
const { chromium } = require('playwright')
const email = `capture-${Date.now()}@entre-deux.test`
const browser = await chromium.launch()
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'fr-FR', colorScheme: 'dark' })).newPage()
await page.goto('http://127.0.0.1:8081/')
await page.getByTestId('connexion-email').fill(email)
await page.getByRole('button', { name: 'Recevoir un code par e-mail' }).click()
await page.getByTestId('code-saisie').waitFor()
const { otp } = await (await fetch(`http://127.0.0.1:54324/messages/latest?to=${encodeURIComponent(email)}`)).json()
await page.getByTestId('code-saisie').fill(otp)                 // valide tout seul à 6 chiffres
await page.waitForURL(/\/bienvenue$/)
await page.getByTestId('bienvenue-nom').fill('Lina B.')
await page.getByLabel(/Pseudo/).first().fill(`lina_${Date.now() % 1e6}`)
await page.getByRole('radio', { name: 'En recherche d’emploi' }).click()
await page.getByTestId('bienvenue-age').click()
await page.getByTestId('bienvenue-cgu').click()
await page.getByTestId('bienvenue-valider').click()
await page.waitForURL(/\/fil$/)
await page.getByRole('tab', { name: 'Taff' }).click()
await page.getByRole('radio', { name: 'Mon suivi' }).click()
await page.getByRole('button', { name: 'Mon espace' }).click()
await page.screenshot({ path: 'mon-espace.png' })
```

Parcours joué le 10/12/2026 (thèmes sombre et clair) : connexion par code, inscription avec
erreurs de validation puis succès, les cinq onglets (aucune flèche de retour sur leurs écrans
racines), segments de Taff, Mon espace, déconnexion (retour à la connexion).

## 4. Sur un vrai iPhone (TestFlight ou build de développement)

Rien de ceci ne se vérifie sans appareil. À faire avant chaque soumission, sur iOS 26 au moins,
et sur iOS 27 si possible.

**Connexion et compte**
- [ ] « Se connecter avec Apple » : feuille système, bouton en français, compte créé ; nom repris
      à la première connexion ; « Masquer mon e-mail » accepté.
- [ ] « Continuer avec Google » (si configuré) : jeton accepté par Supabase (« Skip nonce check »).
- [ ] Code e-mail : saisie automatique du code proposée par le clavier.
- [ ] Session gardée après fermeture de l'appli et redémarrage de l'iPhone ; déconnexion propre.
- [ ] Suppression du compte avec un compte Apple : révocation côté Apple (variables `APPLE_*`).

**Navigation iOS 26 / 27 (Liquid Glass)**
- [ ] Barre d'onglets native : icônes SF Symbols, pastille de Messages, réduction au défilement.
- [ ] Onglet Poster `prominent` : effet visible sur iOS 27 ; sur iOS 26, onglet normal.
- [ ] Grands titres des écrans racines ; boutons cloche et avatar dans la barre (`Stack.Toolbar`),
      pastille de la cloche.
- [ ] « Mon espace » s'ouvre en feuille avec poignée ; ses liens ferment la feuille puis ouvrent
      l'écran.
- [ ] `SegmentedControl` natif (Taff, Thème) : hauteur de 44 points, VoiceOver lit le groupe.
- [ ] Les toasts ne sont pas visibles par-dessus une feuille native : ne pas y compter dans une
      feuille (retour par alerte ou dans la feuille elle-même).

**Verre et accessibilité** (réglages > Accessibilité)
- [ ] Texte important posé sur du verre (`GlassSurface purpose="text"`) lisible sur fond très
      clair **et** très sombre, en thème clair **et** sombre.
- [ ] « Réduire la transparence » et « Augmenter le contraste » : surfaces opaques à la place du
      verre.
- [ ] « Réduire les animations » : pas d'animation de toast ni de squelette.
- [ ] Taille de texte au maximum (Dynamic Type) : rien ne déborde, plafonds respectés.
- [ ] VoiceOver sur la connexion, l'inscription, les onglets et Mon espace.

**Médias**
- [ ] Photo envoyée : redimensionnée, **sans données EXIF ni position GPS** (vérifier le fichier
      dans Storage).
- [ ] Vidéo : limite de 50 Mo ; métadonnées de lieu absentes ou acceptées en connaissance de cause
      (pas de transcodage dans l'appli).
- [ ] Refus d'accès aux photos ou à l'appareil photo : message clair, rien ne plante.

**Moteur JavaScript (Hermes)**
- [ ] Validation du pseudo et des textes (expressions avec `\p{…}`, `normalize`) identique au site.
- [ ] Dates « il y a … » et fuseau `Europe/Paris` (`Intl`) corrects.

**Notifications locales** (quand MOBILE-TAFF les branche)
- [ ] Autorisation demandée au premier rappel, jamais au lancement ; refus géré.
