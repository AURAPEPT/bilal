/*
 * MODÈLE À FAIRE RELIRE PAR UN PROFESSIONNEL DU DROIT AVANT PUBLICATION.
 *
 * Page « Cookies » d'Entre-Deux (agent JURIDIQUE).
 * Bases : loi n° 78-17 art. 82 ; CNIL, lignes directrices (délibération n° 2020-091) sur les
 * traceurs exemptés (authentification, personnalisation de l'interface) et recommandation
 * consolidée de janvier 2026 (information recommandée même pour les traceurs exemptés).
 * Inventaire réel (4 décembre 2026) : cookies Supabase Auth (@supabase/ssr, durée par défaut
 * 400 jours) et cookie `ed-theme` (src/components/ui/theme.tsx, 1 an). Aucun outil tiers.
 * À METTRE À JOUR avant d'ajouter tout outil de mesure d'audience, vidéo intégrée ou script tiers.
 */
import type { Metadata } from 'next'
import { site } from '@/config/site'
import {
  Bullets,
  Callout,
  DataTable,
  ExternalLink,
  InternalLink,
  LegalPage,
  LegalSection,
  type TocEntry,
} from '@/components/legal/legal-document'

export const metadata: Metadata = {
  title: 'Cookies',
  description: 'Les seuls cookies utilisés par Entre-Deux : connexion et choix du thème. Pas de pub, pas de pistage.',
}

const UPDATED = '2026-12-04'

const TOC = [
  { id: 'essentiel', title: 'En bref' },
  { id: 'liste', title: 'Les cookies utilisés' },
  { id: 'bandeau', title: 'Pourquoi aucun bandeau de consentement' },
  { id: 'gerer', title: 'Gérer les cookies' },
  { id: 'evolution', title: 'Si cela change' },
] as const satisfies readonly TocEntry[]

const COOKIE_ROWS = [
  [
    <code key="auth" className="font-mono text-sm break-all">
      sb-‹projet›-auth-token
    </code>,
    <>
      Garde votre session ouverte (jetons de connexion). Peut être découpé en plusieurs cookies
      (<code className="font-mono text-sm">.0</code>, <code className="font-mono text-sm">.1</code>…).
    </>,
    <>Jusqu’à 400&nbsp;jours, renouvelé quand vous utilisez le service&nbsp;; supprimé à la déconnexion.</>,
    'Indispensable (authentification)',
  ],
  [
    <code key="pkce" className="font-mono text-sm break-all">
      sb-‹projet›-auth-token-code-verifier
    </code>,
    <>
      Sécurise la connexion avec Google, Apple ou un lien e-mail&nbsp;: vérifie que c’est bien vous qui terminez
      la connexion commencée. Variantes possibles en <code className="font-mono text-sm">…-flow-‹n›-code-verifier</code>{' '}
      et <code className="font-mono text-sm">…-flows-code-verifier</code>.
    </>,
    'Le temps de la connexion (supprimé ensuite).',
    'Indispensable (sécurité de l’authentification)',
  ],
  [
    <code key="theme" className="font-mono text-sm">
      ed-theme
    </code>,
    'Mémorise le thème que vous avez choisi (clair ou sombre). Non déposé si vous laissez le réglage « Auto ».',
    '1 an.',
    'Personnalisation de l’interface demandée par vous',
  ],
] as const

export default function CookiesPage() {
  return (
    <LegalPage
      eyebrow="Informations légales"
      title="Cookies"
      lead={`${site.name} n’utilise que les cookies nécessaires pour vous connecter et retenir votre thème. Aucun cookie publicitaire, aucune mesure d’audience.`}
      updated={UPDATED}
      toc={TOC}
      siteNotice={false}
    >
      <LegalSection toc={TOC} id="essentiel">
        <Bullets>
          <li>
            Un cookie est un petit fichier déposé sur votre appareil par un site. Ici, ils servent uniquement à
            faire fonctionner le service.
          </li>
          <li>Pas de publicité, pas de pistage d’un site à l’autre, pas de partage avec des tiers.</li>
          <li>Les polices de caractères sont hébergées par {site.name}&nbsp;: aucune requête vers un service tiers.</li>
        </Bullets>
      </LegalSection>

      <LegalSection toc={TOC} id="liste">
        <p>
          Tous ces cookies sont déposés par {site.name} (le service de connexion repose sur Supabase, notre
          hébergeur de données). Aucun n’est lu par un autre site.
        </p>
        <DataTable
          caption="Cookies déposés par Entre-Deux"
          headers={['Nom', 'À quoi il sert', 'Durée', 'Type']}
          rows={COOKIE_ROWS}
        />
        <p className="text-sm text-muted">
          «&nbsp;‹projet›&nbsp;» est l’identifiant technique de notre base de données. Les noms exacts peuvent varier
          légèrement selon la version de la bibliothèque de connexion.
        </p>
      </LegalSection>

      <LegalSection toc={TOC} id="bandeau">
        <p>
          La loi impose de demander votre accord avant de déposer un cookie, sauf s’il est strictement nécessaire
          au service que vous demandez (article 82 de la loi n° 78-17 du 6 janvier 1978). La CNIL range dans
          cette exception les cookies d’authentification, y compris ceux qui sécurisent la connexion, et ceux qui
          retiennent un choix d’affichage fait par l’utilisateur (
          <ExternalLink href="https://www.cnil.fr/sites/default/files/atoms/files/lignes_directrices_de_la_cnil_sur_les_cookies_et_autres_traceurs.pdf">
            lignes directrices de la CNIL sur les cookies et autres traceurs
          </ExternalLink>
          ).
        </p>
        <p>
          C’est le cas de tous les cookies listés ci-dessus&nbsp;: il n’y a donc rien à accepter ni à refuser, et
          pas de bandeau. Nous vous informons quand même, comme la CNIL le recommande.
        </p>
      </LegalSection>

      <LegalSection toc={TOC} id="gerer">
        <p>
          Vous pouvez supprimer ou bloquer les cookies dans les réglages de votre navigateur. Sans le cookie de
          session, vous ne pourrez pas rester connecté·e&nbsp;; sans le cookie de thème, l’affichage suivra le réglage
          de votre appareil.
        </p>
        <p>
          Le thème se change à tout moment avec le sélecteur «&nbsp;Auto / Sombre / Clair&nbsp;» (pied de page ou
          paramètres)&nbsp;: «&nbsp;Auto&nbsp;» efface le cookie <code className="font-mono text-sm">ed-theme</code>.
        </p>
      </LegalSection>

      <LegalSection toc={TOC} id="evolution">
        <Callout>
          <p>
            Si nous ajoutons un jour un outil qui n’est pas strictement nécessaire (mesure d’audience, vidéo
            intégrée…), cette page sera mise à jour avant, et votre accord vous sera demandé lorsque la loi
            l’exige.
          </p>
        </Callout>
        <p>
          Pour tout le reste sur vos données, lisez la{' '}
          <InternalLink href="/confidentialite">politique de confidentialité</InternalLink>.
        </p>
      </LegalSection>
    </LegalPage>
  )
}
