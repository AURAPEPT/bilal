/*
 * MODÈLE À FAIRE RELIRE PAR UN PROFESSIONNEL DU DROIT AVANT PUBLICATION.
 *
 * Politique de confidentialité d'Entre-Deux (agent JURIDIQUE).
 * Bases : règlement (UE) 2016/679 (RGPD) art. 5, 6, 12 à 22, 28, 32 à 34, 44 à 46 ;
 * loi n° 78-17 (Informatique et Libertés) art. 45 et 82 ; LCEN (loi n° 2004-575) art. 6 et
 * décret n° 2021-1362 du 20 octobre 2021 (conservation des données d'identification).
 * Les durées annoncées ici DOIVENT être réellement appliquées (tâches de purge : voir
 * docs/CONFORMITE.md et docs/legal/registre-des-traitements.md) avant la mise en ligne.
 */
import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { site } from '@/config/site'
import {
  Bullets,
  Callout,
  DataTable,
  ExternalLink,
  InternalLink,
  LegalPage,
  LegalSection,
  LegalSubsection,
  SiteEmail,
  SiteValue,
  type TocEntry,
} from '@/components/legal/legal-document'

export const metadata: Metadata = {
  title: 'Politique de confidentialité',
  description:
    'Quelles données Entre-Deux utilise, pourquoi, combien de temps, qui y a accès et comment exercer vos droits.',
}

const UPDATED = '2026-12-10'

const TOC = [
  { id: 'essentiel', title: 'L’essentiel' },
  { id: 'responsable', title: 'Qui est responsable de vos données' },
  { id: 'traitements', title: 'Données, finalités et durées' },
  { id: 'conservation-legale', title: 'Conservations imposées par la loi' },
  { id: 'destinataires', title: 'Qui peut voir ou recevoir vos données' },
  { id: 'transferts', title: 'Hébergement et transferts hors de l’Union européenne' },
  { id: 'securite', title: 'Sécurité' },
  { id: 'droits', title: 'Vos droits' },
  { id: 'mineurs', title: 'Si vous avez entre 15 et 18 ans' },
  { id: 'appli', title: 'L’application iPhone' },
  { id: 'emails', title: 'Les e-mails que nous envoyons' },
  { id: 'modifications', title: 'Modifications de cette politique' },
] as const satisfies readonly TocEntry[]

const CONTRACT = 'Exécution du contrat (CGU), art. 6.1.b du RGPD'

