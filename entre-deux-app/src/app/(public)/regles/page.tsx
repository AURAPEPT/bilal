/*
 * MODÈLE À FAIRE RELIRE PAR UN PROFESSIONNEL DU DROIT AVANT PUBLICATION.
 *
 * Règles de la communauté d'Entre-Deux (agent JURIDIQUE). Elles font partie des CGU (article
 * « Règles de publication ») : toute modification importante doit être annoncée aux membres
 * (règlement (UE) 2022/2065, art. 14). Ton : tutoiement, comme l'interface.
 * Offres d'emploi : code du travail L5331-1 à L5332-5, L5321-3, L1142-1 ; code pénal 225-1 et 225-2.
 * Numéros d'aide vérifiés sur masecurite.interieur.gouv.fr (novembre 2026).
 */
import type { Metadata } from 'next'
import { site } from '@/config/site'
import {
  Bullets,
  Callout,
  ExternalLink,
  InternalLink,
  LegalPage,
  LegalSection,
  Steps,
  type TocEntry,
} from '@/components/legal/legal-document'

export const metadata: Metadata = {
  title: 'Règles de la communauté',
  description:
    'Ce qui est accepté sur Entre-Deux, ce qui ne l’est pas, et ce qui se passe quand tu signales un contenu.',
}

const UPDATED = '2026-12-10'

const TOC = [
  { id: 'esprit', title: 'L’esprit d’Entre-Deux' },
  { id: 'respect', title: 'Respecte les autres' },
  { id: 'haine', title: 'Zéro haine, zéro discrimination' },
  { id: 'arnaques', title: 'Pas d’arnaque à l’emploi' },
  { id: 'offres', title: 'Des offres d’emploi réglo' },
  { id: 'sexuel', title: 'Pas de contenu sexuel' },
  { id: 'mineurs', title: 'On protège les plus jeunes' },
  { id: 'vie-privee', title: 'Respecte la vie privée' },
  { id: 'identite', title: 'Sois toi-même' },
  { id: 'spam', title: 'Pas de spam' },
  { id: 'illegal', title: 'Rien d’illégal' },
  { id: 'signalement', title: 'Quand tu signales, il se passe quoi ?' },
  { id: 'sanctions', title: 'Les sanctions' },
  { id: 'aide', title: 'Besoin d’aide ?' },
] as const satisfies readonly TocEntry[]

