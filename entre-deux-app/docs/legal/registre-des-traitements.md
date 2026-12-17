# Registre des activités de traitement — Entre-Deux

> Article 30 §1 du [RGPD](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:32016R0679). Pré-rempli par l'agent
> JURIDIQUE le 4 décembre 2026 à partir du code (migrations Supabase, `docs/ARCHITECTURE.md`). **À compléter, valider
> et tenir à jour par l'éditeur** (modèle CNIL : [cnil.fr — le registre](https://www.cnil.fr/fr/RGPD-le-registre-des-activites-de-traitement)).
> La dérogation de l'art. 30 §5 (moins de 250 salariés) ne s'applique pas : les traitements ne sont pas occasionnels.
> Les durées marquées « choisie » sont des propositions à valider ; toutes doivent être **réellement appliquées**
> (voir `docs/CONFORMITE.md` § 2).

## Responsable du traitement

| Champ | Valeur |
|---|---|
| Nom / dénomination | À_COMPLÉTER (= `site.editor.name`) |
| Adresse | À_COMPLÉTER |
| Représentant légal | À_COMPLÉTER |
| Contact données personnelles | À_COMPLÉTER (= `site.privacy.email`) |
| Délégué à la protection des données | Non désigné (facultatif, cf. CONFORMITE § 1.3) — À_COMPLÉTER si désigné |
| Date de création / dernière mise à jour du registre | À_COMPLÉTER |

## Sous-traitants (art. 28) et transferts (art. 44-46)

| Sous-traitant | Rôle | Localisation | Garanties | Contrat |
|---|---|---|---|---|
| Vercel Inc., 440 N Barranca Avenue #4133, Covina, CA 91723, USA | Hébergement du site, fonctions serveur, journaux techniques | Fonctions : région À_COMPLÉTER (`cdg1` ou `fra1` recommandé) ; société et sous-traitants hors UE | CCT 2021/914 incorporées au [DPA](https://vercel.com/legal/dpa) ; adhésion déclarée au DPF UE–États-Unis (non vérifiée sur la liste officielle) | DPA réservé aux offres **Pro / Enterprise** — À_COMPLÉTER (date d'acceptation) |
| Supabase Pte. Ltd., 65 Chulia Street #38-02/03, OCBC Centre, Singapour 049513 | Base de données Postgres, stockage des fichiers, authentification, temps réel | Région À_COMPLÉTER (`eu-west-3` ou `eu-central-1` recommandé) ; accès possibles depuis les États-Unis et Singapour (sous-traitants : [liste](https://supabase.com/legal/customer-resources/subprocessor-list)) | CCT réputées signées à l'acceptation du [DPA](https://supabase.com/legal/customer-resources/data-processing-addendum) | DPA intégré aux conditions — À_COMPLÉTER (date) |
| Prestataire SMTP : À_COMPLÉTER | Envoi des e-mails de connexion et de service | À_COMPLÉTER (UE de préférence) | À_COMPLÉTER | À_COMPLÉTER |

Google et Apple (connexion OAuth) sont des **responsables de traitement distincts** pour leurs propres services, pas des sous-traitants.

## Mesures de sécurité communes (art. 32)

HTTPS + HSTS ; politique de sécurité du contenu (CSP) stricte ; contrôle d'accès en base ligne par ligne (RLS) sur toutes
les tables ; fonctions `security definer` à `search_path` vide ; clé `service_role` uniquement côté serveur ; fichiers
privés servis par URL signées éphémères ; dossiers de stockage cloisonnés par utilisateur ; pas de mot de passe stocké
(OAuth, lien magique PKCE) ; limites de débit en base ; modérateurs listés en base, accès limité aux signalements et
copies ; journal des décisions en ajout seul. À compléter par l'éditeur : gestion des accès aux consoles Vercel/Supabase
(MFA), sauvegardes, procédure de violation de données (notification CNIL sous 72 h, art. 33).

---

## T1 — Comptes et authentification

| Rubrique | Contenu |
|---|---|
| Finalité | Créer le compte, connecter le membre (Google, Apple, lien magique), sécuriser la session, enregistrer l'acceptation des CGU et l'attestation d'âge (15 ans et plus). |
| Base légale | Exécution du contrat (CGU) — art. 6.1.b. |
| Personnes | Membres (15 ans et plus, dont mineurs de 15 à 17 ans). |
| Données | E-mail ; identifiant (uuid) ; fournisseur et données d'identité transmises (nom, photo selon le fournisseur) ; dates de création et de dernière connexion ; `terms_accepted_at`, `age_attested_at`, `onboarded_at`. Pas de date de naissance. |
| Destinataires | Éditeur (administrateurs) ; sous-traitants Supabase, Vercel, SMTP. |
| Transferts | Voir tableau des sous-traitants. |
| Durée | Durée du compte ; compte inactif supprimé après 2 ans sans connexion, après prévenance (CNIL) ; puis archive LCEN (T11). |