const PROCESSING_ROWS: readonly (readonly ReactNode[])[] = [
  [
    'Créer votre compte et vous connecter',
    <>
      Adresse e-mail, identifiant technique, mode de connexion (Google, Apple, lien ou code par e-mail) et, selon
      le fournisseur, nom et photo qu’il transmet&nbsp;; dates de création et de dernière connexion&nbsp;; dates
      d’acceptation des CGU et d’attestation d’âge.
    </>,
    CONTRACT,
    <>
      Jusqu’à la suppression du compte. Un compte sans connexion depuis 2&nbsp;ans est supprimé, après un
      e-mail de prévenance.
    </>,
  ],
  [
    'Afficher votre profil aux membres',
    'Pseudo, nom affiché, photo, bio, métier recherché, ville, statut (en recherche, en formation…).',
    CONTRACT,
    'Jusqu’à leur modification ou la suppression du compte.',
  ],
  [
    'Publier et interagir',
    'Posts, photos et vidéos, mentions « j’aime », commentaires, groupes et adhésions, offres d’emploi et marques d’intérêt (« intéressé·e »).',
    CONTRACT,
    <>
      Jusqu’à leur suppression par vous ou la suppression du compte. Les offres d’emploi sont masquées à
      leur expiration (30&nbsp;jours par défaut, 90 au plus) et effacées 3&nbsp;mois plus tard.
    </>,
  ],
  [
    'Amis et blocages',
    'Demandes d’ami, liste d’amis, membres bloqués.',
    CONTRACT,
    'Jusqu’au retrait, au déblocage ou à la suppression du compte.',
  ],
  [
    'Messages privés et groupes de discussion',
    'Messages, photos envoyées, membres des conversations, date de dernière lecture.',
    CONTRACT,
    'Jusqu’à la suppression du message par son auteur ou la suppression du compte de l’auteur.',
  ],
  [
    'Notifications',
    'Type de notification, membre à l’origine, contenu concerné, date de lecture.',
    CONTRACT,
    '3 mois.',
  ],
  [
    'Traiter les signalements et modérer',
    <>
      Auteur du signalement, contenu visé et copie de ce contenu au moment du signalement, motif,
      précisions, décision, exposé des motifs, modérateur. Formulaire ouvert aux non-membres&nbsp;: nom et
      e-mail (facultatifs dans certains cas), adresse du contenu, explication, déclaration de bonne foi.
    </>,
    <>
      Obligation légale (art. 6.1.c du RGPD&nbsp;: articles 16 et 17 du règlement (UE) 2022/2065, article 6
      de la LCEN) et intérêt légitime à faire respecter les CGU et protéger les membres (art. 6.1.f).
    </>,
    <>
      Signalement classé sans suite&nbsp;: 6&nbsp;mois après la décision. Signalement suivi d’une mesure et
      décisions de modération&nbsp;: 1&nbsp;an après la décision (ou après la fin de la suspension, si elle est
      plus tardive). Plus longtemps seulement en cas de procédure en cours.
    </>,
  ],
  [
    'Sécurité et lutte contre le spam',
    <>
      Journal des actions soumises à une limite (type d’action, date)&nbsp;; pour le formulaire de
      signalement ouvert aux non-membres, empreinte chiffrée de l’adresse IP (l’adresse elle-même n’est pas
      enregistrée) et date d’envoi&nbsp;; journaux techniques des hébergeurs (adresse IP, date et heure,
      ressource demandée, navigateur).
    </>,
    'Intérêt légitime à sécuriser le service et à empêcher les abus (art. 6.1.f du RGPD).',
    <>
      Journal anti-spam&nbsp;: environ 1&nbsp;jour. Empreinte de l’adresse IP du formulaire de
      signalement&nbsp;: 48&nbsp;heures au plus. Journaux techniques&nbsp;: durée courte fixée par les
      hébergeurs, 1&nbsp;an au plus.
    </>,
  ],
  [
    'Répondre à vos demandes et à l’exercice de vos droits',
    'Votre message, nos échanges, éventuels justificatifs.',
    'Obligation légale (articles 12 à 22 du RGPD) ou intérêt légitime à vous répondre.',
    'Le temps de traiter la demande, puis 1 an pour garder la preuve de notre réponse.',
  ],
  [
    'Vous envoyer les e-mails de service',
    'Adresse e-mail, contenu du message, journal d’envoi.',
    CONTRACT,
    'Journal d’envoi conservé par notre prestataire d’e-mails selon sa durée technique.',
  ],
]

function emailProvider(): ReactNode {
  return (
    <>
      <SiteValue value={site.emailProvider.name} label="prestataire d’envoi des e-mails" /> (
      <SiteValue value={site.emailProvider.address} label="adresse du prestataire" /> — données traitées&nbsp;:{' '}
      <SiteValue value={site.emailProvider.location} label="pays de traitement" />)
    </>
  )
}

function dpoContact(): ReactNode {
  const dpo = site.privacy.dpo
  if (dpo === null) {
    return (
      <p>
        Aucun délégué à la protection des données n’a été désigné (ce n’est pas obligatoire pour ce
        service)&nbsp;; pour toute question, écrivez à l’adresse ci-dessus.
      </p>
    )
  }
  return (
    <p>
      Délégué à la protection des données&nbsp;: <SiteValue value={dpo.name} label="nom du délégué" />,{' '}
      <SiteEmail email={dpo.email} label="e-mail du délégué" />.
    </p>
  )
}