export default function ReglesPage() {
  return (
    <LegalPage
      eyebrow="Communauté"
      title="Règles de la communauté"
      lead={`${site.name}, c’est un espace d’entraide entre personnes qui cherchent du taff. Ces règles s’appliquent partout : posts, commentaires, offres, messages, groupes, profils.`}
      updated={UPDATED}
      toc={TOC}
      siteNotice={false}
    >
      <LegalSection toc={TOC} id="esprit">
        <p>
          Ici, on partage des bons plans, des astuces, des galères et des victoires. On peut ne pas être
          d’accord, mais on reste correct. Ces règles font partie des{' '}
          <InternalLink href="/cgu">conditions d’utilisation</InternalLink>&nbsp;: les enfreindre peut entraîner le
          retrait d’un contenu ou la suspension de ton compte.
        </p>
      </LegalSection>

      <LegalSection toc={TOC} id="respect">
        <p>Pas de&nbsp;:</p>
        <Bullets>
          <li>harcèlement, y compris en groupe ou par messages répétés&nbsp;;</li>
          <li>insultes, humiliations, moqueries sur la situation de quelqu’un (chômage, études, argent…)&nbsp;;</li>
          <li>menaces, intimidation, appels à s’en prendre à quelqu’un.</li>
        </Bullets>
        <p>Critiquer une idée, oui. Attaquer une personne, non.</p>
      </LegalSection>

      <LegalSection toc={TOC} id="haine">
        <p>
          Aucun propos haineux, discriminatoire ou dégradant visant une personne ou un groupe en raison de son
          origine, de sa couleur de peau, de sa nationalité, de sa religion, de son sexe, de son orientation
          sexuelle, de son identité de genre, de son handicap, de son état de santé, de son âge ou de son
          apparence. Pas de symboles ni de «&nbsp;blagues&nbsp;» qui font la même chose.
        </p>
        <p>
          Un filtre automatique bloque à l’envoi une courte liste d’injures haineuses et de menaces explicites,
          même déguisées (chiffres à la place des lettres, points entre les lettres). Si ton texte est bloqué,
          reformule-le&nbsp;: il n’est pas publié, et ce blocage ne compte pas comme une sanction. Tu penses que
          c’est une erreur&nbsp;? Écris-nous à l’adresse indiquée dans les{' '}
          <InternalLink href="/cgu#moderation">conditions d’utilisation</InternalLink>&nbsp;: une personne vérifie.
        </p>
      </LegalSection>

      <LegalSection toc={TOC} id="arnaques">
        <p>Sont interdits et signalés aux autorités si besoin&nbsp;:</p>
        <Bullets>
          <li>demander de l’argent pour un job, une formation, un entretien, du matériel ou un «&nbsp;kit&nbsp;»&nbsp;;</li>
          <li>publier une fausse offre pour récupérer des papiers, un RIB ou des données personnelles&nbsp;;</li>
          <li>
            proposer de recevoir ou transférer de l’argent ou des colis pour quelqu’un (c’est souvent du
            blanchiment&nbsp;: la «&nbsp;mule&nbsp;» risque des poursuites)&nbsp;;
          </li>
          <li>recruter pour une vente pyramidale ou un système où il faut payer pour gagner.</li>
        </Bullets>
        <Callout tone="warning" title="Les signaux qui doivent t’alerter">
          <p>
            Un salaire trop beau pour être vrai, un recruteur pressé, une demande de paiement ou de papiers avant
            tout entretien, une conversation qui doit continuer ailleurs. Dans le doute, ne paie rien, ne
            transmets rien, et signale.
          </p>
        </Callout>
      </LegalSection>

      <LegalSection toc={TOC} id="offres">
        <p>Une offre publiée dans les bons plans taff doit&nbsp;:</p>
        <Bullets>
          <li>être réelle, à jour et exacte (poste, contrat, lieu, salaire)&nbsp;;</li>
          <li>indiquer l’employeur ou l’agence d’intérim, et la source si tu relaies une offre&nbsp;;</li>
          <li>être écrite en français&nbsp;;</li>
          <li>
            ne contenir aucun critère discriminatoire&nbsp;: pas de limite d’âge, pas de «&nbsp;homme&nbsp;» ou
            «&nbsp;femme&nbsp;» uniquement, rien sur l’origine, la situation de famille, la religion, le handicap,
            l’apparence ou le quartier&nbsp;;
          </li>
          <li>être gratuite pour les candidats, toujours.</li>
        </Bullets>
        <p>
          Retire ton offre dès que le poste est pourvu. Le détail est dans l’article «&nbsp;Bons plans taff&nbsp;» des{' '}
          <InternalLink href="/cgu#offres">conditions d’utilisation</InternalLink>.
        </p>
      </LegalSection>

      <LegalSection toc={TOC} id="sexuel">
        <Bullets>
          <li>Pas de nudité, de pornographie ni de contenu sexuellement explicite.</li>
          <li>Pas de drague insistante, de propositions sexuelles ni de messages non désirés.</li>
          <li>
            Partager une photo ou une vidéo intime de quelqu’un sans son accord, ou menacer de le faire, est un
            délit&nbsp;: compte supprimé et signalement aux autorités.
          </li>
        </Bullets>
      </LegalSection>

      <LegalSection toc={TOC} id="mineurs">
        <Bullets>
          <li>Il faut avoir au moins {site.minimumAge}&nbsp;ans pour avoir un compte.</li>
          <li>
            Toute sexualisation d’une personne mineure est interdite et immédiatement signalée aux autorités.
          </li>
          <li>
            Un adulte n’a pas à pousser un·e mineur·e à passer en privé, à se rencontrer seul·e ou à garder un
            échange secret. Si ça t’arrive, bloque, signale et parles-en.
          </li>
        </Bullets>
      </LegalSection>

      <LegalSection toc={TOC} id="vie-privee">
        <Bullets>
          <li>
            Ne publie pas les infos personnelles de quelqu’un d’autre (adresse, téléphone, papiers, lieu de travail)
            ni des captures de conversations privées pour l’exposer.
          </li>
          <li>Demande l’accord des personnes avant de poster une photo ou une vidéo où on les reconnaît.</li>
          <li>Pour toi aussi&nbsp;: évite de mettre ton adresse, ton numéro ou tes papiers en public.</li>
        </Bullets>
      </LegalSection>

      <LegalSection toc={TOC} id="identite">
        <Bullets>
          <li>Un seul compte par personne, à ton nom ou sous un pseudo, mais pas au nom de quelqu’un d’autre.</li>
          <li>Pas de faux compte, pas d’usurpation d’identité (personne, entreprise, agence d’intérim, service public).</li>
        </Bullets>
      </LegalSection>

      <LegalSection toc={TOC} id="spam">
        <Bullets>
          <li>Pas de messages répétitifs, de liens en masse ou de publicité non sollicitée.</li>
          <li>Pas de publication automatisée (robots, scripts).</li>
          <li>Des limites automatiques freinent les envois trop rapides&nbsp;: si tu les atteins, attends un peu.</li>
        </Bullets>
      </LegalSection>

      <LegalSection toc={TOC} id="illegal">
        <p>
          Rien d’illégal&nbsp;: apologie du terrorisme ou de crimes, incitation à la violence, vente de drogue,
          d’armes ou de faux papiers, contrefaçon, contenus que tu n’as pas le droit de partager (films, musique,
          cours payants…).
        </p>
      </LegalSection>

      <LegalSection toc={TOC} id="signalement">
        <Steps>
          <li>
            Tu appuies sur «&nbsp;Signaler&nbsp;» (ou tu utilises le{' '}
            <InternalLink href="/signaler">formulaire de signalement</InternalLink> si tu n’as pas de compte) et tu
            choisis la raison.
          </li>
          <li>
            Une copie du contenu est gardée pour l’équipe de modération. Pour un message privé, seul le message
            signalé est transmis&nbsp;: personne ne lit le reste de la conversation.
          </li>
          <li>Une personne de l’équipe examine le signalement. Aucun robot ne décide à sa place.</li>
          <li>
            Si le contenu enfreint la loi ou ces règles, il est retiré et son auteur reçoit une explication
            précise&nbsp;: ce qui est reproché, la règle concernée, et comment contester.
          </li>
          <li>Tu es prévenu·e de la décision. L’auteur ne sait pas qui a signalé.</li>
          <li>
            Les contenus les plus graves (menace pour la vie, terrorisme, atteinte à un mineur) sont aussi
            transmis aux autorités.
          </li>
        </Steps>
        <p>
          Signaler à tort, en sachant que c’est faux, pour faire retirer un contenu, est puni par la loi. En cas
          de doute, signale quand même&nbsp;: c’est l’équipe qui tranche.
        </p>
      </LegalSection>

      <LegalSection toc={TOC} id="sanctions">
        <p>Selon la gravité et la répétition&nbsp;:</p>
        <Bullets>
          <li>un avertissement&nbsp;;</li>
          <li>le retrait du contenu&nbsp;;</li>
          <li>
            une suspension temporaire&nbsp;: tu peux encore te connecter, lire la décision, télécharger tes données,
            mais plus publier&nbsp;;
          </li>
          <li>
            la suppression du compte, directement en cas d’arnaque, de menace, de contenu sexuel impliquant un·e
            mineur·e ou de contenu terroriste.
          </li>
        </Bullets>
        <p>
          Chaque décision est expliquée et peut être contestée&nbsp;: voir l’article «&nbsp;Mesures, décisions et
          recours&nbsp;» des <InternalLink href="/cgu#mesures">conditions d’utilisation</InternalLink>.
        </p>
      </LegalSection>

      <LegalSection toc={TOC} id="aide">
        <Bullets>
          <li>
            Danger immédiat&nbsp;: <strong>17</strong> (police, gendarmerie) ou <strong>112</strong>&nbsp;; par SMS
            si tu ne peux pas parler&nbsp;: <strong>114</strong>.
          </li>
          <li>
            Harcèlement ou violence en ligne&nbsp;: <strong>3018</strong> (gratuit, anonyme).
          </li>
          <li>
            Idées suicidaires, pour toi ou un proche&nbsp;: <strong>3114</strong>.
          </li>
          <li>Enfant ou ado en danger&nbsp;: <strong>119</strong>.</li>
          <li>Violences faites aux femmes&nbsp;: <strong>3919</strong>.</li>
          <li>
            Contenu illégal vu sur internet&nbsp;:{' '}
            <ExternalLink href="https://www.internet-signalement.gouv.fr">PHAROS</ExternalLink>.
          </li>
        </Bullets>
      </LegalSection>
    </LegalPage>
  )
}
