/*
 * Généré par scripts/sync-shared.mjs depuis entre-deux-app/src/config/site.ts.
 * Ne pas modifier à la main : corriger le site, puis relancer `npm run sync:shared`.
 */
/*
 * Identité de l'éditeur, contacts légaux et hébergeurs d'Entre-Deux (agent JURIDIQUE).
 *
 * Ce fichier alimente les pages /mentions-legales, /cgu, /confidentialite, /cookies et /regles.
 * Toute valeur inconnue vaut la chaîne exacte 'À_COMPLÉTER' : les pages affichent alors un
 * encadré « Information à compléter par l'éditeur avant publication » et le script
 * `node scripts/check-launch.mjs` refuse le lancement (code de sortie 1) tant qu'il en reste.
 *
 * Règles :
 * - N'inventez jamais une valeur : chaque champ doit être fourni par l'éditeur.
 * - Une valeur `null` signifie « sans objet » (ex. capital social d'une personne physique).
 * - Sources et explications : docs/CONFORMITE.md (§ Mentions légales, § DSA, § RGPD).
 *
 * Base légale des mentions : article 1-1 de la loi n° 2004-575 du 21 juin 2004 (LCEN), créé
 * par la loi n° 2024-449 du 21 mai 2024 (SREN) :
 * https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000049568614
 */

/** Marqueur des valeurs que l'éditeur doit fournir avant la mise en ligne. */
export const TO_COMPLETE = 'À_COMPLÉTER' as const

export type ToComplete = typeof TO_COMPLETE

/** Personne physique (particulier, entrepreneur individuel) ou personne morale (société, association). */
export type EditorType = 'personne_physique' | 'personne_morale' | ToComplete

export type HostInfo = {
  /** Rôle, tel qu'affiché dans les mentions légales. */
  role: string
  /** Nom, dénomination ou raison sociale (LCEN art. 1-1, I, 4° et 5°). */
  name: string
  /** Adresse (lue sur une page officielle de l'hébergeur : URL en commentaire). */
  address: string
  /** Numéro de téléphone (exigé par l'art. 1-1, I, 4° pour l'hébergeur). */
  phone: string
  /** Adresse e-mail de contact publiée par l'hébergeur. */
  email: string
  /** Page officielle d'où proviennent ces informations. */
  source: string
}

export type SiteConfig = {
  /** Nom du service. */
  name: string
  /** URL publique de production (https://…). */
  url: string
  /** Âge minimum pour créer un compte (décision : docs/CONFORMITE.md, § Mineurs). */
  minimumAge: number
  editor: {
    type: EditorType
    /** Personne physique : nom et prénoms. Personne morale : dénomination ou raison sociale. */
    name: string
    /** Forme juridique (SAS, SARL, association loi 1901…). `null` pour une personne physique. */
    legalForm: string | null
    /** Montant du capital social (sociétés). `null` si sans objet (personne physique, association). */
    shareCapital: string | null
    /** Personne physique : domicile (ou domiciliation). Personne morale : adresse du siège social. */
    address: string
    /** Numéro d'immatriculation (RCS / répertoire national des entreprises, SIREN, RNA…). `null` si non immatriculé. */
    registration: string | null
    /** Adresse e-mail de contact de l'éditeur. */
    email: string
    /** Numéro de téléphone (exigé par l'art. 1-1, I, 1° et 2°). */
    phone: string
  }
  /** Directeur ou codirecteur de la publication (personne physique ; art. 93-2 loi n° 82-652). */
  publicationDirector: string
  /** Responsable de la rédaction, le cas échéant (`null` si sans objet). */
  editorialManager: string | null
  /**
   * Point de contact unique (règlement (UE) 2022/2065 « DSA », art. 11 et 12) et point de contact
   * pour les injonctions de retrait de contenus terroristes (règlement (UE) 2021/784, art. 15).
   * Une même adresse peut servir aux autorités et aux membres ; elle doit être lue par un humain.
   */
  dsaContact: {
    email: string
    /** Langues acceptées (au moins le français ; plus une langue largement comprise). */
    languages: string
  }
  /** Données personnelles (RGPD). */
  privacy: {
    /** Adresse pour exercer ses droits (accès, effacement, opposition…). */
    email: string
    /**
     * Délégué à la protection des données (DPO). `null` = aucun DPO désigné : la désignation
     * n'est pas obligatoire ici (cf. docs/CONFORMITE.md), l'adresse ci-dessus sert de contact.
     */
    dpo: { name: string; email: string } | null
  }
  /**
   * Régions d'hébergement choisies dans les consoles Vercel et Supabase (à recopier telles
   * quelles, ex. « Paris, France (cdg1) » et « Paris, France (eu-west-3) »).
   */
  dataRegions: {
    vercelFunctions: string
    supabase: string
  }
  /**
   * Prestataire d'envoi des e-mails (liens de connexion). Le serveur SMTP par défaut de Supabase
   * n'est pas destiné à la production : un prestataire SMTP doit être choisi (sous-traitant RGPD).
   */
  emailProvider: {
    name: string
    address: string
    /** Pays de traitement des données. */
    location: string
  }
  /**
   * Médiateur de la consommation (code de la consommation, art. L612-1). Mettre `null` seulement si
   * un juriste confirme que la médiation est sans objet (ex. éditeur non professionnel, service
   * gratuit) : point non vérifié, cf. docs/CONFORMITE.md.
   */
  consumerMediator: { name: string; website: string } | null
  /** Hébergeurs (LCEN art. 1-1, I, 4° et 5°). */
  hosts: HostInfo[]
}

