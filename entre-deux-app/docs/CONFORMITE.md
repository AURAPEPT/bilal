# Entre-Deux — conformité juridique (synthèse)

> Propriétaire : agent JURIDIQUE. État du droit vérifié au **4 décembre 2026** sur les sources officielles citées
> (Légifrance, EUR-Lex/Office des publications, CNIL, Arcom, ministère de l'Intérieur, pages officielles Vercel et Supabase).
> Ce document **n'est pas un avis juridique** : les pages légales sont des **modèles à faire relire par un professionnel
> du droit** avant la mise en ligne. Tout point non confirmé sur une source officielle est marqué **« non vérifié »**.
>
> Fichiers liés : `src/config/site.ts` (identité de l'éditeur, contacts — valeurs `À_COMPLÉTER`),
> `docs/legal/registre-des-traitements.md` (registre art. 30 RGPD), `scripts/check-launch.mjs`,
> pages `/mentions-legales`, `/cgu`, `/confidentialite`, `/cookies`, `/regles` (mise en page commune :
> `src/components/legal/legal-document.tsx`).

---

## 0. Décisions dont dépendent les autres agents

### D1 — Âge minimal d'inscription : **15 ans** (agents COMPTES, DESIGN)

| | |
|---|---|
| Décision | Inscription réservée aux **15 ans et plus**. Constante : `site.minimumAge` (`@/config/site`). Les moins de 15 ans sont exclus. |
| Pourquoi 15 | Âge à partir duquel un mineur consent seul en France ([loi n° 78-17, art. 45](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000037823135)). Aucune interdiction des réseaux sociaux aux moins de 15 ans n'est en vigueur au 4/12/2026 : l'art. 6-7 de la LCEN créé par la [loi n° 2023-566](https://www.legifrance.gouv.fr/jorf/id/JORFTEXT000047799533) n'est jamais entré en vigueur (son entrée en vigueur dépendait d'un décret après réponse de la Commission ; le rapport de CMP du Sénat de juillet 2026 constate qu'elle « s'était finalement révélée incompatible avec le droit européen ») ; l'interdiction prévue à l'art. 1er de la [loi n° 2026-813](https://www.legifrance.gouv.fr/jorf/id/JORFTEXT000054743001) a été censurée par le Conseil constitutionnel (décision n° 2026-911 DC du 14 août 2026). |
| Pourquoi exclure les moins de 15 ans | Les accepter imposerait : accord parental vérifié, vérification d'âge plus robuste qu'une case à cocher (la [CNIL, reco. 7](https://www.cnil.fr/fr/recommandation-7-verifier-lage-de-lenfant-et-laccord-des-parents-dans-le-respect-de-sa-vie-privee) et les [lignes directrices de la Commission sur l'art. 28 DSA, C/2025/5519](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:52025XC05519) jugent l'autodéclaration insuffisante), paramètres renforcés et AIPD dédiée — disproportionné pour une v1, avec une forte incertitude juridique. La cible (DESIGN : 16-29 ans) n'en a pas besoin. |
| Formulaire `/bienvenue` | **Deux cases distinctes, jamais pré-cochées**, toutes deux obligatoires : ① « J'ai 15 ans ou plus. » (aide : « On ne te demande pas ta date de naissance. Entre-Deux est réservé aux personnes de 15 ans et plus. ») → `age_attested_at` ; ② « J'ai lu et j'accepte les [conditions d'utilisation](/cgu) et la [politique de confidentialité](/confidentialite). » → `terms_accepted_at`. Erreur si ① décochée : « Entre-Deux est réservé aux 15 ans et plus. » Les deux horodatages sont posés par le serveur (déjà fait par les triggers). |
| Ne pas faire | Ne pas stocker de date de naissance ni de pièce d'identité ; ne pas pré-cocher ; ne pas fusionner l'attestation d'âge avec l'acceptation des CGU. |
| Protection des 15-17 ans | Comme on ne sait pas qui est mineur, protections **par défaut pour tous** : messages privés entre amis seulement (déjà), contenus invisibles sans compte (déjà), pas de lecture automatique des vidéos (déjà), pas de géolocalisation précise (la ville est déclarative). Recommandé (non obligatoire pour une micro/petite entreprise, art. 19 DSA) : profil et posts « amis seulement » proposés par défaut, pas de notification push la nuit. |
| Compte d'un moins de 15 ans signalé | Motif de signalement « Personne de moins de 15 ans » (MODÉRATION) → suppression du compte avec exposé des motifs (art. 17 DSA). |
| À revoir si | L'éditeur cesse d'être une micro ou petite entreprise (l'art. 28 §1 DSA s'appliquerait : méthode d'assurance de l'âge plus fiable) ou si une loi française compatible avec le droit de l'UE entre en vigueur. |

### D2 — Formulaire d'offre d'emploi « bons plans taff » (agent FIL)

Sources : code du travail [L5331-1 à L5331-6](https://www.legifrance.gouv.fr/codes/section_lc/LEGITEXT000006072050/LEGISCTA000006178156/),
[L5332-1 à L5332-5](https://www.legifrance.gouv.fr/codes/section_lc/LEGITEXT000006072050/LEGISCTA000006178157/), L5334-1 (sanction : 1 an et 37 500 €),
[L5321-3](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000031643464), [L1142-1](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006900801) ;
code pénal [225-1 à 225-4](https://www.legifrance.gouv.fr/codes/section_lc/LEGITEXT000006070719/LEGISCTA000006165298/).

| Champ (`job_offers`) | Règle | Libellé / aide proposés |
|---|---|---|
| `contract` | obligatoire | « Type de contrat » |
| `title` (≤ 80) | obligatoire, **en français** (L5331-4 : pas d'offre rédigée en langue étrangère ; un terme étranger sans équivalent doit être décrit en français) | « Intitulé du poste » — aide : « En français. Ex. : Préparateur·rice de commandes » |
| `company` (≤ 60) | **obligatoire** : pas d'offre anonyme sur Entre-Deux (sinon l'employeur devrait communiquer son identité au directeur de la publication, L5332-2). Si `contract = 'interim'` : libellé « Agence d'intérim » et affichage « {company} · entreprise de travail temporaire » (L5332-3). | « Employeur » — aide : « Le nom de l'entreprise qui recrute (ou de l'agence d'intérim). » |
| `city` (≤ 50) | obligatoire, exact (L5331-3 : lieu de travail) | « Ville du poste » |
| `salary` (≤ 40) | facultatif, mais exact s'il est donné (L5331-3 : rémunération) | « Salaire (facultatif) » — ex. « 11,88 €/h brut » |
| `description` (≤ 800) | obligatoire, en français, sans critère discriminatoire ni limite d'âge maximale (L5331-2, L1142-1, CP 225-2 3° et 5°) | « Description » — placeholder : « Missions, horaires, conditions… » |
| `url` (https) | facultatif ; recommandé quand le membre relaie une offre (source) | « Lien vers l'offre d'origine (facultatif) » |
| `contact` (≤ 120) | facultatif | « Comment postuler » — aide : « Lien ou e-mail de l'employeur. Jamais de numéro de téléphone d'une autre personne. » |
| `expires_at` | 30 j par défaut, 90 j max (déjà en base) | « L'offre disparaît automatiquement le {date}. » |
| `created_at` | **date de publication affichée** sur la carte et le détail (L5332-1 : offre datée) | « Publiée le 4 déc. » |

- **Case obligatoire non pré-cochée avant publication** (validée par zod côté Server Action, non stockée) :
  « Je certifie que cette offre est réelle et exacte, qu'elle est gratuite pour les candidat·es et qu'elle ne contient
  aucun critère discriminatoire (âge, sexe, origine, situation de famille, handicap…). »
- **Encart permanent au-dessus du formulaire** : « Une offre doit être réelle et à jour, indiquer l'employeur, être en
  français, ne fixer ni limite d'âge ni critère discriminatoire, et rester gratuite pour les candidats (aucun frais,
  kit, formation payante). Les offres qui ne respectent pas ces règles sont retirées. » + lien `/cgu#offres`.
- **Encart sécurité sur `/taff` et le détail d'une offre** : « Un vrai employeur ne te demandera jamais d'argent. Ne
  donne ni copie de pièce d'identité ni coordonnées bancaires avant d'avoir rencontré l'employeur ou signé un contrat.
  Un doute ? Signale l'offre. » + `ReportButton` (motif `arnaque`).
- Pas de champ « sexe », « âge maximum », « nationalité » ; pas de filtre de recherche sur ces critères.
- Optionnel : avertissement **non bloquant** à l'auteur si le texte contient « ans maximum », « moins de NN ans »,
  « homme uniquement », « femme uniquement », « frais », « caution », « kit », « Western Union »… (un blocage
  automatique serait un outil de modération à déclarer dans les CGU, art. 14 DSA ; seul le filtre de termes **D6**
  bloque, et il est déclaré).

### D3 — Formulaire `/signaler` (art. 16 DSA) et exposé des motifs (art. 17 DSA) (agent MODÉRATION)

Source : [règlement (UE) 2022/2065 (DSA)](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:32022R2065), art. 16, 17 et 18 ; LCEN [art. 6](https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000049577522).

**Formulaire `/signaler` (ouvert à tous, sans compte ; table `public_notices`)** — accessible depuis le pied de page :

| Champ | Règle | Texte proposé |
|---|---|---|
| `target_url` | obligatoire (art. 16 §2 b) | « Adresse exacte du contenu » — aide : « Copie le lien du post, du profil, du groupe ou de l'offre (Partager → Copier le lien). » Accepter les URL du site et les chemins `/post/…`, `/u/…`, `/groupes/…`, `/taff/…`. |
| `reason` | obligatoire | Liste : « Terrorisme ou apologie du terrorisme » · « Abus sexuel sur mineur » · « Haine, discrimination » · « Harcèlement, menaces » · « Arnaque, fausse offre d'emploi » · « Atteinte à la vie privée, photo intime ou diffusée sans accord » · « Usurpation d'identité » · « Vente de produits illicites » · « Atteinte au droit d'auteur » · « Personne de moins de 15 ans » · « Autre contenu illégal ». |
| `details` | obligatoire (art. 16 §2 a) | « Pourquoi ce contenu est-il illégal ? » — aide : « Explique précisément ; cite la loi si tu la connais. » |
| `reporter_name`, `reporter_email` | **obligatoires**, **sauf** si le motif est « Abus sexuel sur mineur » (exception art. 16 §2 c : infractions des art. 3 à 7 de la directive 2011/93/UE) → alors « (facultatif) » | « Ton nom » / « Ton e-mail » — aide : « Pour t'envoyer l'accusé de réception et la décision. » |
| `good_faith` | case obligatoire non pré-cochée (art. 16 §2 d) | « Je déclare de bonne foi que les informations et allégations de ce signalement sont exactes et complètes. » |

- Sous le bouton : « Présenter un contenu comme illicite en sachant que c'est faux, pour le faire retirer, est puni
  d'un an d'emprisonnement et de 15 000 € d'amende (art. 6 de la loi n° 2004-575). »
- Encadré : « Danger immédiat : 17 ou 112 (SMS : 114). Tu peux aussi signaler à [PHAROS](https://www.internet-signalement.gouv.fr).
  Harcèlement : 3018. Enfant en danger : 119. »
- Mention d'information RGPD courte sous le formulaire (finalité, durée 6 mois / 1 an, lien `/confidentialite`).
- Anti-abus : limite globale déjà en base (300/24 h) + champ « pot de miel » ; pas de captcha tiers (CSP).
- **Après envoi** : page de confirmation ; si un e-mail est fourni, **accusé de réception sans retard** puis
  **notification de la décision** avec les voies de recours (art. 16 §5) ; si un outil automatisé a servi, le dire
  (art. 16 §6). `public_notices` n'a pas de colonne de décision : ajouter `decision_note text` (BACKEND) ou envoyer
  l'e-mail de décision au moment du traitement.
- **Signalement in-app** (`ReportButton`, agent FIL) : motifs existants + texte « En signalant, tu déclares de bonne foi
  que ton signalement est exact. » Le membre voit la décision dans `/moderation` (déjà prévu).
- Notices concernant un contenu manifestement illicite des catégories de l'art. 6 IV A de la LCEN (terrorisme, haine,
  pédocriminalité, harcèlement sexuel, traite, proxénétisme, etc.) : **informer promptement les autorités** (PHAROS) —
  prévoir une case « Transmis aux autorités le … » dans `/admin`. Menace pour la vie ou la sécurité : **informer
  immédiatement** police / gendarmerie (17) — art. 18 DSA.

**Exposé des motifs (art. 17 DSA)** — obligatoire pour tout retrait, restriction de visibilité, suspension ou
suppression de compte, au plus tard quand la mesure s'applique, dès lors que l'on a un moyen de contact électronique
(toujours le cas pour un membre). Il n'est pas dû pour le spam commercial trompeur de grande ampleur ni pour
l'exécution d'une injonction d'une autorité (art. 9). Modèle à générer dans `moderation_actions.statement`
(≤ 2000 caractères) et à afficher dans `/moderation` + notification :

```
Décision : {retrait du contenu | restriction de visibilité | avertissement | suspension du compte jusqu'au {date} | suppression du compte}
Portée : tout le service Entre-Deux{, pendant {durée}}.
Contenu concerné : {type} publié le {date} — « {extrait} ».
Faits : {description précise des faits}. Cette décision fait suite {à un signalement | à une vérification de l'équipe}.
Fondement : {« Contenu illicite » : {texte de loi, ex. article 225-2 du code pénal} — {pourquoi le contenu est illicite au regard de ce texte}
            | « Règles d'Entre-Deux » : {CGU, article « Règles de publication » / Règles de la communauté, rubrique « … »} — {explication}}.
Décision prise par une personne de l'équipe de modération, sans outil automatisé.
Tes recours : tu peux demander un réexamen en répondant à cette décision ou en écrivant à {site.dsaContact.email}
dans les 6 mois ; tu peux saisir le tribunal compétent ; et si tu estimes qu'Entre-Deux ne respecte pas le règlement
sur les services numériques, déposer une plainte auprès de l'Arcom : https://www.arcom.fr/alertez-nous
```

Colonnes recommandées (BACKEND) pour structurer ces éléments : `ground_type` (`illegal` | `terms`), `ground_reference`
(texte), `automated` (booléen, défaut `false`). Identité du signaleur : jamais divulguée, sauf stricte nécessité.

### D4 — Pas de bandeau cookies (agents DESIGN, INTÉGRATION)

Seuls des traceurs **exemptés de consentement** sont utilisés : cookies d'authentification Supabase (`sb-…-auth-token`,
`…-code-verifier`) et cookie de thème `ed-theme`. Les [lignes directrices de la CNIL (délibération n° 2020-091)](https://www.cnil.fr/sites/default/files/atoms/files/lignes_directrices_de_la_cnil_sur_les_cookies_et_autres_traceurs.pdf)
exemptent les traceurs d'authentification (y compris de sécurité de l'authentification) et de personnalisation de
l'interface attendue par l'utilisateur (art. 82 de la [loi n° 78-17](https://www.legifrance.gouv.fr/loda/id/JORFTEXT000000886460)).
La [recommandation consolidée de janvier 2026](https://www.cnil.fr/sites/default/files/2026-01/recommandation_cookies_consolidee.pdf)
recommande d'en informer les utilisateurs : c'est l'objet de `/cookies`. **Toute mesure d'audience, vidéo intégrée,
pixel ou script tiers ajouté plus tard devra être revu** (consentement ou configuration exemptée).

### D5 — DSA : articles applicables (tous)

Entre-Deux est un service d'hébergement et une **plateforme en ligne** (diffusion au public des contenus des membres).
Tant que l'éditeur est une **micro ou petite entreprise** au sens de la [recommandation 2003/361/CE](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:32003H0361)
(moins de 50 personnes et CA ou bilan ≤ 10 M€), l'art. 19 DSA exclut la section 3 (art. 20 à 28) sauf l'art. 24 §3,
et l'art. 15 §2 exclut les rapports de transparence.

| Applicable | Non applicable tant que micro/petite entreprise |
|---|---|
| art. 6 (responsabilité de l'hébergeur), 8, 9-10 (injonctions), **11** (point de contact autorités), **12** (point de contact utilisateurs), **14** (CGU : modération expliquée), **16** (notification et action), **17** (exposé des motifs), **18** (soupçons d'infraction grave), **24 §3** (communiquer le nombre moyen mensuel de destinataires actifs à l'Arcom ou à la Commission sur demande) | art. 15 (rapports de transparence), 20 (système interne de réclamation), 21 (règlement extrajudiciaire), 22 (signaleurs de confiance), 23 (suspension des abus), 24 §1-2 et §5, 25 (interfaces trompeuses), 26-27 (publicité, recommandation), 28 (protection des mineurs) |

Réserve : le DSA vise les services « normalement fournis contre rémunération » (directive 2015/1535) ; l'application à un
service totalement gratuit et non commercial est discutable (**non vérifié**) — on applique le DSA par prudence.
L'Arcom est le coordinateur pour les services numériques en France (plainte art. 53 : [arcom.fr/alertez-nous](https://www.arcom.fr/alertez-nous)).

### D6 — Filtre automatique de termes (agents API-MOBILE, MODÉRATION)

Ajouté le 10/12/2026 pour l'appli iPhone. Les App Review Guidelines d'Apple, règle 1.2, demandent aux applis de
contenus créés par les utilisateurs « A method for filtering objectionable material from being posted to the app »
([developer.apple.com/app-store/review/guidelines](https://developer.apple.com/app-store/review/guidelines/), lu le
06/12/2026). Le filtre est en base, donc il s'applique aussi au site.

- **Ce qu'il fait** : refuse à l'envoi (erreur `content_filtered`) un texte de membre qui contient un terme de
  `public.moderation_terms`. Le texte est d'abord normalisé : minuscules, accents retirés, chiffres-leurres remplacés,
  séparateurs entre les lettres ignorés. La comparaison se fait par mot entier : un terme n'est jamais reconnu à
  l'intérieur d'un autre mot, ce qui évite les faux positifs. Champs filtrés : posts, commentaires, messages, offres, profil (pseudo, nom, bio,
  recherche, ville), groupes (adresse, nom, description), titre de conversation. Détails : `docs/handoff/BACKEND.md`.
- **Ce qu'il ne fait pas** : il ne retire aucun contenu publié, ne sanctionne aucun compte, ne transmet rien aux
  modérateurs et n'enregistre pas le texte refusé.
- **Liste** : 26 termes et expressions sans ambiguïté (injures racistes, antisémites et homophobes, slogans nazis,
  menaces de mort ou de viol). Elle est tenue par la modération avec la clé `service_role` et n'est pas lisible par
  les membres. Chaque ajout doit être un terme qui n'a **aucun** usage légitime, sinon il bloquerait aussi des
  témoignages (« on m'a traité de … »). La modération humaine reste la règle.
- **DSA art. 14 §1** : les CGU doivent décrire « les politiques, procédures, mesures et outils utilisés à des fins de
  modération des contenus, y compris la prise de décision fondée sur des algorithmes et le réexamen par un être
  humain » ([EUR-Lex, CELEX:32022R2065](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:32022R2065)).
  Fait le 10/12/2026 :
  - `/cgu`, article « Règles de publication » : paragraphe sur le filtre ;
  - `/cgu`, « Comment nous modérons » : outils automatiques et recours auprès d'une personne via `site.dsaContact` ;
  - `/regles`, rubrique « Zéro haine » : le même filtre, expliqué au tutoiement.
- **Éditeur / COMPTES** : cet ajout est une modification des CGU à annoncer aux membres (art. 14 §2), avec le
  mécanisme d'information prévu au § 3.
- **À vérifier par le juriste** :
  - le refus d'un texte avant publication est-il une « restriction » qui exige un exposé des motifs (art. 17) ?
    Aujourd'hui, la personne voit seulement « Ton texte contient un terme refusé par nos règles. Reformule-le. »,
    sans le terme en cause ni les voies de recours ;
  - la liste de départ (`supabase/migrations/20261206000800_mobile_api.sql`) doit être relue.

### D7 — Données gardées sur le téléphone par l'appli iPhone (coordinateur)

Ajouté le 10/12/2026. L'appli (`../entre-deux-mobile`, `docs/FONCTIONNALITES.md` §4 et §5) garde sur l'appareil
seulement, sans jamais les envoyer au serveur :
- « Mon suivi » (candidatures, notes, dates de relance) ;
- les favoris d'offres ;
- la liste de contrôle d'entretien ;
- le thème choisi.

Les rappels de relance sont des notifications locales programmées par le téléphone : aucun jeton push, aucun serveur.

- **Fait** : `/confidentialite`, nouvelle rubrique « L'application iPhone » (mise à jour du 10/12/2026). Le même jour,
  la rubrique « Ce que nous ne faisons pas » a été corrigée pour mentionner le filtre de termes (D6).
- **À vérifier par le juriste** : l'éditeur n'a aucun accès à ces données. Reste à confirmer qu'elles sortent bien
  du registre des traitements et de l'export art. 15 / 20. Notre lecture : elles en sortent, parce que l'éditeur ne
  les traite pas. Ce n'est pas vérifié.
- **Article 82 de la loi Informatique et Libertés** (lecture ou écriture d'informations sur le terminal) :
  - stocker ces données sert uniquement une fonction demandée par la personne ;
  - l'exemption de consentement de l'art. 82 couvre en principe ce cas (« strictement nécessaire à la fourniture
    d'un service de communication en ligne à la demande expresse de l'utilisateur ») ;
  - à confirmer par le juriste.

---

## 1. Tableau des obligations

Légende de la dernière colonne : **Agent** = ce qu'un agent doit implémenter ; **Éditeur** = ce que le propriétaire doit faire avant publication.

### 1.1 Identification de l'éditeur et des hébergeurs

| Obligation | Source | Réponse du produit / qui fait quoi |
|---|---|---|
| Publier : personne physique → nom, prénoms, domicile, téléphone (+ n° RCS/RNE si immatriculé) ; personne morale → dénomination, siège, téléphone, n° d'immatriculation, capital social ; directeur de la publication ; hébergeur : nom, adresse, téléphone ; le cas échéant, prestataires de stockage | [LCEN art. 1-1 I](https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000049568614) (créé par la loi SREN n° 2024-449, art. 48) ; sanction art. 1-2 : 1 an et 75 000 € ([LCEN](https://www.legifrance.gouv.fr/loda/id/JORFTEXT000000801164)) | `/mentions-legales` lit `src/config/site.ts`. **Éditeur** : remplir tous les `À_COMPLÉTER`. Conseil : une personne physique doit publier son domicile → préférer une structure (association, société) ou une domiciliation ; l'anonymat de l'art. 1-1 II (éditeur non professionnel) est déconseillé pour une plateforme qui doit publier des points de contact. |
| Directeur de la publication = la personne physique éditrice, ou le représentant légal de la personne morale | [Loi n° 82-652, art. 93-2](https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000033971722) (règles d'âge : vérifiées seulement via recherche, **non vérifié** sur le texte) | **Éditeur** : `site.publicationDirector`. |
| Hébergeurs | Vercel Inc., 440 N Barranca Avenue #4133, Covina, CA 91723, USA ([privacy notice](https://vercel.com/legal/privacy-notice)) ; Supabase Pte. Ltd., 65 Chulia Street #38-02/03, OCBC Centre, Singapore 049513 ([terms](https://supabase.com/terms)) | Déjà dans `site.ts`. **Éditeur** : numéros de téléphone des deux hébergeurs introuvables sur leurs pages officielles → à obtenir (support) ou à faire valider par le juriste. |

### 1.2 Hébergeur de contenus : DSA, LCEN, contenus terroristes

| Obligation | Source | Réponse du produit / qui fait quoi |
|---|---|---|
| Points de contact uniques autorités (langues : français + une langue largement comprise) et utilisateurs (pas uniquement automatisés) | DSA art. 11, 12 | `site.dsaContact` (français, anglais) affiché dans `/mentions-legales` et `/cgu`. **Éditeur** : créer une adresse lue par une personne. |
| CGU décrivant restrictions, outils et procédures de modération ; informer des modifications importantes | DSA art. 14 §1-2, §4 | `/cgu` (articles Règles de publication, Modération, Mesures), y compris le filtre automatique de termes (voir **D6**). **Agent COMPTES/INTÉGRATION** : mécanisme d'information (notification / e-mail) en cas de modification importante. |
| Notification et action, accusé de réception, décision notifiée | DSA art. 16 | Voir **D3**. **Agent MODÉRATION**. |
| Exposé des motifs | DSA art. 17 | Voir **D3** (modèle). **Agents MODÉRATION, BACKEND**. |
| Informer les autorités d'une menace pour la vie ou la sécurité | DSA art. 18 | Procédure dans `/admin` (MODÉRATION) ; **Éditeur** : désigner qui appelle le 17 / signale à PHAROS. |
| Retrait du contenu manifestement illicite dès connaissance (sinon perte de l'exonération) | DSA art. 6 ; LCEN [art. 6](https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000049577522) | File `/admin` traitée chaque jour ; **Éditeur** : astreinte de modération. |
| Informer promptement les autorités des contenus des infractions listées signalés (terrorisme, haine, pédocriminalité, harcèlement sexuel…) ; sanction : 1 an et 250 000 € | LCEN art. 6 IV A | Case « Transmis à PHAROS » dans `/admin` (MODÉRATION). |
| Faux signalement : 1 an et 15 000 € | LCEN art. 6 | Mention sous `/signaler` et dans `/mentions-legales`. |
| Retrait sur demande administrative (terrorisme, pédocriminalité…) | LCEN [art. 6-1](https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000049581650) | **Éditeur** : contact surveillé (même adresse). |
| Injonction de retrait de contenu terroriste : retrait **sous 1 heure** ; point de contact public ; politique dans les CGU ; conservation 6 mois ; rapport annuel avant le 1er mars si mesure prise ; information de l'auteur | [Règlement (UE) 2021/784](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:32021R0784) art. 3 §3, 15, 7, 6, 11 ; art. 14 §5 (menace imminente) | `/cgu` et `/mentions-legales`. **Éditeur** : alertes e-mail sur téléphone pour l'adresse de contact ; procédure écrite. **BACKEND** : outil service_role de retrait immédiat + conservation 6 mois. |
| Conservation des données d'identification des auteurs : identité civile (dont e-mail) 5 ans après la fin du contrat ; identifiant/pseudonyme 1 an après la clôture du compte ; données techniques de création de contenu 1 an ; uniquement les données effectivement collectées | LCEN art. 6 ; [décret n° 2021-1362](https://www.legifrance.gouv.fr/jorf/id/JORFTEXT000044228912) (art. 2, 5, 6) ; [décret n° 2026-920](https://www.legifrance.gouv.fr/jorf/id/JORFTEXT000054945173) (injonction de conservation d'un an, en vigueur au 21 octobre 2026) | **BACKEND** : à la suppression d'un compte, archiver `(user_id, email, username, deleted_at)` dans `private.legal_retention` (e-mail purgé à 5 ans, pseudo à 1 an), sans accès client. Collecte d'IP lors des publications : décision à prendre avec le juriste (**non vérifié** : portée exacte de l'obligation quand l'IP n'est pas collectée par l'application). |
| Nombre moyen mensuel de destinataires actifs sur demande | DSA art. 24 §3 | **BACKEND** : pouvoir calculer un agrégat mensuel (ex. `last_seen_on date` par profil, ou compteur agrégé). |

### 1.3 Données personnelles (RGPD, loi Informatique et Libertés)

| Obligation | Source | Réponse du produit / qui fait quoi |
|---|---|---|
| Information des personnes (identité, finalités, bases légales, destinataires, transferts, durées, droits, réclamation CNIL) | [RGPD](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:32016R0679) art. 12-13 | `/confidentialite`. |
| Bases légales : compte, profil, publications, amis, messagerie, notifications, e-mails de service = **contrat** (6.1.b) ; modération = **obligation légale** (DSA, LCEN — 6.1.c) + **intérêt légitime** (6.1.f) ; sécurité/anti-abus = intérêt légitime ; conservation LCEN = obligation légale | RGPD art. 6 | Registre `docs/legal/registre-des-traitements.md`. Aucun traitement fondé sur le consentement. |
| Durées de conservation limitées | RGPD art. 5 §1 e ; CNIL : comptes inactifs ([2 ans, avec prévenance](https://www.cnil.fr/fr/achat-de-contenus-numeriques-quelle-duree-de-conservation-des-comptes-inactifs)) ; journaux ([recommandation journalisation](https://www.cnil.fr/fr/la-cnil-publie-une-recommandation-relative-aux-mesures-de-journalisation) : 6 mois à 1 an) | Voir § 2 (BACKEND). |
| Droits (accès, rectification, effacement, limitation, portabilité, opposition) ; réponse en 1 mois | RGPD art. 12, 15-21 | Export JSON (`export_my_data`) et suppression dans `/parametres` (COMPTES) ; adresse `site.privacy.email`. |
| Registre des activités de traitement — la dérogation < 250 salariés ne joue pas (traitements non occasionnels) | RGPD art. 30 §5 ; [CNIL](https://www.cnil.fr/fr/RGPD-le-registre-des-activites-de-traitement) | Registre pré-rempli. **Éditeur** : compléter et tenir à jour. (Le projet « Omnibus » de relèvement du seuil n'est pas publié au JOUE : **non vérifié**.) |
| AIPD : **probablement requise** — au moins deux critères du CEPD (personnes vulnérables : 15-17 ans ; données très personnelles : messages privés ; échelle) | RGPD art. 35 ; [liste CNIL des traitements soumis à AIPD](https://www.cnil.fr/sites/default/files/atoms/files/liste-traitements-aipd-requise.pdf) | **Éditeur** : réaliser l'AIPD avant lancement ([outil PIA de la CNIL](https://www.cnil.fr/fr/outil-pia-telechargez-et-installez-le-logiciel-de-la-cnil)). |
| DPO : **non obligatoire** (pas de suivi régulier et systématique à grande échelle comme activité de base, pas de données sensibles à grande échelle) | RGPD art. 37 | `site.privacy.dpo = null` ; désignation facultative. |
| Sous-traitants : contrat art. 28 | RGPD art. 28 | **Vercel** : le [DPA](https://vercel.com/legal/dpa) ne couvre que les offres **Pro et Enterprise** → **pas d'offre Hobby en production**. **Supabase** : [DPA](https://supabase.com/legal/customer-resources/data-processing-addendum) intégré aux conditions (toutes offres). **Prestataire SMTP** : DPA à signer. |
| Transferts hors UE | RGPD art. 44-46 ; [CCT 2021/914](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:32021D0914) ; [décision d'adéquation UE-États-Unis 2023/1795](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:32023D1795) | CCT incorporées aux DPA Vercel et Supabase. **Éditeur** : choisir des régions UE — Vercel : fonctions en `cdg1` (Paris) ou `fra1` (Francfort), la région par défaut étant `iad1` (Washington) ([doc](https://vercel.com/docs/regions)) ; Supabase : région précise `eu-west-3` (Paris) ou `eu-central-1` (Francfort), pas la région générique « Europe » ([doc](https://supabase.com/docs/guides/platform/regions)). Même zone pour les deux. Recopier dans `site.dataRegions`. |
| Âge du consentement : 15 ans | [loi n° 78-17 art. 45](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000037823135) ; CNIL, [8 recommandations mineurs](https://www.cnil.fr/fr/la-cnil-publie-8-recommandations-pour-renforcer-la-protection-des-mineurs-en-ligne) | Voir **D1** ; information compréhensible par un jeune (encarts « En bref »). |
| Sécurité, violations notifiées sous 72 h | RGPD art. 32-34 | RLS, URL signées, clés serveur (BACKEND). **Éditeur** : procédure de gestion des violations. |

### 1.4 Cookies — voir **D4**.

### 1.5 E-mails transactionnels (lien magique)

| Obligation | Source | Réponse |
|---|---|---|
| Pas de consentement pour les e-mails strictement liés au service, sans contenu promotionnel ; information à la collecte | [CNIL, communication électronique](https://www.cnil.fr/fr/communication-electronique-quelles-regles) | Base : contrat. Aucun contenu marketing. **Éditeur** : prestataire SMTP personnalisé, le SMTP par défaut de Supabase étant « not meant for production use » et limité ([doc](https://supabase.com/docs/guides/auth/auth-smtp)) ; préférer un prestataire hébergeant les données dans l'UE ; DPA ; compléter `site.emailProvider`. |

### 1.6 Offres d'emploi — voir **D2**.

### 1.7 Accessibilité

| Obligation | Source | Applicabilité |
|---|---|---|
| Accessibilité numérique (RGAA) | [Loi n° 2005-102, art. 47](https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000047293300/2023-09-11/) ; décret n° 2019-768 | **Non applicable** : vise les organismes publics et les entreprises au-delà d'un seuil de chiffre d'affaires (250 M€). |
| Acte européen sur l'accessibilité (produits et services, depuis le 28 juin 2025) | [Directive (UE) 2019/882](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:32019L0882) art. 2 §2, art. 4 §5 ; [arrêté du 9 octobre 2023](https://www.legifrance.gouv.fr/jorf/id/JORFTEXT000048178413) | **Probablement non applicable** : liste fermée de services (commerce électronique, services bancaires, communications électroniques…) et microentreprises de services exemptées. Qualification de la messagerie en « communications électroniques » : **non vérifié**. |
| Recommandation | — | Viser volontairement le **RGAA 4.1 niveau AA** (déjà la ligne de DESIGN) ; déclaration d'accessibilité facultative. |

### 1.8 Langue, CGU, consommation

| Obligation | Source | Réponse |
|---|---|---|
| Le français est obligatoire pour la présentation d'un service et ses conditions | [Loi n° 94-665 (Toubon), art. 2](https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000006421210) | Interface et documents en français. |
| Pas de CGV : aucun paiement | — | CGU seulement. L'obligation de [L111-7 du code de la consommation](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000049571125) vise désormais les places de marché et comparateurs → non applicable. |
| Médiation de la consommation | [Code de la consommation, L612-1](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000032224805) | Applicabilité à un service gratuit, éditeur non professionnel : **non vérifié**. `site.consumerMediator` = `À_COMPLÉTER` : le juriste décide (désigner un médiateur, ou `null`). |

---

## 2. Durées de conservation à implémenter (agent BACKEND)

Les durées ci-dessous sont **annoncées dans `/confidentialite`** : elles doivent être réellement appliquées avant le
lancement (tâche planifiée `pg_cron` ou fonction appelée par une route protégée). Les durées « choisies » sont des
propositions proportionnées, à valider par le juriste.

| Donnée | Durée | Nature |
|---|---|---|
| Compte inactif (aucune connexion) | suppression après **2 ans**, e-mail de prévenance ~30 j avant | CNIL (comptes inactifs) |
| Notifications | **3 mois** | choisie |
| Offres expirées (+ `offer_interests`) | effacées **3 mois après `expires_at`** | choisie |
| Signalements classés sans suite (`reports`, `public_notices` `dismissed`) | **6 mois** après `resolved_at` | choisie |
| Signalements suivis d'une mesure + `moderation_actions` (dont `content_snapshot`) | **1 an** après la décision, ou après `suspended_until` si plus tard ; gel en cas de procédure | choisie (cohérente avec LCEN 1 an) |
| Signalements `open` | jamais purgés automatiquement (à traiter) | — |
| `private.rate_limit_events` | ~25 h (déjà) et à la suppression du compte (déjà) | — |
| `private.notice_rate_events` (empreinte HMAC de l'IP, formulaire `/signaler`) | effacée après **24 h** (à chaque notice et par la tâche quotidienne) : **48 h au plus** ; jamais l'IP en clair, jamais liée à la notice | choisie |
| Archive LCEN après suppression de compte | e-mail **5 ans**, pseudo + identifiant **1 an** | décret 2021-1362 |
| Contenus terroristes retirés sur injonction | **6 mois** (gel prolongeable sur demande) | règlement 2021/784 art. 6 |
| Journaux techniques Vercel / Supabase | durée du prestataire (Vercel : 1 h en Hobby, 1 jour en Pro selon la [page Hobby](https://vercel.com/docs/plans/hobby)) ; Supabase : **non vérifié** | — |
| Fichiers Storage orphelins (média d'un post supprimé) | suppression avec la ligne (déjà prévu ?) — à vérifier | — |

---

## 3. Recommandations par agent

- **COMPTES** : D1 (deux cases séparées, textes ci-dessus, `site.minimumAge`) ; liens CGU/confidentialité ouverts
  dans le même onglet ; `/parametres` : export JSON, suppression définitive avec confirmation (texte DESIGN), rappel
  « Pense à télécharger tes données » ; mention à la collecte de l'e-mail : « Ton e-mail sert uniquement à te
  connecter et à te prévenir des décisions importantes concernant ton compte. » ; e-mail de prévenance avant
  suppression d'un compte inactif ; information des membres en cas de modification importante des CGU (art. 14 §2 DSA).
- **FIL** : D2 (champs, case de certification, encarts, date de publication, libellé intérim) ; `ReportButton` avec la
  mention de bonne foi et le motif « Personne de moins de 15 ans » si possible (sinon « autre ») ; liens externes des
  offres `rel="noopener noreferrer nofollow ugc"` (déjà la convention).
- **MODÉRATION** : D3 (formulaire `/signaler`, accusé de réception, notification de la décision, exposé des motifs
  modèle, recours) ; dans `/admin` : case « Transmis aux autorités (PHAROS / 17) », motif « Personne de moins de 15 ans »,
  outil de retrait en moins d'une heure pour une injonction (TCO) ; `/moderation` doit afficher l'exposé complet et le
  moyen de demander un réexamen.
- **BACKEND** : § 2 (purges) ; `private.legal_retention` ; colonnes `ground_type`, `ground_reference`, `automated` dans
  `moderation_actions` ; `decision_note` dans `public_notices` ; agrégat mensuel de destinataires actifs ;
  `export_my_data()` doit inclure profil, posts, commentaires, likes, offres, intérêts, amis, blocages, messages envoyés,
  groupes, signalements envoyés, décisions de modération me concernant.
- **MESSAGES** : rappeler dans l'interface que les messages ne sont pas chiffrés de bout en bout n'est pas obligatoire,
  mais ne jamais promettre le contraire ; un message signalé est copié pour la modération (déjà dans
  `/confidentialite`).
- **DESIGN** : rien de bloquant ; la mise en page des documents utilise les jetons existants
  (`src/components/legal/legal-document.tsx`, créé par JURIDIQUE : à reprendre dans `components/ui` si DESIGN préfère).
- **INTÉGRATION** : ajouter le script `"check:launch": "node scripts/check-launch.mjs"` à `package.json` et l'exécuter
  avant tout déploiement de production (sortie 1 tant qu'il reste un `À_COMPLÉTER`).

---

## 4. Avant la mise en ligne (éditeur)

- [ ] Choisir la structure éditrice (personne physique ou morale) et remplir **tous** les `À_COMPLÉTER` de
      `src/config/site.ts` ; `node scripts/check-launch.mjs` doit répondre OK.
- [ ] Désigner le **directeur de la publication**.
- [ ] Créer l'adresse du **point de contact unique DSA / TCO**, lue par une personne, avec alertes sur téléphone
      (injonction terroriste : retrait sous 1 heure).
- [ ] Créer l'adresse **données personnelles** ; décider d'un DPO (facultatif).
- [ ] **Vercel Pro** (pas Hobby : pas de DPA) ; accepter le DPA ; région des fonctions `cdg1` ou `fra1`.
- [ ] **Supabase** : projet dans `eu-west-3` (Paris) ou `eu-central-1` (Francfort) ; DPA (conditions Supabase).
- [ ] **Prestataire SMTP** personnalisé (UE de préférence), DPA, `site.emailProvider`.
- [ ] Obtenir les **numéros de téléphone** des hébergeurs (non publiés sur leurs pages officielles).
- [ ] Vérifier le statut de **micro/petite entreprise** (sinon : art. 15 et 20 à 28 DSA, dont art. 28 mineurs).
- [ ] Compléter le **registre** (`docs/legal/registre-des-traitements.md`) et réaliser l'**AIPD**.
- [ ] Vérifier que les **durées de conservation** annoncées sont appliquées (§ 2) et que l'archive LCEN existe.
- [ ] Décider de la **médiation de la consommation** avec le juriste (`site.consumerMediator`).
- [ ] Organiser la **modération** : qui traite la file chaque jour, qui transmet à PHAROS, qui appelle le 17.
- [ ] Faire **relire par un professionnel du droit** : CGU, confidentialité, mentions légales, cookies, règles,
      registre, AIPD.
- [ ] Revoir `/cookies` si un outil tiers (mesure d'audience, vidéo intégrée) est ajouté.

---

## 5. Ce que je n'ai pas pu vérifier

- Numéros de téléphone de Vercel Inc. et de Supabase Pte. Ltd. (absents des pages officielles consultées).
- Présence effective de Vercel sur la liste officielle du Data Privacy Framework (site dataprivacyframework.gov non
  lisible sans JavaScript) ; issue du pourvoi C-703/25 P contre l'arrêt T-553/23 (Tribunal de l'UE, 3 septembre 2025,
  recours rejeté) — la décision 2023/1795 reste en vigueur à ma connaissance.
- Durée de conservation des journaux d'authentification et d'API chez Supabase.
- Article L1132-1 du code du travail (non relu : la liste des critères citée vient de l'art. 225-1 du code pénal).
- Règles d'âge du directeur de la publication (art. 93-2 loi n° 82-652) : connues par recherche, texte non relu en entier.
- Applicabilité du DSA à un service entièrement gratuit et non commercial (notion de rémunération).
- Portée exacte de l'obligation de conservation des adresses IP de création de contenu quand l'application ne les
  collecte pas (décret 2021-1362, renouvellement par le décret 2026-920).
- Applicabilité de la médiation de la consommation (L612-1) à un service gratuit.
- Qualification de la messagerie au regard de l'acte européen sur l'accessibilité et détails de la transposition
  française (code de la consommation, décret n° 2023-931) : vérifiés seulement par recherche.
- Statut final du projet de règlement « Omnibus » (seuil du registre art. 30) : non publié au JOUE.
- Statut de « service de plateforme de partage de vidéos » (directive SMA) : vidéo non essentielle → probablement non
  concerné, non analysé en détail.
- Désignation officielle française du canal de notification de l'art. 18 DSA (PHAROS ou autre) : non vérifié ; à défaut,
  police / gendarmerie.
- Filtre de termes (**D6**) : le refus avant publication relève-t-il de l'exposé des motifs de l'art. 17 DSA ? Non
  analysé.
