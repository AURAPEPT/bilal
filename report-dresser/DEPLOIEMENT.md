# Mettre Report-dresser en ligne sur un VPS

Ce guide installe le site sur un serveur loué (VPS) avec :

- **Docker** : l'application tourne dans un conteneur, avec le Chromium qui fabrique les PDF ;
- **Caddy** : le certificat HTTPS est obtenu et renouvelé tout seul (Let's Encrypt) ;
- un **pare-feu** qui n'ouvre que SSH (22), HTTP (80) et HTTPS (443) ;
- les **mises à jour de sécurité** automatiques d'Ubuntu.

Durée : environ 30 minutes, dont la plus grande partie est l'attente de la commande et du DNS.

Tout ce qui est dans le dossier `deploy/` est prêt à l'emploi :

| Fichier | Rôle |
|---|---|
| `installer-serveur.sh` | installe tout sur un Ubuntu 24.04 neuf ; le relancer met le site à jour |
| `docker-compose.yml` | l'application + Caddy, les données dans des volumes Docker |
| `Caddyfile` | HTTPS automatique devant l'application |
| `.env.example` | modèle des réglages (domaine, mail…) ; le vrai `.env` reste sur le serveur |

## Ce que ça coûte : seul le serveur est payant

| Poste | Coût | Solution |
|---|---|---|
| Serveur (VPS) | **payant**, le plus petit modèle suffit | OVHcloud, gamme VPS (étape 1) |
| Logiciels | gratuit | Ubuntu, Docker, Caddy, Node.js : logiciels libres |
| Certificat HTTPS (cadenas) | gratuit | Let's Encrypt, obtenu et renouvelé tout seul par Caddy |
| Nom de domaine | gratuit | sous-domaine du domaine de l'entreprise, ou adresse gratuite DuckDNS (étape 2) |
| Envoi des mails | gratuit | boîte Office 365 existante, compte Gmail dédié ou offre gratuite de Brevo (étape 5) |
| Sauvegardes | gratuit | sauvegarde de nuit intégrée à l'application + copie téléchargée sur le réseau de l'entreprise (étape 8) |

Aucun abonnement n'est nécessaire en plus du serveur. Les limites des offres gratuites (nombre de mails
par jour, etc.) peuvent changer : vérifiez-les au moment de l'inscription.

---

## 1. Commander le serveur

Il faut au minimum :

- **Système** : Ubuntu 24.04 LTS ;
- **Taille** : 2 vCPU, 2 Go de RAM et 20 Go de disque suffisent. Sur nos essais, l'application consomme
  environ 280 Mo pendant la fabrication d'un PDF et l'image Docker pèse 1,6 Go. Prendre 4 Go de RAM
  laisse de la marge ;
- **Emplacement** : un datacenter **en France** ou dans l'UE, conseillé pour des données clients (RGPD).

Hébergeur conseillé : **OVHcloud**, gamme VPS, en choisissant un datacenter en France. Le plus petit
modèle (VPS-1) suffit largement. Vérifiez sur la page de commande les caractéristiques exactes, le prix
et le prix au renouvellement, qui changent régulièrement. Les options payantes proposées pendant la
commande ne sont pas nécessaires.

Pendant la commande :

1. Choisissez l'image **Ubuntu 24.04**.
2. Si on vous le propose, ajoutez votre **clé SSH**. Sinon, le mot de passe root ou `ubuntu` arrive par
   mail.
3. Notez l'**adresse IPv4** du serveur.

## 2. Nom de domaine (gratuit)

Le site a besoin d'une adresse. Deux solutions gratuites :

**A. Un sous-domaine du domaine de l'entreprise (conseillé)**, par exemple `report.votre-entreprise.fr`.
Il ne coûte rien de plus : demandez au service informatique d'ajouter dans la zone DNS du domaine cet
enregistrement :

| Type | Nom | Valeur |
|---|---|---|
| `A` | `report` | l'adresse IPv4 du VPS |

**B. Une adresse gratuite DuckDNS**, par exemple `report-dresser.duckdns.org`, si un sous-domaine de
l'entreprise n'est pas possible :

1. Sur https://www.duckdns.org, connectez-vous avec un compte Google ou GitHub.
2. Choisissez un nom (`report-dresser`…) et ajoutez-le.
3. Dans la colonne de l'adresse IP, saisissez l'**adresse IPv4 du VPS** et enregistrez.

Le certificat HTTPS gratuit fonctionne avec cette adresse. C'est un service gratuit tenu par des
bénévoles, sans garantie : pour un outil d'entreprise, la solution A est plus sûre.

> N'utilisez pas l'adresse technique fournie par OVHcloud (`vps-….vps.ovh.net`) : la limite de
> certificats gratuits de Let's Encrypt est partagée entre tous les serveurs de ce domaine, le
> certificat risque d'être refusé.

Le changement prend de quelques minutes à quelques heures. Pour vérifier depuis un PC :
`nslookup report.votre-entreprise.fr` (ou votre adresse DuckDNS). La réponse doit être l'adresse du VPS.

