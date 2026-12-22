# Mettre Report-dresser en ligne : VPS loué ou serveur à vous

Ce guide installe le site sur un serveur loué (VPS) ou sur un serveur Linux que vous avez déjà, par
exemple chez vous (voir **[Variante : votre propre serveur](#variante--votre-propre-serveur-chez-vous)**).
L'installation met en place :

- **Docker** : l'application tourne dans un conteneur, avec le Chromium qui fabrique les PDF ;
- **Caddy** : le certificat HTTPS est obtenu et renouvelé tout seul (Let's Encrypt) ;
- un **pare-feu** qui n'ouvre que SSH (22), HTTP (80) et HTTPS (443) ;
- les **mises à jour de sécurité** automatiques du système.

Sur un serveur déjà en service, le script ne touche ni aux programmes existants ni à leurs mises à
jour, et il demande avant d'activer le pare-feu.

Durée : environ 30 minutes, dont la plus grande partie est l'attente de la commande et du DNS.

Tout ce qui est dans le dossier `deploy/` est prêt à l'emploi :

| Fichier | Rôle |
|---|---|
| `installer-serveur.sh` | installe tout sur un VPS Ubuntu 24.04 neuf ou sur un serveur Debian, Ubuntu ou Raspberry Pi OS 64 bits ; le relancer met le site à jour |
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

Avec votre propre serveur, l'hébergement ne coûte rien de plus que l'électricité : voir la variante
ci-dessous.

---

## Variante : votre propre serveur (chez vous)

Un serveur Linux qui tourne déjà chez vous peut héberger le site, avec le même script. C'est gratuit,
mais un serveur à la maison demande plus de précautions qu'un VPS. Lisez cette partie en entier, puis
suivez les étapes 3 à 11 en remplaçant les étapes 1 et 2 par ce qui suit.

### Avant tout : l'accord de l'entreprise

Les rapports contiennent des données des clients et les données personnelles des techniciens. Au sens
du RGPD, c'est l'entreprise qui en est responsable : c'est elle qui décide pourquoi et comment elles
sont traitées. Les héberger chez un salarié plutôt que chez un hébergeur professionnel est donc **sa
décision**. Obtenez l'accord écrit de la direction ou du service informatique avant d'y mettre de vraies
données.

### Ce qu'il faut

| Condition | Pourquoi |
|---|---|
| Linux **64 bits** : Debian 12 ou 13, Ubuntu 24.04, Raspberry Pi OS **64 bits**. `dpkg --print-architecture` doit afficher `amd64` ou `arm64` | Docker ne publie plus de nouvelles versions majeures pour Raspberry Pi OS 32 bits |
| 2 Go de RAM et 10 Go libres conseillés | fabrication des PDF ; l'image Docker pèse 1,6 Go |
| Serveur allumé 24 h/24 | sinon le site est coupé |
| Une adresse **IPv4 publique non partagée** | sinon le serveur est injoignable depuis internet (voir ci-dessous) |
| Fibre conseillée | les pages, les PDF et les photos partent par le débit montant de la box |
| Ports 80 et 443 libres sur le serveur | Caddy en a besoin pour le HTTPS ; le script vérifie et s'arrête sinon |

**L'adresse IPv4 est-elle partagée ?** Certains opérateurs partagent une même adresse IPv4 entre
plusieurs abonnés. Dans ce cas, le site ne peut pas être joint de l'extérieur.

- Dans l'interface de la box, regardez l'adresse IPv4 « internet » (WAN). Si elle est comprise entre
  `100.64.0.0` et `100.127.255.255`, elle est partagée par l'opérateur (CGNAT).
- **Freebox** : Free peut partager une adresse publique en répartissant les ports entre abonnés. Dans
  Freebox OS (État de la Freebox › Internet), une plage de ports réduite, au lieu de 0 à 65535, indique
  une adresse partagée. Demandez alors une adresse dédiée dans l'espace abonné : **Ma Freebox ›
  Demandez une adresse IP V4 fixe full-stack**, puis redémarrez la Freebox 30 minutes après. La page
  d'aide de Free n'indique pas de prix : vérifiez dans votre espace abonné. En cas de déménagement, il
  faut refaire la demande.
- **Box 4G/5G** : l'adresse est souvent partagée. Renseignez-vous auprès de l'opérateur.

### Régler la box

1. **Adresse locale fixe** : réservez une adresse IP locale au serveur (bail DHCP statique), par
   exemple `192.168.1.20`. À la fin de l'installation, le script affiche l'adresse locale du serveur.
2. **Redirection de ports** : redirigez vers cette adresse les ports **80 (TCP)** et **443 (TCP, et
   UDP si la box le permet)**, et rien d'autre.
   - N'utilisez pas l'option **DMZ** de la box : elle envoie **tous** les ports vers le serveur.
   - Ne redirigez pas le port 22 (SSH) : administrez le serveur depuis la maison.

### Nom de domaine et adresse IP qui change

Selon l'opérateur, l'adresse IPv4 de la box peut changer, par exemple après une coupure.

- **DuckDNS, conseillé ici** : créez l'adresse comme à l'étape 2 B, avec l'adresse IPv4 publique de
  la box. Quand le domaine saisi se termine par `.duckdns.org`, le script demande le **jeton (token)**
  de votre compte DuckDNS. Le serveur met ensuite à jour l'adresse IP tout seul, toutes les 5 minutes.
  Le jeton est rangé dans `/etc/report-dresser/duckdns.curl`, lisible par root seulement.
- **Sous-domaine de l'entreprise** : avec un enregistrement `A` si l'adresse de la box ne change
  jamais. Sinon, le service informatique peut créer un enregistrement `CNAME` de
  `report.votre-entreprise.fr` vers votre adresse DuckDNS : le site garde le nom de l'entreprise et
  l'adresse IP se met à jour toute seule. Saisissez alors le nom de l'entreprise dans le script.

### Installer

Comme à l'étape 3, depuis le serveur (en SSH depuis un PC de la maison, ou directement). Sur un serveur
déjà en service, le script :

- ne met pas à jour le système et ne touche pas aux programmes existants : faites vous-même
  `sudo apt update && sudo apt upgrade` régulièrement ;
- demande avant d'activer le pare-feu `ufw`, en listant les ports qui seraient bloqués. **Répondez non
  si vous n'êtes pas sûr** : la box protège déjà le serveur, à condition de ne rediriger que 80 et 443.
  Si `ufw` est déjà actif, le script y ajoute seulement les ports 80 et 443 ;
- s'arrête **avant toute modification** si les ports 80 ou 443 sont déjà utilisés, par exemple par
  un autre site ou par l'interface web d'un logiciel. Il faut alors arrêter ce programme ou le passer sur
  un autre port. Faire cohabiter les deux derrière un même serveur web est possible, mais ce guide ne le
  couvre pas.

Sur un Raspberry Pi, la première construction de l'application prend nettement plus de temps.

### Vérifier depuis l'extérieur

Testez le site depuis un téléphone en 4G/5G, **Wi-Fi coupé**. Certaines box n'arrivent pas à ouvrir leur
propre adresse publique depuis le réseau de la maison, alors que le site fonctionne pour tout le monde à
l'extérieur.

### Les risques à accepter

- **Coupure** de courant, de la box ou d'internet : le site est injoignable. Les techniciens gardent la
  consultation et les brouillons hors ligne, envoyés au retour de la connexion. Un onduleur évite
  l'arrêt brutal du serveur lors d'une micro-coupure.
- **Sécurité** : le serveur est dans votre réseau personnel. Tenez-le à jour, ne redirigez que 80 et
  443 et, si la box le permet, placez-le sur un réseau séparé (réseau invité ou VLAN).
- **Sauvegardes** : il n'y a pas de sauvegarde d'hébergeur. Une copie doit sortir de la maison (vol,
  incendie, panne de disque) : voir l'étape 8, en remplaçant `ubuntu@ADRESSE_DU_VPS` par
  `votre-utilisateur@ADRESSE_LOCALE`. Sur un Raspberry Pi, un SSD est préférable à la carte microSD.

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
ssh ubuntu@ADRESSE_DU_VPS        # ou root@… selon l'hébergeur ; chez vous : l'adresse locale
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

### Installer le classeur Excel comme modèle de référence (conseillé)

Le classeur `Logiciel_VP_VPe_Dcvg_Version_16_SM.xlsm` peut être installé en même temps que le site.
Il devient alors le **modèle de référence** : importé tout seul au premier démarrage, il reste
remplaçable dans **Administration › Modèle Excel**, avec un bouton **« Revenir au modèle de
référence »**. Le fichier reste sur le serveur : il n'est jamais mis dans le dépôt de code (public)
ni envoyé ailleurs.

1. Depuis votre PC, copiez le fichier sur le serveur (PowerShell ou Terminal, dans le dossier du
   fichier) :

   ```bash
   scp Logiciel_VP_VPe_Dcvg_Version_16_SM.xlsm ubuntu@ADRESSE_DU_VPS:/tmp/
   ```

2. Sur le serveur, lancez l'installation avec ce fichier (ou relancez-la si le site est déjà installé) :

   ```bash
   sudo MODELE=/tmp/Logiciel_VP_VPe_Dcvg_Version_16_SM.xlsm bash installer.sh
   rm /tmp/Logiciel_VP_VPe_Dcvg_Version_16_SM.xlsm
   ```

Si un modèle a déjà été importé, il n'est pas remplacé : le nouveau fichier sert seulement au bouton
« Revenir au modèle de référence ».

## 4. Premier démarrage sur le site

1. Ouvrez `https://report.votre-entreprise.fr`, saisissez le **code d'installation** et créez le
   compte **administrateur** avec votre adresse mail : c'est elle qui sert à se connecter. Choisissez un
   mot de passe long et unique.
2. Dans **Administration › Modèle Excel**, vérifiez que le modèle de référence est là (installé à
   l'étape 3). Sinon, déposez `Logiciel_VP_VPe_Dcvg_Version_16_SM.xlsm` depuis un PC : les listes, les
   étalons et les logos sont importés.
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
- **Le script s'arrête : « ports 80 ou 443 déjà utilisés »** : un autre programme du serveur les
  occupe. Rien n'a été installé : voir la variante « votre propre serveur ».
- **Serveur chez vous, le site ne répond pas de l'extérieur** : vérifiez l'adresse IPv4 non partagée et
  la redirection des ports 80 et 443, en testant depuis un téléphone en 4G/5G. Pour DuckDNS :
  `sudo /usr/local/sbin/report-dresser-duckdns && echo OK` met à jour l'adresse tout de suite, et
  `journalctl -t report-dresser-duckdns` affiche les échecs.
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
- [ ] Serveur chez vous : accord écrit de l'entreprise, site testé en 4G/5G Wi-Fi coupé
- [ ] Phase pilote avec un ou deux techniciens avant l'ouverture à tous