export default function ConfidentialitePage() {
  return (
    <LegalPage
      eyebrow="Informations légales"
      title="Politique de confidentialité"
      lead={`Quelles données ${site.name} utilise, pourquoi, combien de temps, qui y a accès, et comment garder la main dessus.`}
      updated={UPDATED}
      toc={TOC}
    >
      <LegalSection toc={TOC} id="essentiel">
        <Callout title="En bref">
          <Bullets>
            <li>Nous collectons seulement ce qui sert à faire fonctionner le réseau. Pas de date de naissance.</li>
            <li>Aucune publicité, aucun profilage publicitaire, aucune revente de données.</li>
            <li>
              Vos publications sont visibles des seuls membres connectés (ou de vos seuls amis, si vous le
              choisissez)&nbsp;; rien n’est visible sans compte.
            </li>
            <li>
              Vos messages privés ne sont pas lus par l’équipe. Seule la copie d’un message qu’un membre
              signale est examinée.
            </li>
            <li>
              Vous pouvez télécharger vos données et supprimer votre compte à tout moment depuis les
              paramètres.
            </li>
          </Bullets>
        </Callout>
      </LegalSection>

      <LegalSection toc={TOC} id="responsable">
        <p>
          Le responsable du traitement est l’éditeur du service&nbsp;:{' '}
          <SiteValue value={site.editor.name} label="nom ou dénomination de l’éditeur" />,{' '}
          <SiteValue value={site.editor.address} label="adresse de l’éditeur" />.
        </p>
        <p>
          Contact pour vos données personnelles&nbsp;:{' '}
          <SiteEmail email={site.privacy.email} label="adresse dédiée aux données personnelles" />.
        </p>
        {dpoContact()}
      </LegalSection>

      <LegalSection toc={TOC} id="traitements">
        <p>
          Pour chaque usage de vos données, voici ce que nous utilisons, sur quel fondement du règlement général
          sur la protection des données (RGPD, article 6) et pendant combien de temps.
        </p>
        <DataTable
          caption="Données traitées, finalités, bases légales et durées de conservation"
          headers={['Pourquoi', 'Quelles données', 'Fondement', 'Combien de temps']}
          rows={PROCESSING_ROWS}
        />
        <p className="text-sm text-muted">
          Les informations obligatoires sont signalées dans les formulaires. Ne publiez pas d’informations
          sensibles (santé, religion, opinions…) que vous ne souhaitez pas partager avec d’autres membres.
        </p>
        <LegalSubsection title="Ce que nous ne faisons pas">
          <Bullets>
            <li>Pas de publicité ni de traceurs publicitaires ou de mesure d’audience.</li>
            <li>
              Pas de décision entièrement automatisée produisant des effets juridiques à votre égard (article 22
              du RGPD)&nbsp;: seules des limites anti-spam et un filtre de termes interdits s’appliquent
              automatiquement (un texte qui contient un terme de la liste est refusé avant publication, et vous
              pouvez le reformuler).
            </li>
            <li>Pas de vente ni de location de données, pas d’utilisation de vos contenus pour entraîner une IA.</li>
          </Bullets>
        </LegalSubsection>
      </LegalSection>

      <LegalSection toc={TOC} id="conservation-legale">
        <p>
          En tant qu’hébergeur de contenus, l’éditeur doit conserver certaines données permettant d’identifier
          les personnes qui ont publié un contenu, pour répondre aux demandes de la justice (article 6 de la loi
          n° 2004-575 du 21 juin 2004 et{' '}
          <ExternalLink href="https://www.legifrance.gouv.fr/jorf/id/JORFTEXT000044228912">
            décret n° 2021-1362 du 20 octobre 2021
          </ExternalLink>
          ). Après la suppression de votre compte, sont ainsi conservés dans une archive séparée, accessible
          uniquement pour répondre à une réquisition&nbsp;:
        </p>
        <Bullets>
          <li>votre adresse e-mail, pendant 5&nbsp;ans&nbsp;;</li>
          <li>votre pseudo et l’identifiant de votre compte, pendant 1&nbsp;an&nbsp;;</li>
          <li>
            le cas échéant, les données techniques de connexion liées à la publication d’un contenu (adresse
            IP, date et heure), pendant 1&nbsp;an à compter de la publication.
          </li>
        </Bullets>
        <p>
          Ces données ne servent à rien d’autre. La copie d’un contenu signalé et les décisions de modération
          suivent les durées du tableau ci-dessus.
        </p>
      </LegalSection>

      <LegalSection toc={TOC} id="destinataires">
        <Bullets>
          <li>
            <strong>Les autres membres</strong> voient votre profil et vos publications selon la visibilité que
            vous choisissez (tous les membres ou vos amis), sauf les membres que vous avez bloqués. Les messages
            ne sont visibles que des participants de la conversation.
          </li>
          <li>
            <strong>L’équipe de modération</strong>, désignée par l’éditeur, accède aux signalements et aux
            copies des contenus signalés, et à rien d’autre.
          </li>
          <li>
            <strong>Nos sous-traitants</strong>, qui traitent les données uniquement sur nos instructions, dans
            le cadre d’un contrat conforme à l’article 28 du RGPD&nbsp;: Vercel Inc. (hébergement du site et des
            fonctions serveur), Supabase Pte. Ltd. (base de données, fichiers, authentification, temps réel),
            et pour l’envoi des e-mails&nbsp;: {emailProvider()}.
          </li>
          <li>
            <strong>Google ou Apple</strong>, si vous choisissez de vous connecter avec eux&nbsp;: ils traitent
            alors vos données sous leur propre responsabilité, selon leurs politiques de confidentialité.
          </li>
          <li>
            <strong>Les autorités</strong> (justice, police, autorités administratives), uniquement lorsque la
            loi nous y oblige.
          </li>
        </Bullets>
      </LegalSection>

      <LegalSection toc={TOC} id="transferts">
        <p>
          Les données sont hébergées dans l’Union européenne&nbsp;: fonctions serveur dans la région{' '}
          <SiteValue value={site.dataRegions.vercelFunctions} label="région choisie dans Vercel" />, base de
          données et fichiers dans la région{' '}
          <SiteValue value={site.dataRegions.supabase} label="région choisie dans Supabase" />.
        </p>
        <p>
          Nos prestataires sont toutefois des sociétés situées hors de l’Union européenne (Vercel Inc. aux
          États-Unis, Supabase Pte. Ltd. à Singapour), qui peuvent, avec leurs propres sous-traitants, accéder
          aux données depuis l’étranger (support, maintenance, sécurité). Ces transferts sont encadrés par les
          clauses contractuelles types adoptées par la Commission européenne (
          <ExternalLink href="https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:32021D0914">
            décision d’exécution (UE) 2021/914
          </ExternalLink>
          ), intégrées à leurs accords de traitement des données. Vercel indique en outre adhérer au cadre de
          protection des données UE–États-Unis (
          <ExternalLink href="https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:32023D1795">
            décision d’adéquation (UE) 2023/1795
          </ExternalLink>
          ).
        </p>
        <p>
          Vous pouvez obtenir une copie de ces garanties en écrivant à{' '}
          <SiteEmail email={site.privacy.email} label="adresse dédiée aux données personnelles" />.
        </p>
      </LegalSection>

      <LegalSection toc={TOC} id="securite">
        <Bullets>
          <li>Connexion chiffrée (HTTPS) sur tout le site.</li>
          <li>Pas de mot de passe à retenir ni à stocker&nbsp;: connexion par Google, Apple, ou lien ou code envoyé par e-mail.</li>
          <li>
            Règles d’accès appliquées par la base de données pour chaque ligne&nbsp;: un membre ne peut lire que ce
            qu’il a le droit de voir.
          </li>
          <li>Photos et vidéos privées servies par des liens temporaires.</li>
          <li>Accès de l’équipe limité au strict nécessaire, clés techniques conservées côté serveur.</li>
        </Bullets>
        <p>
          Les messages privés sont protégés par ces règles d’accès mais ne sont pas chiffrés de bout en bout.
          En cas de violation de données présentant un risque pour vous, nous prévenons la CNIL dans les
          72&nbsp;heures et vous informons si le risque est élevé (articles 33 et 34 du RGPD).
        </p>
      </LegalSection>

      <LegalSection toc={TOC} id="droits">
        <p>Vous disposez à tout moment des droits suivants sur vos données&nbsp;:</p>
        <Bullets>
          <li>
            <strong>accès</strong> et <strong>portabilité</strong>&nbsp;: téléchargez vos données (format JSON)
            depuis les paramètres&nbsp;;
          </li>
          <li>
            <strong>rectification</strong>&nbsp;: modifiez votre profil à tout moment&nbsp;;
          </li>
          <li>
            <strong>effacement</strong>&nbsp;: supprimez un contenu, ou votre compte depuis les paramètres
            (sous réserve des conservations imposées par la loi)&nbsp;;
          </li>
          <li>
            <strong>opposition</strong> aux traitements fondés sur l’intérêt légitime, et{' '}
            <strong>limitation</strong> d’un traitement&nbsp;;
          </li>
          <li>
            définir des <strong>directives sur le sort de vos données après votre décès</strong>.
          </li>
        </Bullets>
        <p>
          Pour toute demande, écrivez à{' '}
          <SiteEmail email={site.privacy.email} label="adresse dédiée aux données personnelles" />. Nous
          répondons dans un délai d’un mois, qui peut être prolongé de deux mois pour une demande complexe
          (article 12 du RGPD)&nbsp;; nous vous demanderons un justificatif seulement en cas de doute raisonnable
          sur votre identité.
        </p>
        <p>
          Si vous estimez que vos droits ne sont pas respectés, vous pouvez adresser une réclamation à la
          Commission nationale de l’informatique et des libertés (CNIL)&nbsp;:{' '}
          <ExternalLink href="https://www.cnil.fr/fr/plaintes">cnil.fr/fr/plaintes</ExternalLink>.
        </p>
      </LegalSection>

      <LegalSection toc={TOC} id="mineurs">
        <p>
          {site.name} est ouvert à partir de {site.minimumAge}&nbsp;ans. Si vous avez moins de 18&nbsp;ans&nbsp;:
        </p>
        <Bullets>
          <li>vous pouvez exercer vous-même tous les droits décrits ci-dessus&nbsp;; un parent peut aussi nous écrire&nbsp;;</li>
          <li>
            nous ne vous demandons pas votre date de naissance, seulement de confirmer que vous avez au moins{' '}
            {site.minimumAge}&nbsp;ans&nbsp;;
          </li>
          <li>
            ce que vous postez est vu par d’autres membres&nbsp;: évitez d’y mettre votre adresse, votre
            téléphone, le nom de votre établissement ou des photos que vous ne voudriez pas voir circuler&nbsp;;
          </li>
          <li>
            un problème, un message qui vous met mal à l’aise&nbsp;? Bloquez, signalez, et parlez-en à un adulte
            de confiance ou au <strong>3018</strong> (gratuit, anonyme).
          </li>
        </Bullets>
      </LegalSection>

      <LegalSection toc={TOC} id="appli">
        <p>
          L’application iPhone utilise le même compte et les mêmes données que le site&nbsp;: tout ce qui est
          décrit plus haut s’y applique. Elle ajoute des fonctions dont les données restent{' '}
          <strong>uniquement sur votre téléphone</strong>&nbsp;:
        </p>
        <Bullets>
          <li>
            «&nbsp;Mon suivi&nbsp;» (vos candidatures, notes et dates de relance), vos offres favorites, la liste de
            contrôle d’entretien et votre choix de thème. Ces données ne nous sont jamais envoyées&nbsp;: nous n’y
            avons pas accès et elles ne figurent donc pas dans l’export de vos données. Elles sont effacées si
            vous supprimez l’application, ou depuis Paramètres &gt; Compte.
          </li>
          <li>
            Les rappels de relance sont des notifications programmées par votre téléphone lui-même, sans passer
            par nos serveurs. L’autorisation vous est demandée au premier rappel&nbsp;; vous pouvez la refuser.
          </li>
          <li>
            Votre session de connexion est conservée chiffrée sur le téléphone (clé gardée dans le trousseau
            d’iOS).
          </li>
          <li>
            L’application n’accède à vos photos, à l’appareil photo ou au micro que lorsque vous choisissez
            d’ajouter une photo ou une vidéo.
          </li>
        </Bullets>
      </LegalSection>

      <LegalSection toc={TOC} id="emails">
        <p>
          Nous vous écrivons uniquement pour le fonctionnement du service&nbsp;: lien de connexion, sécurité de
          votre compte, décisions de modération vous concernant, réponse à vos demandes, changements importants
          des CGU, fermeture d’un compte inactif. Ces e-mails ne contiennent pas de publicité&nbsp;; ils ne
          nécessitent donc pas votre consentement préalable. Nous n’envoyons pas de newsletter.
        </p>
      </LegalSection>

      <LegalSection toc={TOC} id="modifications">
        <p>
          Nous mettons cette politique à jour quand le service ou la loi évoluent. La date de mise à jour figure
          en haut de la page&nbsp;; en cas de changement important, vous êtes prévenu·e dans l’application ou par
          e-mail. Les cookies sont détaillés sur la page <InternalLink href="/cookies">cookies</InternalLink>.
        </p>
      </LegalSection>
    </LegalPage>
  )
}
