/*
 * MODÈLE À FAIRE RELIRE PAR UN PROFESSIONNEL DU DROIT AVANT PUBLICATION.
 *
 * Mentions légales d'Entre-Deux (agent JURIDIQUE).
 * Base : article 1-1 de la loi n° 2004-575 du 21 juin 2004 pour la confiance dans l'économie
 * numérique (LCEN), créé par la loi n° 2024-449 du 21 mai 2024 (SREN) ; points de contact :
 * règlement (UE) 2022/2065 (DSA) art. 11-12 et règlement (UE) 2021/784 art. 15.
 * Toutes les informations viennent de src/config/site.ts : rien n'est écrit en dur ici.
 * Sources détaillées : docs/CONFORMITE.md.
 */
import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { isToComplete, site, type HostInfo } from '@/config/site'
import {
  Bullets,
  Callout,
  ExternalLink,
  FactList,
  InternalLink,
  LegalPage,
  LegalSection,
  SiteEmail,
  SiteValue,
  ToComplete,
  type TocEntry,
} from '@/components/legal/legal-document'

export const metadata: Metadata = {
  title: 'Mentions légales',
  description: 'Qui édite Entre-Deux, qui l’héberge et comment contacter l’équipe ou signaler un contenu.',
}

const UPDATED = '2026-12-04'

const TOC = [
  { id: 'editeur', title: 'Éditeur du service' },
  { id: 'publication', title: 'Direction de la publication' },
  { id: 'hebergement', title: 'Hébergement' },
  { id: 'contacts', title: 'Nous contacter' },
  { id: 'signalement', title: 'Signaler un contenu illicite' },
  { id: 'propriete', title: 'Propriété intellectuelle' },
] as const satisfies readonly TocEntry[]

type Fact = { term: ReactNode; value: ReactNode }

function editorTypeValue(): ReactNode {
  if (site.editor.type === 'personne_physique') return 'Personne physique'
  if (site.editor.type === 'personne_morale') return 'Personne morale'
  return <ToComplete label="personne physique ou personne morale" />
}

function editorNameTerm(): string {
  if (site.editor.type === 'personne_physique') return 'Nom et prénoms'
  if (site.editor.type === 'personne_morale') return 'Dénomination sociale'
  return 'Nom ou dénomination'
}

function editorAddressTerm(): string {
  if (site.editor.type === 'personne_physique') return 'Domicile'
  if (site.editor.type === 'personne_morale') return 'Siège social'
  return 'Adresse (domicile ou siège social)'
}

function editorFacts(): Fact[] {
  const facts: Fact[] = [
    { term: 'Statut', value: editorTypeValue() },
    { term: editorNameTerm(), value: <SiteValue value={site.editor.name} label="nom ou dénomination de l’éditeur" /> },
  ]
  if (site.editor.legalForm !== null) {
    facts.push({ term: 'Forme juridique', value: <SiteValue value={site.editor.legalForm} label="forme juridique" /> })
  }
  if (site.editor.shareCapital !== null) {
    facts.push({ term: 'Capital social', value: <SiteValue value={site.editor.shareCapital} label="montant du capital social" /> })
  }
  facts.push({ term: editorAddressTerm(), value: <SiteValue value={site.editor.address} label="adresse" /> })
  if (site.editor.registration !== null) {
    facts.push({
      term: 'Immatriculation',
      value: <SiteValue value={site.editor.registration} label="numéro RCS, SIREN ou RNA" />,
    })
  }
  facts.push(
    { term: 'Téléphone', value: <SiteValue value={site.editor.phone} label="numéro de téléphone" /> },
    { term: 'E-mail', value: <SiteEmail email={site.editor.email} label="adresse e-mail de l’éditeur" /> },
    { term: 'Adresse du site', value: <SiteValue value={site.url} label="URL publique du service" /> },
  )
  return facts
}

function hostFacts(host: HostInfo): Fact[] {
  return [
    { term: 'Rôle', value: host.role },
    { term: 'Nom', value: <SiteValue value={host.name} label="nom de l’hébergeur" /> },
    { term: 'Adresse', value: <SiteValue value={host.address} label="adresse de l’hébergeur" /> },
    { term: 'Téléphone', value: <SiteValue value={host.phone} label="téléphone de l’hébergeur" /> },
    { term: 'Contact', value: <SiteEmail email={host.email} label="contact de l’hébergeur" /> },
  ]
}

function dpoValue(): ReactNode {
  if (site.privacy.dpo === null) {
    return 'Aucun délégué désigné : écrivez à l’adresse « Données personnelles » ci-dessus.'
  }
  return (
    <>
      <SiteValue value={site.privacy.dpo.name} label="nom du délégué" /> —{' '}
      <SiteEmail email={site.privacy.dpo.email} label="e-mail du délégué" />
    </>
  )
}