> Le certificat HTTPS ne peut être obtenu qu'une fois le DNS en place **et** les ports 80 et 443
> ouverts. Le script ouvre les ports. Si vous lancez l'installation trop tôt, ce n'est pas grave :
> Caddy réessaie tout seul.

## 3. Installer

Connectez-vous au serveur, depuis PowerShell (Windows) ou le Terminal (Mac) :

```bash
ssh ubuntu@ADRESSE_DU_VPS        # ou root@… selon l'hébergeur
```

Puis lancez :

```bash
curl -fsSL https://raw.githubusercontent.com/AURAPEPT/bilal/claude/gracious-pascal-yphy7h/report-dresser/deploy/installer-serveur.sh -o installer.sh
sudo bash installer.sh
```

Le script vous demande le nom de domaine. Il installe tout et démarre le site, ce qui prend quelques
minutes la première fois. À la fin, il affiche :

```
Report-dresser est démarré : https://report.votre-entreprise.fr
Première installation : le code à saisir sur le site est :
code d'installation = XXXXXXXX-XXX
```

Notez ce code. Pour le retrouver plus tard :

```bash
cd /opt/report-dresser/report-dresser/deploy && sudo docker compose logs app | grep "code d'installation"
```

## 4. Premier démarrage sur le site

1. Ouvrez `https://report.votre-entreprise.fr`, saisissez le **code d'installation** et créez le
   compte **administrateur** avec votre adresse mail : c'est elle qui sert à se connecter. Choisissez un
   mot de passe long et unique.
2. Dans **Administration › Modèle Excel**, déposez `Logiciel_VP_VPe_Dcvg_Version_16_SM.xlsm`. Les listes,
   les étalons et les logos sont importés.
3. Conseillé : activez la **double authentification** sur le compte administrateur (menu **Mon profil**).

Ne créez pas encore les comptes des techniciens : il faut d'abord régler l'envoi des mails (étape 5).

## 5. Envoi des mails (indispensable pour les comptes)

Les mails servent à envoyer à chacun le **code qui lui permet de créer son mot de passe**, ainsi que les
rapports aux clients et les rappels. Sans ce réglage, les techniciens ne peuvent pas créer leur mot de
passe. Éditez les réglages sur le serveur :

```bash
sudo nano /opt/report-dresser/report-dresser/deploy/.env
```

Renseignez `SMTP_URL` et `MAIL_FROM`. Trois possibilités gratuites, de la plus professionnelle à la
plus simple :

- **Une boîte Office 365 de l'entreprise** (déjà payée par l'entreprise, rien en plus), par exemple
  une boîte `rapports@…` :
  `SMTP_URL=smtp://rapports%40votre-entreprise.fr:MOTDEPASSE@smtp.office365.com:587`
  et `MAIL_FROM=Report-dresser <rapports@votre-entreprise.fr>`.
  Attention : Microsoft désactive par défaut, **fin décembre 2026**, l'envoi SMTP par identifiant et
  mot de passe pour les tenants existants. L'administrateur Microsoft 365 peut le réactiver pour cette
  boîte. À voir avec le service informatique.
- **Un compte Gmail dédié**, gratuit, par exemple `report.dresser@gmail.com`. Google limite un compte
  personnel à 500 mails par jour, ce qui suffit largement.
  1. Créez le compte, puis activez la **validation en deux étapes** (compte Google › Sécurité).
  2. Créez un **mot de passe d'application** (compte Google › Sécurité › Mots de passe des
     applications) : un code de 16 caractères, à écrire sans espaces.
  3. `SMTP_URL=smtp://report.dresser%40gmail.com:MOTDEPASSEAPPLI@smtp.gmail.com:587`
     et `MAIL_FROM=Report-dresser <report.dresser@gmail.com>` (même adresse que le compte).

  Les clients voient alors une adresse `@gmail.com` comme expéditeur.
- **Brevo**, service d'envoi français, offre gratuite limitée à 300 mails par jour :
  `smtp://IDENTIFIANT:CLE_SMTP@smtp-relay.brevo.com:587`. Pour que les mails n'arrivent pas en spam,
  il faut déclarer le domaine d'expédition chez Brevo (enregistrements SPF/DKIM), ce qui demande un
  domaine à vous (pas une adresse DuckDNS).

Dans l'adresse, un `@` contenu dans l'identifiant s'écrit `%40`, et un caractère spécial du mot de
passe (`@`, `:`, `/`, `#`…) doit aussi être encodé : l'exemple `.env.example` le rappelle.

Puis redémarrez et testez :

```bash
cd /opt/report-dresser/report-dresser/deploy && sudo docker compose up -d
```

Sur le site : **Administration › Mails & rappels › Envoyer un mail de test**.

> Le fichier `.env` contient des mots de passe : il reste **sur le serveur** (droits 600) et ne doit
> jamais être envoyé sur GitHub.

## 6. Créer les comptes

1. **Administration › Utilisateurs › Nouvel utilisateur** : nom, nom imprimé sur les rapports,
   **adresse mail** et rôle. Il n'y a pas de mot de passe à saisir : le compte apparaît « En attente ».