## T2 — Profil

| Rubrique | Contenu |
|---|---|
| Finalité | Présenter le membre aux autres membres. |
| Base légale | Contrat — art. 6.1.b. |
| Données | Pseudo, nom affiché, avatar, bio, métier recherché, ville, statut (en recherche, en formation, en poste, autre), `suspended_until`. |
| Destinataires | Membres connectés non bloqués ; éditeur ; sous-traitants. |
| Durée | Jusqu'à modification ou suppression du compte. |

## T3 — Publications et interactions (fil, groupes)

| Rubrique | Contenu |
|---|---|
| Finalité | Publier des posts (texte, photos, vidéo), aimer, commenter, créer et rejoindre des groupes. |
| Base légale | Contrat — art. 6.1.b. |
| Données | `posts`, `post_media` (fichiers `post-media`), `post_likes`, `comments`, `communities`, `community_members`. |
| Destinataires | Membres selon la visibilité (tous les membres / amis / membres du groupe) ; éditeur ; sous-traitants. |
| Durée | Jusqu'à suppression par l'auteur ou suppression du compte (cascade). |

## T4 — Offres d'emploi « bons plans taff »

| Rubrique | Contenu |
|---|---|
| Finalité | Partager des offres d'emploi entre membres, marquer son intérêt. |
| Base légale | Contrat — art. 6.1.b ; respect du code du travail par l'auteur (L5331-1 s.). |
| Données | `job_offers` (contrat, intitulé, employeur, ville, salaire, lien, description, contact, dates), `offer_interests`. |
| Destinataires | Membres connectés non bloqués ; l'auteur voit les membres intéressés ; éditeur ; sous-traitants. |
| Durée | Masquée à expiration (30 j par défaut, 90 j max) ; effacée 3 mois après expiration (choisie). |

## T5 — Amis et blocages