export default function MentionsLegalesPage() {
  const editorialManager = site.editorialManager
  return (
    <LegalPage
      eyebrow="Informations légales"
      title="Mentions légales"
      lead="Qui édite Entre-Deux, qui l’héberge, et comment joindre l’équipe."
      updated={UPDATED}
      toc={TOC}
    >
      <LegalSection toc={TOC} id="editeur">
        <p>
          Le service {site.name} (site et application web) est édité par&nbsp;:
        </p>
        <FactList items={editorFacts()} />
        <p className="text-sm text-muted">
          Informations publiées en application de l’
          <ExternalLink href="https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000049568614">
            article 1-1 de la loi n° 2004-575 du 21 juin 2004 pour la confiance dans l’économie numérique
          </ExternalLink>
          .
        </p>
      </LegalSection>

      <LegalSection toc={TOC} id="publication">
        <FactList
          items={[
            {
              term: 'Directeur ou directrice de la publication',
              value: <SiteValue value={site.publicationDirector} label="nom du directeur de la publication" />,
            },
            ...(editorialManager === null
              ? []
              : [
                  {
                    term: 'Responsable de la rédaction',
                    value: <SiteValue value={editorialManager} label="nom du responsable de la rédaction" />,
                  },
                ]),
          ]}
        />
        <p>
          Les publications des membres (posts, commentaires, offres, messages) sont écrites par leurs
          auteurs et autrices, qui en sont responsables. {site.name} les héberge et les modère selon les{' '}
          <InternalLink href="/cgu">conditions d’utilisation</InternalLink> et les{' '}
          <InternalLink href="/regles">règles de la communauté</InternalLink>.
        </p>
      </LegalSection>

      <LegalSection toc={TOC} id="hebergement">
        <p>Le service et ses données sont hébergés par les prestataires suivants.</p>
        {site.hosts.map((host) => (
          <FactList key={host.name} items={hostFacts(host)} />
        ))}
        <FactList
          items={[
            {
              term: 'Région des fonctions serveur (Vercel)',
              value: <SiteValue value={site.dataRegions.vercelFunctions} label="région choisie dans Vercel" />,
            },
            {
              term: 'Région de la base de données et des fichiers (Supabase)',
              value: <SiteValue value={site.dataRegions.supabase} label="région choisie dans Supabase" />,
            },
          ]}
        />
        <p className="text-sm text-muted">
          Pour savoir où vont vos données et avec quelles garanties, lisez la{' '}
          <InternalLink href="/confidentialite#transferts">politique de confidentialité</InternalLink>.
        </p>
      </LegalSection>

      <LegalSection toc={TOC} id="contacts">
        <FactList
          items={[
            {
              term: 'Éditeur',
              value: <SiteEmail email={site.editor.email} label="adresse e-mail de l’éditeur" />,
            },
            {
              term: 'Point de contact unique (membres et autorités)',
              value: (
                <>
                  <SiteEmail email={site.dsaContact.email} label="adresse du point de contact DSA" />
                  <span className="mt-1 block text-sm text-muted">
                    Règlement (UE) 2022/2065 sur les services numériques, articles 11 et 12. Langues
                    acceptées&nbsp;: {site.dsaContact.languages}. Chaque message est lu par une personne.
                  </span>
                </>
              ),
            },
            {
              term: 'Injonctions de retrait de contenus à caractère terroriste',
              value: (
                <>
                  <SiteEmail email={site.dsaContact.email} label="adresse du point de contact" />
                  <span className="mt-1 block text-sm text-muted">
                    Point de contact prévu par l’article 15 du règlement (UE) 2021/784. Langues&nbsp;:{' '}
                    {site.dsaContact.languages}.
                  </span>
                </>
              ),
            },
            {
              term: 'Données personnelles',
              value: <SiteEmail email={site.privacy.email} label="adresse dédiée aux données personnelles" />,
            },
            { term: 'Délégué à la protection des données', value: dpoValue() },
          ]}
        />
        {isToComplete(site.dsaContact.email) ? null : (
          <p className="text-sm text-muted">
            Merci d’indiquer l’objet de votre message (signalement, question sur une décision, demande
            d’une autorité…) pour qu’il soit traité au plus vite.
          </p>
        )}
      </LegalSection>

      <LegalSection toc={TOC} id="signalement">
        <p>
          Tout le monde, même sans compte, peut signaler un contenu illicite avec le{' '}
          <InternalLink href="/signaler">formulaire de signalement</InternalLink>. Les membres peuvent
          aussi utiliser le bouton «&nbsp;Signaler&nbsp;» présent sur chaque post, commentaire, offre,
          profil, groupe et message.
        </p>
        <p>Vous pouvez aussi alerter directement les autorités&nbsp;:</p>
        <Bullets>
          <li>
            <ExternalLink href="https://www.internet-signalement.gouv.fr">PHAROS</ExternalLink>, la
            plateforme officielle de signalement des contenus illicites sur internet (ministère de
            l’Intérieur)&nbsp;;
          </li>
          <li>
            en cas de danger immédiat&nbsp;: <strong>17</strong> (police, gendarmerie) ou{' '}
            <strong>112</strong> (numéro d’urgence européen)&nbsp;; par SMS pour les personnes sourdes
            ou malentendantes&nbsp;: <strong>114</strong>&nbsp;;
          </li>
          <li>
            harcèlement ou violences en ligne&nbsp;: <strong>3018</strong> (gratuit, anonyme)&nbsp;;
            enfant en danger&nbsp;: <strong>119</strong>.
          </li>
        </Bullets>
        <Callout title="Faux signalement">
          <p>
            Signaler un contenu en le sachant inexact, dans le but d’obtenir son retrait, est puni par
            la loi (article 6 de la loi n° 2004-575 du 21 juin 2004).
          </p>
        </Callout>
      </LegalSection>

      <LegalSection toc={TOC} id="propriete">
        <p>
          Le nom {site.name}, son logo, sa charte graphique, ses textes et son code sont protégés par
          le droit de la propriété intellectuelle. Leur reproduction ou réutilisation sans autorisation
          de l’éditeur est interdite, sauf dans les cas prévus par la loi.
        </p>
        <p>
          Les contenus publiés par les membres restent leur propriété&nbsp;: voir l’article «&nbsp;Vos
          contenus&nbsp;» des <InternalLink href="/cgu#contenus">conditions d’utilisation</InternalLink>.
        </p>
      </LegalSection>
    </LegalPage>
  )
}
