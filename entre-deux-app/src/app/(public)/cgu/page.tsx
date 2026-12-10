/*
 * MODÈLE À FAIRE RELIRE PAR UN PROFESSIONNEL DU DROIT AVANT PUBLICATION.
 *
 * Conditions générales d'utilisation d'Entre-Deux (agent JURIDIQUE). Service gratuit, sans
 * publicité ni paiement : pas de conditions générales de vente.
 * Principales bases : règlement (UE) 2022/2065 (DSA) art. 14, 16, 17 ; règlement (UE) 2021/784
 * (contenus terroristes) art. 3, 6, 7 ; LCEN (loi n° 2004-575) art. 6 ; code du travail
 * L5331-1 à L5334-1, L5321-3, L1142-1 ; code pénal 225-1 et 225-2 ; loi n° 78-17 art. 45 ;
 * loi n° 94-665 (Toubon) art. 2. Âge minimum et choix : docs/CONFORMITE.md.
 * Les informations de l'éditeur viennent de src/config/site.ts.
 */
import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { site } from '@/config/site'
import {
  Bullets,
  Callout,
  ExternalLink,
  InternalLink,
  LegalPage,
  LegalSection,
  LegalSubsection,
  SiteEmail,
  SiteUrl,
  SiteValue,
  type TocEntry,
} from '@/components/legal/legal-document'

export const metadata: Metadata = {
  title: 'Conditions d’utilisation',
  description:
    'Les règles du jeu d’Entre-Deux : âge minimum, compte, publications, offres d’emploi, modération, signalements et recours.',
}

const UPDATED = '2026-12-10'

const TOC = [
  { id: 'essentiel', title: 'L’essentiel en bref' },
  { id: 'objet', title: 'Objet et acceptation' },
  { id: 'service', title: 'Le service' },
  { id: 'acces', title: 'Accès et âge minimum' },
  { id: 'compte', title: 'Votre compte' },
  { id: 'publication', title: 'Règles de publication' },
  { id: 'offres', title: 'Bons plans taff : les offres d’emploi' },
  { id: 'moderation', title: 'Modération et signalements' },
  { id: 'mesures', title: 'Mesures, décisions et recours' },
  { id: 'contenus', title: 'Vos contenus' },
  { id: 'responsabilite', title: 'Responsabilités' },
  { id: 'donnees', title: 'Données personnelles et cookies' },
  { id: 'modification', title: 'Modification des conditions' },
  { id: 'resiliation', title: 'Suppression du compte et fin du service' },
  { id: 'litiges', title: 'Droit applicable et litiges' },
  { id: 'contact', title: 'Contact' },
] as const satisfies readonly TocEntry[]

function Mediator(): ReactNode {
  const mediator = site.consumerMediator
  if (mediator === null) return null
  return (
    <p>
      Si vous êtes consommateur ou consommatrice et que votre réclamation écrite n’a pas abouti, vous
      pouvez recourir gratuitement au médiateur de la consommation suivant&nbsp;:{' '}
      <SiteValue value={mediator.name} label="nom du médiateur de la consommation" /> (
      <SiteUrl url={mediator.website} label="site du médiateur" />
      ), conformément à l’
      <ExternalLink href="https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000032224805">
        article L612-1 du code de la consommation
      </ExternalLink>
      .
    </p>
  )
}

