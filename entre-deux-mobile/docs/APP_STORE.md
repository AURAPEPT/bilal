# Entre-Deux iPhone — soumission à l'App Store

Ce qu'il faut remplir dans App Store Connect, avec des réponses proposées d'après ce que fait
vraiment l'appli. Les choix qui engagent l'éditeur (déclarations légales, classement d'âge final)
restent **à lui** : ils sont marqués « Décision de l'éditeur ».

Préalables (comptes, build EAS, TestFlight) : `docs/SETUP.md`. Tests sur iPhone :
`docs/TESTING.md` § 4.

Sources lues le 10 décembre 2026 :

- [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) (règles 1.2, 2.1)
- [App privacy details](https://developer.apple.com/app-store/app-privacy-details/)
- [Age ratings values and definitions](https://developer.apple.com/help/app-store-connect/reference/app-information/age-ratings-values-and-definitions/)
  (page lue en partie seulement : les définitions du questionnaire citées plus bas sont à
  revérifier sur la page avant de répondre)
- Annonces d'Apple : [Updated age ratings in App Store Connect](https://developer.apple.com/news/?id=ks775ehf)
  (24 juillet 2025) et [Age rating questionnaire now includes social media questions](https://developer.apple.com/news/?id=tlur8uvi)
  (9 juillet 2026)

Le délai de réponse aux signalements n'est écrit nulle part dans les CGU ni dans les règles du
site : l'éditeur le fixe, puis le reporte dans les notes du § 3.

## 1. Fiche de l'appli

| Champ | Proposition |
|---|---|
| Nom | Entre-Deux |
| Langue principale | Français |
| Catégorie | Réseaux sociaux (Décision de l'éditeur : « Économie et entreprise » est l'autre option logique) |
| URL de confidentialité | `<adresse du site>/confidentialite` |
| URL d'assistance | `<adresse du site>/regles` ou une page de contact (Décision de l'éditeur) |
| Version | `1.0.0` (`app.config.ts`) ; le numéro de build est géré par EAS (`autoIncrement`) |

Description proposée (à relire par l'éditeur) :

> Entre-Deux, c'est le réseau des jeunes entre deux jobs. Poste une astuce, demande un avis,
> partage un coup de mou ou une sortie. Côté taff : des bons plans intérim, CDD et CDI partagés
> par les membres, et « Mon suivi » pour garder tes candidatures, tes relances et ton objectif de
> la semaine, rangés sur ton téléphone. Messages privés, amis, groupes par ville ou par métier.
> Signalement et blocage en un geste, modération humaine.

Captures d'écran : aux tailles demandées par App Store Connect, prises sur un iPhone ou un
simulateur (pas l'export web, qui n'a ni Liquid Glass ni la barre d'onglets native).

## 2. Compte de démonstration (règle 2.1)

Texte d'Apple : « include demo account info (and turn on your back-end service!) if your app
includes a login ». Un mode démo à la place n'est possible qu'« with prior approval by Apple ».

L'appli n'a pas de mot de passe : connexion avec Apple, Google ou un **code à 6 chiffres reçu par
e-mail**. Pour que l'équipe de revue puisse entrer avec le compte de démo :

1. Crée une **boîte e-mail dédiée** à la revue (jamais ta boîte perso), avec un webmail.
2. Inscris-toi dans l'appli avec cette adresse, termine l'accueil (pseudo, case d'âge), ajoute
   une photo de profil et publie un post, pour que le compte ne soit pas vide.
3. Donne à Apple, dans **App Review Information** : l'adresse de la boîte, l'adresse du webmail et
   son mot de passe, pour qu'ils lisent le code. Explique-le dans les notes (§ 3).
4. La connexion avec Apple marche aussi avec le compte Apple du testeur : mentionne-le.
5. Le jour de la soumission : site et projet Supabase de production **allumés**, SMTP de production
   configuré (`entre-deux-app/docs/SETUP.md` § 5.4), un peu de contenu public dans le fil, au
   moins une offre et un groupe public.

Je ne peux pas confirmer qu'Apple accepte toujours une boîte e-mail partagée au lieu d'un mot de
passe : c'est une pratique courante, pas une règle écrite dans les Guidelines. Si Apple la refuse,
la voie officielle est de demander l'accord d'Apple pour un mode démo (texte de la règle 2.1).

## 3. Notes pour l'équipe de revue (à coller, en anglais)

Remplace les `<…>` avant d'envoyer.

```text
Entre-Deux is a French-language community app for young people between jobs (15+, per our
Terms): tips, job leads shared by members, private messages, friends and groups.

SIGN-IN
- Demo account: <demo e-mail address>. The app sends a 6-digit code by e-mail. Mailbox:
  <webmail URL>, password: <password>.
- Sign in with Apple also works with your own Apple Account.

USER-GENERATED CONTENT (Guideline 1.2)
- Filtering: a server-side list of prohibited terms rejects posts, comments, messages, job
  offers, profiles, groups and conversation titles that contain them; the app asks the member to
  rephrase.
- Reporting: every post, comment, message, job offer, profile and group has a "Signaler"
  (Report) action in its "•••" menu or on long-press. Reports go to our moderators, who answer
  within <délai à compléter par l'éditeur>.
- Blocking: "Bloquer" (Block) in the "•••" menu of a profile, a post or a message thread.
  Blocked accounts are listed in Paramètres > Comptes bloqués.
- Contact: Paramètres > À propos > Nous écrire (e-mail).

ACCOUNT DELETION (Guideline 5.1.1(v))
Tap the avatar (top right) > Paramètres > Mon compte > Supprimer mon compte.

OTHER
- Notifications are local reminders only (job-application follow-ups). No push notifications.
- "Mon suivi" (application tracker), favorites and checklists are stored on the device only.
```

## 4. Classement d'âge

Apple a mis à jour le questionnaire : niveaux **4+, 9+, 13+, 16+ et 18+** (iOS 26 et suivants).
L'annonce du 9 juillet 2026 : « beginning in September 2026, responses will be required when
submitting new apps or updates ». Les réponses sont donc obligatoires pour la première soumission.

Réponses proposées pour Entre-Deux :

| Question | Réponse proposée | Pourquoi |
|---|---|---|
| Messaging and Chat | **Oui** | Messages privés et de groupe |
| User-Generated Content | **Oui** | Posts, commentaires, offres, photos et vidéos des membres |
| Social Media | **Oui** | Fil public, likes, commentaires et partage : la définition d'Apple vise un « social feed or similar discovery method that visibly spreads content to many users » |
| Advertising | Non | Pas de publicité dans l'appli |
| Parental Controls | Non | Aucun réglage parental |
| Age Assurance | Non | Une simple case « j'ai l'âge minimum » est une déclaration, pas une vérification |
| Unrestricted Web Access | Non (Décision de l'éditeur, voir plus bas) | Les liens des membres s'ouvrent dans Safari, hors de l'appli |
| Contenus (violence, sexualité, jeux d'argent, etc.) | Non / Aucun | L'appli n'en propose pas ; le contenu des membres est couvert par « User-Generated Content » |

**Résultat attendu.** D'après la page d'aide d'Apple (lue en partie seulement), « Social Media »
correspond au niveau **13+**, et « Unrestricted Web Access » au niveau **16+**. C'est App Store
Connect qui calcule le niveau final : vérifie-le à l'écran.

**Accès web.** Depuis le 11 décembre 2026, tout lien écrit par un membre (lien dans un post, lien
d'une offre, lien noté dans Mon suivi) s'ouvre dans **Safari, hors de l'appli** (`openInSafari`,
`src/lib/links.ts`). Le navigateur intégré (SFSafariViewController, sans barre d'adresse) ne sert
plus qu'aux adresses choisies par l'éditeur : pages du site (CGU, confidentialité…) et liens
officiels des Outils (France Travail, 1jeune1solution, service-public.fr…). Selon la page d'aide,
« Unrestricted Web Access » vise « Users can navigate to any webpage within the app or freely
browse the web ». Réponse proposée : **Non**, puisque l'appli n'ouvre en interne que des pages
choisies. Zone grise à trancher par l'éditeur : depuis une page officielle, on peut suivre ses
liens. Répondre Oui ferait passer l'appli en 16+.

**Âge minimum des CGU : 15 ans.** Aucun niveau d'Apple ne vaut 15 ans. Le niveau affiché sur
l'App Store ne remplace pas la règle des CGU : les deux s'appliquent.

## 5. Confidentialité (App Privacy)

Définition d'Apple : « collect » veut dire envoyer des données hors de l'appareil et pouvoir y
accéder « for a period longer than what is necessary to service the transmitted request in real
time ». Pas de suivi publicitaire (« Tracking ») : **Non**.

`package.json` ne contient aucun outil tiers de mesure d'audience, de publicité ou de suivi des
plantages (vérifié le 10 décembre 2026).

| Type de donnée (nom Apple) | Collecté | Lié à l'identité | Objectif (nom Apple) | Ce que c'est dans l'appli |
|---|---|---|---|---|
| Email Address | Oui | Oui | App Functionality | Connexion, e-mails de service |
| Name | Oui | Oui | App Functionality | Nom affiché sur le profil |
| User ID | Oui | Oui | App Functionality | Identifiant de compte, pseudo |
| Photos or Videos | Oui | Oui | App Functionality | Photo de profil, photos et vidéos des posts et messages |
| Emails or Text Messages | Oui | Oui | App Functionality | Messages privés et de groupe (définition d'Apple : « contents of the email or message ») |
| Other User Content | Oui | Oui | App Functionality | Posts, commentaires, offres, bio, ville, « ce que tu cherches », signalements |
| Product Interaction | Oui (à confirmer) | Oui | App Functionality, Analytics | Date du dernier jour d'activité (`/api/v1/activity`) : prévenir avant suppression d'un compte inactif, compter les membres actifs du mois (DSA). Définition d'Apple : « app launches, taps, clicks… » |
| Coarse Location | Décision de l'éditeur | | | La ville est **tapée à la main**, facultative, pas lue par le GPS. La définition d'Apple vise la position « of a user or device » : par prudence, tu peux la cocher en plus d'« Other User Content » |
| Search History | Non (à vérifier) | | | Les recherches partent au serveur pour la réponse et ne sont **pas enregistrées** par l'appli ni par la base. À vérifier : les journaux de l'hébergeur (Supabase) peuvent garder l'adresse des requêtes pendant leur durée de conservation |

**Pas collecté** (reste sur le téléphone) : Mon suivi (candidatures, rappels, objectif), favoris,
check-lists, thème. Les rappels sont des notifications locales.

**Connexion Google.** Le SDK Google Sign-In (`@react-native-google-signin/google-signin`) fait
partie de l'appli : vérifie ce qu'il déclare (son manifeste de confidentialité et la doc de
Google) et ajoute-le si besoin. Je ne l'ai pas vérifié ici.

Le manifeste `PrivacyInfo.xcprivacy` (API à raison déclarée) est généré depuis `app.config.ts` et
testé (`__tests__/privacy-manifest.test.ts`). Il ne remplace pas ce questionnaire.

## 6. Chiffrement (export compliance)

**Décision de l'éditeur.** `ITSAppUsesNonExemptEncryption` n'est volontairement pas défini : App
Store Connect posera la question à chaque build tant qu'elle n'est pas réglée. Les faits à donner à
la personne qui décide : HTTPS pour tout le réseau, et chiffrement AES-GCM de la session sur
l'appareil (clé dans le trousseau iOS, `src/lib/secure-storage.ts`). Rien d'autre. Lis la
documentation d'Apple sur l'export du chiffrement avant de répondre.

## 7. Juste avant d'envoyer

- [ ] `npm run typecheck && npm run lint && npm test` au vert, `npm run prebuild:check` OK.
- [ ] Build `production` testé dans TestFlight sur un vrai iPhone : liste de `docs/TESTING.md` § 4.
- [ ] Connexion Apple, Google et code e-mail testées en production.
- [ ] Suppression de compte testée de bout en bout sur un compte jetable (Apple : jeton révoqué si
      `APPLE_*` est configuré côté site).
- [ ] Signalement, blocage et filtre testés ; quelqu'un lit vraiment les signalements.
- [ ] Mentions légales complètes (les champs `À_COMPLÉTER` du site), pages CGU et confidentialité
      en ligne à l'adresse donnée dans la fiche.
- [ ] Compte de démo prêt (§ 2) et notes collées (§ 3).
- [ ] Questionnaire d'âge (§ 4), App Privacy (§ 5) et chiffrement (§ 6) remplis.