export const site: SiteConfig = {
  name: 'Entre-Deux',
  url: 'À_COMPLÉTER',
  minimumAge: 15,
  editor: {
    type: 'À_COMPLÉTER',
    name: 'À_COMPLÉTER',
    legalForm: 'À_COMPLÉTER',
    shareCapital: 'À_COMPLÉTER',
    address: 'À_COMPLÉTER',
    registration: 'À_COMPLÉTER',
    email: 'À_COMPLÉTER',
    phone: 'À_COMPLÉTER',
  },
  publicationDirector: 'À_COMPLÉTER',
  editorialManager: null,
  dsaContact: {
    email: 'À_COMPLÉTER',
    languages: 'français, anglais',
  },
  privacy: {
    email: 'À_COMPLÉTER',
    dpo: null,
  },
  dataRegions: {
    vercelFunctions: 'À_COMPLÉTER',
    supabase: 'À_COMPLÉTER',
  },
  emailProvider: {
    name: 'À_COMPLÉTER',
    address: 'À_COMPLÉTER',
    location: 'À_COMPLÉTER',
  },
  consumerMediator: {
    name: 'À_COMPLÉTER',
    website: 'À_COMPLÉTER',
  },
  hosts: [
    {
      role: 'Hébergement du site et des fonctions serveur',
      name: 'Vercel Inc.',
      // Adresse lue sur https://vercel.com/legal/privacy-notice (« Effective Date: June 1, 2026 »,
      // consultée le 4 décembre 2026), rubrique de contact : « privacy@vercel.com or write to us ».
      address: '440 N Barranca Avenue #4133, Covina, CA 91723, États-Unis',
      // Aucun numéro de téléphone trouvé sur les pages officielles consultées.
      phone: 'À_COMPLÉTER',
      email: 'privacy@vercel.com',
      source: 'https://vercel.com/legal/privacy-notice',
    },
    {
      role: 'Stockage des données (base de données, fichiers, authentification)',
      name: 'Supabase Pte. Ltd.',
      // Adresse lue sur https://supabase.com/terms (consultée le 4 décembre 2026) : « Supabase Pte.
      // Ltd., a Singapore corporate entity with a place of business located at 65 Chulia Street
      // #38-02/03, OCBC Centre, Singapore 049513, if Customer is not purchasing via AWS Marketplace ».
      // (Achat via AWS Marketplace : le cocontractant est alors « Supabase, Inc., having its registered
      // address at 3500 S. DuPont Highway, Dover, Kent County, DE 19901 » — même page.)
      address: '65 Chulia Street #38-02/03, OCBC Centre, Singapour 049513',
      // Aucun numéro de téléphone trouvé sur les pages officielles consultées.
      phone: 'À_COMPLÉTER',
      // Contact vie privée publié dans https://supabase.com/privacy.
      email: 'privacy@supabase.com',
      source: 'https://supabase.com/terms',
    },
  ],
}

/** Vrai si la valeur est le marqueur « À_COMPLÉTER ». */
export function isToComplete(value: unknown): value is ToComplete {
  return value === TO_COMPLETE
}

function collectMissing(value: unknown, path: string, out: string[]): void {
  if (isToComplete(value)) {
    out.push(path)
    return
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => collectMissing(item, `${path}[${index}]`, out))
    return
  }
  if (value !== null && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      collectMissing(child, path ? `${path}.${key}` : key, out)
    }
  }
}

/** Chemins des champs encore à compléter (ex. `editor.name`, `hosts[0].phone`). */
export function getMissingSiteFields(config: SiteConfig = site): string[] {
  const out: string[] = []
  collectMissing(config, '', out)
  return out
}

/** Vrai quand plus aucun champ ne vaut « À_COMPLÉTER » (condition nécessaire, pas suffisante, du lancement). */
export function isSiteConfigComplete(config: SiteConfig = site): boolean {
  return getMissingSiteFields(config).length === 0
}