export default function CguPage() {
  const age = site.minimumAge
  return (
    <LegalPage
      eyebrow="Informations légales"
      title="Conditions générales d’utilisation"
      lead={`Les règles qui s’appliquent à toutes les personnes qui utilisent ${site.name}. Prenez cinq minutes pour les lire : elles protègent tout le monde.`}
      updated={UPDATED}
      toc={TOC}
    >
      <LegalSection toc={TOC} id="essentiel">
        <Callout title="En résumé (le texte complet fait foi)">
          <Bullets>
            <li>
              {site.name} est un réseau d’entraide gratuit, sans publicité, pour les jeunes qui cherchent du
              travail.
            </li>
            <li>Il faut avoir au moins {age}&nbsp;ans pour créer un compte.</li>
            <li>
              Vous êtes responsable de ce que vous publiez. Respect, bienveillance et légalité&nbsp;: les{' '}
              <InternalLink href="/regles">règles de la communauté</InternalLink> s’appliquent partout.
            </li>
            <li>
              Une offre d’emploi doit être réelle, exacte, en français, non discriminatoire et gratuite pour
              les candidats.
            </li>
            <li>
              Tout contenu peut être signalé. Une personne de l’équipe examine chaque signalement et chaque
              décision vous est expliquée, avec la possibilité de la contester.
            </li>
            <li>Vous gardez la propriété de vos contenus et pouvez supprimer votre compte à tout moment.</li>
          </Bullets>
        </Callout>
      </LegalSection>

      <LegalSection toc={TOC} id="objet">
        <p>
          Les présentes conditions générales d’utilisation (les «&nbsp;CGU&nbsp;») encadrent l’accès au service{' '}
          {site.name} et son utilisation. Le service est édité par{' '}
          <SiteValue value={site.editor.name} label="nom ou dénomination de l’éditeur" /> (l’«&nbsp;éditeur&nbsp;»,
          «&nbsp;nous&nbsp;»), dont les coordonnées figurent dans les{' '}
          <InternalLink href="/mentions-legales">mentions légales</InternalLink>.
        </p>
        <p>
          En créant un compte, vous acceptez les CGU et les{' '}
          <InternalLink href="/regles">règles de la communauté</InternalLink>, qui en font partie. Les CGU sont
          rédigées en français. Elles restent consultables à tout moment depuis le pied de page.
        </p>
      </LegalSection>

      <LegalSection toc={TOC} id="service">
        <p>{site.name} permet à ses membres de&nbsp;:</p>
        <Bullets>
          <li>publier des posts (texte, photos, vidéo), les aimer et les commenter&nbsp;;</li>
          <li>partager et consulter des «&nbsp;bons plans taff&nbsp;» (intérim, CDD, CDI, alternance, saisonnier)&nbsp;;</li>
          <li>ajouter des amis, échanger en messages privés et en groupes de discussion&nbsp;;</li>
          <li>créer et rejoindre des groupes thématiques&nbsp;;</li>
          <li>signaler un contenu, bloquer un membre, exporter et supprimer ses données.</li>
        </Bullets>
        <p>
          Le service est <strong>gratuit</strong>. Il ne contient ni publicité, ni fonctionnalité payante, et vos
          données ne sont pas vendues. Le fil est chronologique&nbsp;: aucun algorithme ne choisit ce que vous
          voyez.
        </p>
        <p>
          {site.name} n’est ni une agence d’emploi, ni un recruteur, ni un intermédiaire dans l’embauche. Nous
          ne garantissons pas l’obtention d’un emploi et ne vérifions pas toutes les offres publiées par les
          membres (voir l’article «&nbsp;Bons plans taff&nbsp;»).
        </p>
        <p>
          Nous pouvons faire évoluer les fonctionnalités, interrompre temporairement le service pour maintenance
          ou sécurité, et faisons nos meilleurs efforts pour qu’il reste disponible.
        </p>
      </LegalSection>

      <LegalSection toc={TOC} id="acces">
        <LegalSubsection title={`Avoir au moins ${age} ans`}>
          <p>
            Le service est réservé aux personnes âgées d’<strong>au moins {age}&nbsp;ans</strong>. À l’inscription,
            vous attestez sur l’honneur avoir cet âge. Nous enregistrons uniquement la date de cette attestation,
            pas votre date de naissance.
          </p>
          <p>
            Si nous apprenons qu’un compte appartient à une personne de moins de {age}&nbsp;ans, nous le
            supprimons. Un parent ou un proche peut nous le signaler à l’adresse indiquée dans l’article
            «&nbsp;Contact&nbsp;».
          </p>
          <p>
            Si vous avez entre {age} et 18&nbsp;ans, vous pouvez utiliser le service. Quelques réflexes&nbsp;: ne
            partagez pas votre adresse ni votre numéro, n’envoyez jamais d’argent ni de photo intime, et parlez
            à un adulte de confiance si un échange vous met mal à l’aise. Le{' '}
            <strong>3018</strong> (gratuit, anonyme) aide les jeunes victimes de harcèlement en ligne.
          </p>
        </LegalSubsection>
        <LegalSubsection title="Créer un compte">
          <p>
            L’inscription se fait avec un compte Google ou Apple, ou avec un lien de connexion envoyé par
            e-mail. Une personne ne peut avoir qu’un seul compte, strictement personnel. Les informations de
            votre profil doivent être exactes&nbsp;: il est interdit de se faire passer pour quelqu’un d’autre.
          </p>
        </LegalSubsection>
      </LegalSection>

      <LegalSection toc={TOC} id="compte">
        <Bullets>
          <li>
            Votre profil (pseudo, nom affiché, photo, bio, métier recherché, ville, statut) est visible par les
            membres connectés, sauf ceux que vous avez bloqués. Le contenu n’est jamais visible sans compte.
          </li>
          <li>
            Vous êtes responsable de l’accès à votre compte&nbsp;: protégez votre boîte e-mail et votre compte
            Google ou Apple. En cas d’accès suspect, écrivez-nous sans attendre.
          </li>
          <li>
            Vous choisissez la visibilité de vos posts (tous les membres ou vos amis seulement). Les messages
            privés ne sont possibles qu’entre amis, et vous pouvez bloquer un membre à tout moment.
          </li>
          <li>
            Depuis les paramètres, vous pouvez télécharger vos données et supprimer définitivement votre
            compte.
          </li>
        </Bullets>
      </LegalSection>

      <LegalSection toc={TOC} id="publication">
        <p>
          Vous êtes responsable de tout ce que vous publiez (posts, commentaires, offres, messages, photos,
          vidéos, nom et description de groupe). Les{' '}
          <InternalLink href="/regles">règles de la communauté</InternalLink> détaillent ce qui est accepté. Sont
          notamment interdits&nbsp;:
        </p>
        <Bullets>
          <li>tout contenu illégal&nbsp;;</li>
          <li>le harcèlement, les menaces, les insultes, l’intimidation, le dénigrement d’une personne&nbsp;;</li>
          <li>
            les contenus haineux ou discriminatoires (origine, sexe, orientation sexuelle, identité de genre,
            handicap, religion, apparence, etc.)&nbsp;;
          </li>
          <li>
            la pornographie, la nudité et les contenus sexuels, toute sexualisation de mineurs, toute
            sollicitation sexuelle&nbsp;;
          </li>
          <li>l’apologie ou la provocation au terrorisme, l’apologie de crimes, l’incitation à la violence&nbsp;;</li>
          <li>
            les arnaques&nbsp;: fausses offres, demande d’argent ou de coordonnées bancaires, recrutement de
            «&nbsp;mules&nbsp;» financières, ventes pyramidales&nbsp;;
          </li>
          <li>
            la publication d’informations personnelles sur autrui (adresse, téléphone, documents) ou de photos
            d’une personne sans son accord&nbsp;;
          </li>
          <li>l’usurpation d’identité, les faux comptes, le spam, les publications automatisées&nbsp;;</li>
          <li>la vente de produits illicites (drogue, armes, faux papiers…)&nbsp;;</li>
          <li>la reprise de contenus dont vous n’avez pas les droits&nbsp;;</li>
          <li>
            toute tentative de contourner la sécurité du service, d’en extraire les données en masse ou d’en
            perturber le fonctionnement.
          </li>
        </Bullets>
        <p>
          Des limites automatiques encadrent le nombre de publications (posts, commentaires, messages, offres,
          demandes d’ami, signalements, groupes) sur une période donnée, pour freiner le spam.
        </p>
        <p>
          Un filtre automatique refuse aussi, au moment de l’envoi, tout texte (publication, commentaire,
          message, offre, profil, groupe, nom de conversation) qui contient un terme d’une courte liste
          d’injures haineuses, de slogans de haine et de menaces explicites, y compris quand ce terme est
          déguisé (chiffres à la place des lettres, points ou espaces entre les lettres). Le texte refusé n’est
          pas publié et vous pouvez le reformuler&nbsp;; l’équipe de modération n’en reçoit pas de copie et ce
          refus n’entraîne, à lui seul, aucune mesure contre votre compte. La liste est tenue par l’équipe de
          modération et n’est pas publiée, pour ne pas faciliter son contournement.
        </p>
      </LegalSection>

      <LegalSection toc={TOC} id="offres">
        <p>
          Tout membre peut publier une offre d’emploi réelle qu’il connaît&nbsp;: la sienne s’il recrute, ou une
          offre qu’il relaie en indiquant sa source. La personne qui publie une offre en est responsable. Elle
          s’engage à respecter le code du travail, en particulier&nbsp;:
        </p>
        <Bullets>
          <li>
            <strong>Une offre réelle et exacte</strong>&nbsp;: aucune mention fausse ou trompeuse sur
            l’existence du poste, l’employeur, la nature du contrat, la description, le salaire, les avantages
            ou le lieu de travail (article L5331-3 du code du travail).
          </li>
          <li>
            <strong>Pas d’offre anonyme</strong>&nbsp;: indiquez le nom de l’employeur. Une agence d’intérim
            indique son nom et sa qualité d’entreprise de travail temporaire (article L5332-3).
          </li>
          <li>
            <strong>En français</strong>&nbsp;: un terme étranger sans équivalent doit être accompagné d’une
            description en français suffisamment précise (article L5331-4).
          </li>
          <li>
            <strong>Aucune discrimination</strong>&nbsp;: une offre ne peut pas être réservée ou fermée en fonction
            de l’origine, du sexe, de la situation de famille, de la grossesse, de l’apparence physique, du
            patronyme, du lieu de résidence, de l’état de santé, du handicap, de l’orientation sexuelle, de
            l’identité de genre, de l’âge, des opinions, des activités syndicales, de la religion ou de tout autre
            critère interdit par l’article 225-1 du code pénal (article 225-2 du code pénal&nbsp;; article L1142-1
            du code du travail pour le sexe et la situation de famille). Aucune limite d’âge maximale n’est
            admise (article L5331-2).
          </li>
          <li>
            <strong>Toujours gratuite pour les candidats</strong>&nbsp;: il est interdit de faire payer une offre
            d’emploi, un entretien, une formation obligatoire, un «&nbsp;kit de démarrage&nbsp;» ou une mise en
            relation (articles L5331-1 et L5321-3 du code du travail).
          </li>
          <li>
            <strong>Datée et à jour</strong>&nbsp;: la date de publication s’affiche automatiquement. Une offre
            expire au bout de 30&nbsp;jours (90&nbsp;jours au plus)&nbsp;; retirez-la dès que le poste est
            pourvu.
          </li>
        </Bullets>
        <p>
          Le non-respect de plusieurs de ces règles est puni par la loi (notamment un an d’emprisonnement et
          37&nbsp;500&nbsp;€ d’amende, article L5334-1 du code du travail). Une offre qui ne les respecte pas est
          retirée.
        </p>
        <Callout tone="warning" title="Conseils de sécurité pour les candidats">
          <Bullets>
            <li>Un vrai employeur ne demande jamais d’argent pour un poste, une formation ou du matériel.</li>
            <li>
              Ne transmettez pas de copie de pièce d’identité ni de coordonnées bancaires avant d’avoir rencontré
              l’employeur ou signé un contrat.
            </li>
            <li>
              Méfiez-vous des salaires trop beaux, des «&nbsp;missions&nbsp;» qui consistent à recevoir ou
              transférer de l’argent ou des colis, et des recruteurs pressés qui veulent continuer sur une autre
              messagerie.
            </li>
            <li>Un doute&nbsp;? Signalez l’offre&nbsp;: l’équipe de modération vérifiera.</li>
          </Bullets>
        </Callout>
      </LegalSection>

      <LegalSection toc={TOC} id="moderation">
        <LegalSubsection title="Signaler un contenu">
          <p>
            Chaque post, commentaire, offre, profil, groupe et message peut être signalé avec le bouton
            «&nbsp;Signaler&nbsp;». Toute personne, même sans compte, peut aussi signaler un contenu illicite avec
            le <InternalLink href="/signaler">formulaire de signalement</InternalLink>, en indiquant l’adresse
            exacte du contenu, les raisons pour lesquelles il est illicite et en confirmant sa bonne foi
            (article 16 du règlement (UE) 2022/2065 sur les services numériques). Un accusé de réception est
            envoyé quand une adresse e-mail est fournie.
          </p>
          <p>
            Lorsqu’un message privé est signalé, une copie de ce seul message est transmise à l’équipe de
            modération&nbsp;: l’équipe ne lit pas vos conversations.
          </p>
        </LegalSubsection>
        <LegalSubsection title="Comment nous modérons">
          <Bullets>
            <li>
              Chaque signalement est examiné par une personne de l’équipe de modération désignée par l’éditeur,
              de façon diligente, objective et proportionnée, en tenant compte de la liberté d’expression et des
              droits de chacun.
            </li>
            <li>
              Aucun outil automatisé ne retire un contenu publié ni ne prend de mesure contre un compte. Les
              seuls outils automatiques agissent au moment de l’envoi&nbsp;: les limites de débit anti-spam et le
              filtre de termes décrits à l’article «&nbsp;Règles de publication&nbsp;». Si vous pensez qu’un texte
              a été refusé à tort, écrivez à{' '}
              <SiteEmail email={site.dsaContact.email} label="adresse du point de contact" />&nbsp;: une personne
              de l’équipe examine la demande et corrige la liste si besoin. Si nous ajoutons d’autres outils, ces
              CGU seront mises à jour.
            </li>
            <li>
              Nous ne surveillons pas en continu les contenus publiés, mais nous agissons promptement dès que
              nous avons connaissance d’un contenu manifestement illicite.
            </li>
            <li>
              La personne qui a signalé est informée de la décision. La personne visée reçoit un exposé des
              motifs (voir l’article suivant).
            </li>
          </Bullets>
        </LegalSubsection>
        <LegalSubsection title="Coopération avec les autorités">
          <p>
            Nous donnons suite aux injonctions des autorités judiciaires et administratives. Nous informons
            promptement les autorités des contenus les plus graves qui nous sont signalés (notamment apologie
            du terrorisme, haine, pédocriminalité, harcèlement sexuel), comme l’impose l’article 6 de la loi
            n° 2004-575 du 21 juin 2004, ainsi que de toute information laissant soupçonner une infraction
            menaçant la vie ou la sécurité d’une personne (article 18 du règlement sur les services numériques).
          </p>
        </LegalSubsection>
        <LegalSubsection title="Contenus à caractère terroriste">
          <p>
            Les contenus à caractère terroriste sont interdits et retirés dès que nous en avons connaissance.
            Nous retirons ou bloquons tout contenu visé par une injonction de retrait au plus tard une heure
            après sa réception (article 3 du règlement (UE) 2021/784). Les contenus retirés pour ce motif et les
            données associées sont conservés six mois pour les besoins des recours et des enquêtes (article 6),
            et un rapport de transparence est publié avant le 1er&nbsp;mars de l’année suivant toute mesure de ce
            type (article 7). La personne concernée est informée du retrait, sauf si l’autorité s’y oppose
            (article 11).
          </p>
        </LegalSubsection>
      </LegalSection>

      <LegalSection toc={TOC} id="mesures">
        <LegalSubsection title="Les mesures possibles">
          <p>Selon la gravité, la répétition et le contexte, l’équipe peut&nbsp;:</p>
          <Bullets>
            <li>adresser un avertissement&nbsp;;</li>
            <li>retirer un contenu ou en restreindre la visibilité&nbsp;;</li>
            <li>
              suspendre un compte pour une durée déterminée&nbsp;: vous pouvez alors toujours vous connecter,
              lire la décision, télécharger vos données et supprimer votre compte, mais plus publier&nbsp;;
            </li>
            <li>
              supprimer définitivement un compte, en cas de manquement grave (contenu manifestement illicite,
              arnaque, menace, atteinte à un mineur) ou répété.
            </li>
          </Bullets>
        </LegalSubsection>
        <LegalSubsection title="Une décision toujours expliquée">
          <p>
            Pour toute mesure qui vous concerne, vous recevez dans l’application, au plus tard au moment où
            elle s’applique, un exposé des motifs clair et précis&nbsp;: la mesure prise et sa durée, les faits
            en cause, si la décision fait suite à un signalement, la règle des CGU ou la loi sur laquelle elle
            repose, et vos voies de recours (article 17 du règlement sur les services numériques).
          </p>
        </LegalSubsection>
        <LegalSubsection title="Contester une décision">
          <Bullets>
            <li>
              <strong>Demander un réexamen</strong>&nbsp;: répondez à la décision ou écrivez à{' '}
              <SiteEmail email={site.dsaContact.email} label="adresse du point de contact" /> dans les six mois.
              La demande est examinée par une personne, si possible différente de celle qui a pris la
              décision&nbsp;; la mesure est annulée si elle n’était pas justifiée.
            </li>
            <li>
              <strong>Saisir la justice</strong>&nbsp;: vous pouvez à tout moment saisir le tribunal compétent.
            </li>
            <li>
              <strong>Saisir l’Arcom</strong>&nbsp;: si vous estimez que nous ne respectons pas le règlement sur
              les services numériques, vous pouvez déposer une plainte auprès de l’Arcom, coordinateur pour les
              services numériques en France (article 53 du règlement)&nbsp;:{' '}
              <ExternalLink href="https://www.arcom.fr/alertez-nous">arcom.fr/alertez-nous</ExternalLink>.
            </li>
          </Bullets>
        </LegalSubsection>
      </LegalSection>

      <LegalSection toc={TOC} id="contenus">
        <p>
          Vous restez propriétaire de vos contenus. Pour que le service fonctionne, vous accordez à l’éditeur,
          gratuitement et sans exclusivité, le droit de les héberger, de les reproduire, de les adapter
          techniquement (redimensionnement, compression, conversion de format) et de les afficher aux seules
          personnes autorisées à les voir selon la visibilité que vous avez choisie. Ce droit est limité au
          fonctionnement du service&nbsp;: vos contenus ne sont ni vendus, ni utilisés pour de la publicité.
        </p>
        <p>
          Il prend fin lorsque vous supprimez le contenu ou votre compte, sous réserve des délais techniques
          d’effacement et des conservations imposées par la loi ou nécessaires au traitement d’un signalement
          (voir la <InternalLink href="/confidentialite">politique de confidentialité</InternalLink>).
        </p>
        <p>
          Vous garantissez disposer des droits nécessaires sur ce que vous publiez (photos, vidéos, musique,
          textes) et de l’accord des personnes reconnaissables sur vos photos et vidéos.
        </p>
      </LegalSection>

      <LegalSection toc={TOC} id="responsabilite">
        <Bullets>
          <li>
            Chaque membre est responsable de ses publications et de ses échanges. L’éditeur héberge ces contenus
            sans les vérifier à l’avance&nbsp;; il n’en est pas responsable s’il n’en connaissait pas le caractère
            illicite ou s’il a agi promptement pour les retirer dès qu’il en a eu connaissance (article 6 du
            règlement sur les services numériques).
          </li>
          <li>
            {site.name} n’est pas partie aux relations entre membres, notamment entre un candidat et un
            employeur. Avant de vous engager, vérifiez les informations d’une offre auprès de l’employeur.
          </li>
          <li>
            L’éditeur fait ses meilleurs efforts pour assurer la sécurité et la disponibilité du service, sans
            pouvoir garantir l’absence totale d’interruption ou d’erreur.
          </li>
          <li>Ces CGU ne vous privent d’aucun des droits que la loi vous reconnaît.</li>
        </Bullets>
      </LegalSection>

      <LegalSection toc={TOC} id="donnees">
        <p>
          La façon dont nous traitons vos données et vos droits sont décrits dans la{' '}
          <InternalLink href="/confidentialite">politique de confidentialité</InternalLink>. Les cookies utilisés
          sont listés sur la page <InternalLink href="/cookies">cookies</InternalLink>.
        </p>
      </LegalSection>

      <LegalSection toc={TOC} id="modification">
        <p>
          Nous pouvons modifier les CGU, par exemple pour suivre l’évolution du service ou de la loi. Toute
          modification importante vous est annoncée dans l’application ou par e-mail au moins 15&nbsp;jours avant
          son entrée en vigueur, sauf si un changement plus rapide est imposé par la loi ou nécessaire à la
          sécurité des membres. Si vous refusez les nouvelles conditions, vous pouvez supprimer votre compte
          avant leur entrée en vigueur.
        </p>
      </LegalSection>

      <LegalSection toc={TOC} id="resiliation">
        <Bullets>
          <li>
            Vous pouvez supprimer votre compte à tout moment depuis les paramètres. La suppression est
            définitive&nbsp;: pensez à télécharger vos données avant.
          </li>
          <li>
            L’éditeur peut supprimer un compte en cas de manquement grave ou répété aux CGU, dans les conditions
            de l’article «&nbsp;Mesures, décisions et recours&nbsp;».
          </li>
          <li>
            En cas d’arrêt du service, les membres seront prévenus au moins 30&nbsp;jours à l’avance pour pouvoir
            récupérer leurs données.
          </li>
        </Bullets>
      </LegalSection>

      <LegalSection toc={TOC} id="litiges">
        <p>
          Les CGU sont soumises au droit français. En cas de désaccord, écrivez-nous d’abord&nbsp;: la plupart des
          problèmes se règlent par un simple échange.
        </p>
        <Mediator />
        <p>
          À défaut d’accord, le litige peut être porté devant les juridictions françaises compétentes selon les
          règles de droit commun.
        </p>
      </LegalSection>

      <LegalSection toc={TOC} id="contact">
        <Bullets>
          <li>
            Questions, réexamen d’une décision, signalement d’un compte appartenant à une personne de moins de{' '}
            {age}&nbsp;ans&nbsp;: <SiteEmail email={site.dsaContact.email} label="adresse du point de contact" />
          </li>
          <li>
            Données personnelles&nbsp;:{' '}
            <SiteEmail email={site.privacy.email} label="adresse dédiée aux données personnelles" />
          </li>
          <li>
            Coordonnées complètes de l’éditeur&nbsp;:{' '}
            <InternalLink href="/mentions-legales">mentions légales</InternalLink>
          </li>
        </Bullets>
      </LegalSection>
    </LegalPage>
  )
}