| Rubrique | Contenu |
|---|---|
| Finalité | Gérer les relations entre membres et la protection contre les indésirables. |
| Base légale | Contrat — art. 6.1.b. |
| Données | `friendships` (demandeur, destinataire, statut, dates), `blocks`. |
| Destinataires | Les deux membres concernés (le bloqué n'est pas informé) ; éditeur ; sous-traitants. |
| Durée | Jusqu'au retrait, au déblocage ou à la suppression du compte. |

## T6 — Messagerie privée et groupes de discussion

| Rubrique | Contenu |
|---|---|
| Finalité | Échanger en privé entre amis (1:1 et groupes). |
| Base légale | Contrat — art. 6.1.b. |
| Données | `conversations`, `conversation_members` (dont `last_read_at`), `messages` (texte, photo `message-media`). Données hautement personnelles (critère AIPD). |
| Destinataires | Membres de la conversation uniquement ; l'équipe de modération n'accède qu'à la **copie** d'un message signalé (T8) ; sous-traitants. Pas de chiffrement de bout en bout. |
| Durée | Jusqu'à suppression par l'expéditeur ou suppression de son compte. |

## T7 — Notifications

| Rubrique | Contenu |
|---|---|
| Finalité | Prévenir le membre (demandes d'ami, réactions, invitations, décisions de modération). |
| Base légale | Contrat — art. 6.1.b. |
| Données | `notifications` (destinataire, auteur de l'action, type, contenu concerné, date de lecture). |
| Durée | 3 mois (choisie). |

## T8 — Signalements et modération (DSA)

| Rubrique | Contenu |
|---|---|
| Finalité | Recevoir et traiter les signalements, décider et appliquer des mesures, notifier les personnes (exposé des motifs), informer les autorités lorsque la loi l'impose. |
| Base légale | Obligation légale — art. 6.1.c (règlement (UE) 2022/2065 art. 16-18 ; LCEN art. 6 ; règlement (UE) 2021/784) ; intérêt légitime à faire respecter les CGU — art. 6.1.f. |
| Personnes | Membres signaleurs, membres visés, non-membres signaleurs (`public_notices`), modérateurs. |
| Données | `reports` (signaleur, cible, auteur visé, motif, précisions, `content_snapshot`, statut, décision) ; `moderation_actions` (modérateur, mesure, motif, exposé, durée, copie) ; `public_notices` (nom, e-mail, URL, motif, explication, bonne foi) ; `moderators`. Peut contenir des données relatives à des infractions (art. 10 RGPD : traitement imposé par la loi DSA/LCEN). |
| Destinataires | Modérateurs désignés ; personne concernée (décision la concernant) ; signaleur (décision) ; autorités (PHAROS, police, justice) selon la loi. |
| Durée | Classé sans suite : 6 mois après décision ; mesure prise : 1 an après la décision ou la fin de la suspension (choisie) ; gel si procédure. Contenus terroristes retirés sur injonction : 6 mois (règlement 2021/784 art. 6). |

## T9 — Sécurité et prévention des abus

| Rubrique | Contenu |
|---|---|
| Finalité | Limiter le spam et les abus, sécuriser le service : vérifier le type réel des fichiers envoyés, refuser à l'envoi les textes contenant un terme de la liste de filtrage (injures haineuses, menaces explicites). |
| Base légale | Intérêt légitime — art. 6.1.f. |
| Données | `private.rate_limit_events` (utilisateur, action, date) ; `private.verified_media` (fichier vérifié : bucket, chemin, propriétaire, type réel, empreinte, date) ; journaux techniques Vercel et Supabase (IP, date, requête, navigateur). Le filtre de termes lit le texte au moment de l'envoi sans rien enregistrer : un texte refusé n'est pas stocké en base. La liste `public.moderation_terms` ne contient aucune donnée personnelle. |
| Destinataires | Éditeur (administrateurs) ; sous-traitants. |
| Durée | Journal anti-abus : ~25 h (purge automatique) et à la suppression du compte ; registre des fichiers vérifiés : tant que le fichier est utilisé (post, message, avatar), sinon 24 h (purge quotidienne), et à la suppression du compte ; journaux des prestataires : durée du prestataire (Vercel : 1 h Hobby / 1 jour Pro ; Supabase : À_COMPLÉTER) — au plus 1 an. |

## T10 — E-mails de service

| Rubrique | Contenu |
|---|---|
| Finalité | Lien de connexion, sécurité du compte, décisions de modération, modification des CGU, prévenance avant suppression d'un compte inactif. Aucune prospection. |
| Base légale | Contrat — art. 6.1.b (pas de consentement requis pour des messages non promotionnels : CNIL). |
| Données | E-mail, contenu du message, journaux d'envoi. |
| Destinataires | Prestataire SMTP (À_COMPLÉTER), Supabase Auth. |
| Durée | Journaux d'envoi : durée du prestataire (À_COMPLÉTER). |

## T11 — Conservation légale des données d'identification (LCEN)

| Rubrique | Contenu |
|---|---|
| Finalité | Répondre aux réquisitions judiciaires concernant l'auteur d'un contenu. |
| Base légale | Obligation légale — art. 6.1.c (LCEN art. 6 ; [décret n° 2021-1362](https://www.legifrance.gouv.fr/jorf/id/JORFTEXT000044228912) ; [décret n° 2026-920](https://www.legifrance.gouv.fr/jorf/id/JORFTEXT000054945173)). |
| Données | Après suppression du compte : e-mail ; pseudo et identifiant ; le cas échéant, données techniques liées à la création de contenu (portée à valider avec un juriste). |
| Destinataires | Autorités judiciaires sur réquisition uniquement. |
| Durée | E-mail : 5 ans après la fin du contrat ; pseudo/identifiant : 1 an après la clôture ; données techniques : 1 an. **À implémenter** (`private.legal_retention`, BACKEND). |

## T12 — Exercice des droits et demandes

| Rubrique | Contenu |
|---|---|
| Finalité | Répondre aux demandes d'accès, d'effacement, de portabilité (export JSON), d'opposition, et aux questions. |
| Base légale | Obligation légale — art. 6.1.c (art. 12-22 RGPD). |
| Données | Demande, échanges, justificatif éventuel (seulement en cas de doute raisonnable). |
| Durée | Traitement de la demande + 1 an (preuve de la réponse, choisie). |

## Cookies

Uniquement des traceurs exemptés de consentement (authentification Supabase, thème `ed-theme`) : voir `/cookies`. Pas de
mesure d'audience. Toute évolution doit être inscrite ici.

## Analyse d'impact (AIPD)

Probablement **requise** (critères : personnes vulnérables — mineurs de 15 à 17 ans ; données hautement personnelles —
messages privés ; échelle visée ≤ 50 000 membres). À réaliser avant le lancement avec l'[outil PIA de la CNIL](https://www.cnil.fr/fr/outil-pia-telechargez-et-installez-le-logiciel-de-la-cnil).
Date de réalisation : À_COMPLÉTER.