2. Prévenez la personne. Sur la page de connexion, elle clique sur **« Première connexion ou mot de
   passe oublié ? »** et saisit son adresse mail.
3. Elle reçoit un **code à 6 chiffres**, valable 15 minutes. Elle le saisit avec le mot de passe de son
   choix, puis se connecte avec son adresse mail. Le compte passe « Actif ».

En cas d'oubli, le même bouton sert à choisir un nouveau mot de passe. Si l'envoi de mails est en
panne, l'administrateur peut dépanner : fiche de l'utilisateur › **Dépannage : définir un mot de passe
provisoire**. La personne devra le changer à sa connexion.

## 7. Mettre à jour le site

Relancez simplement le script. Il récupère la dernière version du code, reconstruit l'application et la
redémarre sans toucher aux données :

```bash
sudo bash installer.sh
```

Les données, c'est-à-dire la base, le modèle, les logos, les photos et les sauvegardes, sont dans le
volume Docker `report-dresser_app-data`. Elles ne sont pas effacées par une mise à jour.

## 8. Sauvegardes

L'application fait chaque nuit, à 2 h heure de Paris (`BACKUP_HOUR`), une sauvegarde complète. Elle la
**rouvre pour la contrôler** et garde les 14 dernières (`BACKUP_KEEP`). Le résultat est visible dans
**Administration › Sauvegardes**, où l'on peut aussi lancer une sauvegarde et la télécharger.

**Ces sauvegardes sont sur le même serveur.** Si le VPS est perdu, elles le sont aussi. Il faut donc
en garder une copie ailleurs, au choix :

- télécharger régulièrement une sauvegarde depuis **Administration › Sauvegardes** et la ranger sur le
  réseau de l'entreprise ;
- ou copier toutes les sauvegardes sur un PC, avec ces trois commandes lancées depuis le PC :

  ```bash
  ssh ubuntu@ADRESSE_DU_VPS "cd /opt/report-dresser/report-dresser/deploy && sudo docker compose exec -T app tar czf - -C /data backups > ~/rd-sauvegardes.tgz && chmod 600 ~/rd-sauvegardes.tgz"
  scp ubuntu@ADRESSE_DU_VPS:rd-sauvegardes.tgz .
  ssh ubuntu@ADRESSE_DU_VPS "rm ~/rd-sauvegardes.tgz"
  ```

- en plus, la **sauvegarde automatique du VPS** de l'hébergeur protège tout le serveur. Chez OVHcloud,
  l'offre VPS annonce une sauvegarde automatique quotidienne incluse : vérifiez dans l'espace client
  qu'elle est bien active. Les options de sauvegarde plus longues sont payantes et pas indispensables.

Une sauvegarde contient toutes les données des clients : rangez-la dans un endroit protégé.

## 9. Restaurer une sauvegarde

```bash
cd /opt/report-dresser/report-dresser/deploy
sudo docker compose stop app
sudo docker compose run --rm --no-deps app npm run restore --silent                        # liste
sudo docker compose run --rm --no-deps app npm run restore --silent -- 2026-12-16_020000    # restaure
sudo docker compose start app
```

L'ancienne base n'est pas supprimée : elle est gardée à côté sous le nom
`report-dresser.db.avant-restauration-…`.

## 10. En cas de problème

| Commande (dans `/opt/report-dresser/report-dresser/deploy`) | Utilité |
|---|---|
| `sudo docker compose ps` | état des services (`healthy` = l'application répond) |
| `sudo docker compose logs -f app` | journal de l'application |
| `sudo docker compose logs -f caddy` | journal HTTPS (certificat, DNS) |
| `sudo docker compose restart` | redémarrer |

- **Le site ne s'ouvre pas en HTTPS** : vérifiez que le DNS pointe bien sur le VPS (étape 2), puis
  regardez `docker compose logs caddy`. Les ports 80 et 443 doivent aussi être ouverts dans le
  pare-feu de l'hébergeur s'il en propose un.
- **Les mails ne partent pas** : le message d'erreur s'affiche lors du mail de test. En général, c'est
  l'identifiant, le mot de passe ou SMTP AUTH désactivé côté Microsoft (étape 5).
- **Un technicien ne reçoit pas son code** : vérifiez l'adresse dans sa fiche, ses courriers
  indésirables, puis **Administration › Mails & rappels** (historique des envois et erreurs).
- **Pare-feu** : `ufw` n'autorise que 22, 80 et 443. Docker contourne `ufw` pour les ports qu'il
  publie : c'est pourquoi seul Caddy publie des ports, et l'application n'est pas joignable
  directement. N'ajoutez pas de `ports:` au service `app`.

## 11. Avant d'ouvrir aux utilisateurs

- [ ] Site accessible en `https://`, cadenas valide
- [ ] Compte administrateur avec double authentification
- [ ] Modèle Excel importé, un rapport test validé, PDF et Excel vérifiés
- [ ] Mail de test reçu
- [ ] Un compte technicien créé, code reçu, mot de passe choisi et connexion réussie
- [ ] Une sauvegarde téléchargée et rangée hors du serveur
- [ ] Phase pilote avec un ou deux techniciens avant l'ouverture à tous
