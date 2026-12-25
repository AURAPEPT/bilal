// Report-dresser — définition des champs, copie fidèle de la feuille « Saisie »
// du logiciel VP VPE DCVG (version 16).
//
// Chaque champ porte la référence de la cellule Excel d'origine (clé = cellule).
// `base` = numéro de colonne dans la feuille « Données » (colonne A de Saisie).
// Ces correspondances servent au calcul, à l'affichage et à l'export Excel.

export const TYPES_VERIF = [
  { label: 'Vérification périodique', code: 'PE' },
  { label: 'Mise En Service', code: 'MES' },
  { label: 'Vérification Primitive après réparation', code: 'PAR' },
];

export const PTZ_TYPES = ['PTZ', 'PTZ AGA NX19', 'PTZ AGA8 FULL', 'PTZ SGERG-88'];

// Types de champ : text, textarea, date, number, int, select (liste fermée),
// combo (liste + saisie libre), computed (calculé, lecture seule).
export const SECTIONS = [
  {
    id: 'demande', title: 'Demande & installation', icon: 'file',
    fields: [
      { key: 'C3', base: 3, label: 'Nom du demandeur de la vérification', type: 'text', required: true, help: 'Nom du demandeur --- Ville, exemple : GrDF TOULOUSE' },
      { key: 'C4', base: 4, label: 'Adresse du demandeur', type: 'text', required: true },
      { key: 'C5', base: 93, label: 'Département du demandeur', type: 'text', required: true, maxlength: 2, pattern: '^[0-9]{2}$|^2[AB]$', help: 'Département de 01 à 99 — pas de code postal', width: 'xs' },
      { key: 'C6', base: 5, label: "Adresse de l'installation", type: 'text', required: true },
      { key: 'C7', base: 6, label: 'Date de la vérification', type: 'date', required: true, help: 'Doit être antérieure à la date de fin de validité des moyens' },
      { key: 'C8', base: 7, label: 'Nom du détenteur', type: 'combo', list: 'detenteurs', required: true },
      { key: 'C9', base: 8, label: 'Identification point de comptage', type: 'text', help: 'N° GI, N° contrat…' },
      { key: 'C10', base: 107, label: 'Version du document', type: 'select', list: 'versions', required: true, def: 'V1' },
      { key: 'B11', label: "Type d'intervention", type: 'select', list: 'typesVerif', required: true, help: "Sélectionner le type d'intervention" },
    ],
  },
  {
    id: 'prelim', title: 'Vérifications préliminaires', icon: 'check',
    fields: [
      { key: 'C13', base: 95, label: 'Date dernière VPE du DCVG', type: 'date', check: 'F13' },
      { key: 'C14', base: 10, label: 'Date dernière vérification par un organisme désigné', type: 'date', check: 'F14' },
      { key: 'C15', base: 11, label: 'Date prochaine vérification périodique du compteur', type: 'date', check: 'F15' },
      { key: 'C16', base: 9, label: 'Présence de la marque de VP (2ème phase et/ou réparation)', type: 'select', list: 'choix1', check: 'F16' },
      { key: 'C17', base: 109, label: 'Conformité de la plaque signalétique', type: 'select', list: 'ouiNon', check: 'F17' },
      { key: 'C19', base: 12, label: 'Scellements métrologiques sur le DCVG', type: 'select', list: 'ouiNon', check: 'F19' },
      { key: 'C20', base: 13, label: 'Scellement capteur de T°', type: 'select', list: 'ouiNon' },
      { key: 'C21', base: 14, label: 'Scellement capteur de Pr', type: 'select', list: 'ouiNon' },
      { key: 'C22', base: 15, label: "Scellement de l'émetteur d'impulsion", type: 'select', list: 'ouiNon' },
      { key: 'C23', base: 22, label: 'N° et date du CET', type: 'combo', list: 'approbations' },
      { key: 'C24', base: 96, label: 'Version métrologique', type: 'text', width: 'sm' },
      { key: 'C25', base: 98, label: 'Checksum', type: 'combo', list: 'checksums', width: 'sm' },
    ],
  },
  {
    id: 'dcvg', title: 'DCVG (dispositif de conversion)', icon: 'cpu',
    fields: [
      { key: 'C28', base: 17, label: 'Type (1 ou 2)', type: 'select', options: ['1', '2'], numeric: true, width: 'xs', def: '1' },
      { key: 'C29', base: 18, label: 'Conversion (T, PT ou PTZ)', type: 'select', list: 'conversions', required: true, width: 'sm' },
      { key: 'C30', base: 19, label: 'Identification', type: 'combo', list: 'identDcvg', required: true },
      { key: 'C31', base: 20, label: 'Fabricant', type: 'combo', list: 'fabDcvg' },
      { key: 'C32', base: 21, label: 'N° de série', type: 'text', required: true, serial: true },
      { key: 'C33', base: 23, label: 'Température de base (Tb) en °K', type: 'number', def: '273.15', width: 'sm' },
      { key: 'C34', base: 24, label: 'Pression de base (Pb) en bar', type: 'number', def: '1.01325', width: 'sm' },
      { key: 'C35', base: 25, label: 'Nature du gaz', type: 'select', list: 'gaz', def: 'NATUREL', width: 'sm' },
      { key: 'C36', base: 26, label: 'Facteur de compressibilité de base (Zb)', type: 'number', def: '1', width: 'sm', decimals: 4 },
      { key: 'C37', base: 27, label: "Poids d'entrée d'impulsion en m³", type: 'number', width: 'sm', check: 'F37' },
      { key: 'C38', base: 28, label: "Plage de température d'utilisation en °C", type: 'combo', list: 'plagesT', width: 'sm' },
      { key: 'C39', base: 29, label: "Plage de pression d'utilisation en bar", type: 'combo', list: 'plagesP', width: 'sm', check: 'F39' },
      { key: 'C40', base: 30, label: "Poids d'impulsion Vb retransmis en Nm³", type: 'number', width: 'sm' },
      { key: 'C41', base: 31, label: "Poids d'impulsion Vm retransmis en m³", type: 'number', width: 'sm' },
      { key: 'C42', base: 32, label: 'Durée de la pile', type: 'text', width: 'sm' },
    ],
  },
  {
    id: 'enreg', title: 'Enregistreur', icon: 'hdd',
    fields: [
      { key: 'C45', base: 33, label: 'Identification', type: 'combo', list: 'identEnreg' },
      { key: 'C46', base: 34, label: 'Fabricant', type: 'combo', list: 'fabEnreg' },
      { key: 'C47', base: 35, label: 'N° de série', type: 'text', serial: true },
      { key: 'C48', base: 36, label: 'N° de téléphone', type: 'text' },
      { key: 'C49', base: 37, label: 'Durée de la pile', type: 'text', width: 'sm' },
    ],
  },
  {
    id: 'capteurs', title: 'Capteur de pression / capteur de température', icon: 'gauge',
    fields: [
      { key: 'C52', base: 38, label: 'N° de série pression', type: 'text', serial: true },
      { key: 'C53', base: 39, label: "Plage de pression d'utilisation en bar", type: 'combo', list: 'plagesP', width: 'sm', check: 'F53' },
      { key: 'C54', base: 16, label: 'N° sonde de T°C', type: 'text', serial: true },
    ],
  },
  {
    id: 'compteur', title: 'Compteur', icon: 'meter',
    fields: [
      { key: 'C57', base: 40, label: 'Identification', type: 'combo', list: 'identCompteur' },
      { key: 'C58', base: 41, label: 'Fabricant', type: 'combo', list: 'fabCompteur' },
      { key: 'C59', base: 42, label: 'N° de série', type: 'text', serial: true },
      { key: 'C60', base: 97, label: 'N° de série fabrication', type: 'text', serial: true },
      { key: 'C61', base: 43, label: 'Calibre', type: 'combo', list: 'calibres', width: 'sm' },
      { key: 'C62', base: 44, label: 'Année de fabrication', type: 'int', min: 1900, width: 'sm' },
      { key: 'C63', base: 45, label: "Poids d'impulsion en m³", type: 'number', width: 'sm', check: 'F63' },
    ],
  },
  {
    id: 'docs', title: 'Documents de référence', icon: 'book',
    fields: [
      { key: 'C66', base: 46, label: 'Procédure de vérification', type: 'computed' },
      { key: 'C67', base: 47, label: "Calcul d'incertitude des moyens", type: 'computed' },
      { key: 'C68', label: 'Paramétrage du tableur', type: 'computed' },
    ],
  },
  {
    id: 'site', title: 'Essai de mesurage — site', icon: 'map',
    fields: [
      { key: 'C72', base: 50, label: 'Altitude sur le site en m', type: 'number', width: 'sm', help: 'Obligatoire pour un DCVG de conversion T' },
      { key: 'C73', base: 51, label: 'Pression atmosphérique moyenne du lieu PALT (bar)', type: 'computed', fmt: 'n5' },
      { key: 'C70', base: 48, label: 'Référence borne (DCVG T)', type: 'text', width: 'sm' },
      { key: 'C71', base: 49, label: 'Référence altitude (DCVG T)', type: 'text', width: 'sm' },
    ],
  },
  {
    id: 'pdf', title: "Contrôle de l'erreur au point de fonctionnement", icon: 'target',
    fields: [
      { key: 'C76', base: 99, label: 'Coefficient C affichage DCVG', type: 'number', width: 'sm' },
      { key: 'C77', base: 100, label: 'Pression affichage DCVG', type: 'number', width: 'sm' },
      { key: 'C78', base: 101, label: 'Pression étalon (bar abs.)', type: 'number', expr: true, width: 'sm', help: 'Accepte un calcul, ex. 3.215+1.01325' },
      { key: 'C79', base: 102, label: 'Température étalon (°C)', type: 'number', width: 'sm' },
      { key: 'C80', base: 103, label: 'Facteur de compressibilité Z', type: 'number', width: 'sm', decimals: 4, help: 'Z calculé au point de fonctionnement — 4 chiffres après la virgule' },
      { key: 'C81', base: 104, label: 'Coefficient C', type: 'computed', fmt: 'n6' },
      { key: 'C82', base: 105, label: 'Erreur en % C', type: 'computed', fmt: 'pct3', check: 'F82' },
      { key: 'C83', base: 106, label: 'Erreur en % P', type: 'computed', fmt: 'pct3' },
    ],
  },
  {
    id: 'mesures', title: 'Relevés de pression et de température', icon: 'activity', readings: true,
    fields: [
      { key: 'C85', base: 52, label: 'Pression atmosphérique PBARO (bar)', type: 'number', width: 'sm', required: true },
      { key: 'C86', base: 53, label: 'Pression du réseau en bar (relative) — moyenne', type: 'computed', fmt: 'n4' },
      { key: 'C87', base: 54, label: 'Pression ABSOLUE du réseau PMANO (bar)', type: 'computed', fmt: 'n4' },
      { key: 'C88', label: 'Dispersion PMANO sur relevés (bar)', type: 'computed', fmt: 'n4', check: 'Z157' },
      { key: 'C89', label: 'Température ambiante en °C', type: 'number', width: 'sm', required: true, check: 'F89' },
      { key: 'C90', base: 55, label: 'Température Tm en °C — moyenne', type: 'computed', fmt: 'n3' },
      { key: 'C91', label: 'Dispersion Tm sur relevés (°C)', type: 'computed', fmt: 'n3', check: 'Z172' },
      { key: 'C92', base: 56, label: 'Facteur de compressibilité Z', type: 'number', width: 'sm', decimals: 4, help: 'Z calculé — 4 chiffres après la virgule' },
      { key: 'C93', label: 'Zb/Z', type: 'computed', fmt: 'n4' },
    ],
  },
  {
    id: 'simulation', title: 'Simulation', icon: 'play',
    fields: [
      { key: 'C96', base: 58, label: 'VM départ sur le DCVG en m³', type: 'number', width: 'sm' },
      { key: 'C97', base: 59, label: 'VM arrivée sur le DCVG en m³', type: 'number', width: 'sm' },
      { key: 'C98', base: 60, label: 'VB départ sur le DCVG en Nm³', type: 'number', width: 'sm' },
      { key: 'C99', base: 61, label: 'VB arrivée sur le DCVG en Nm³', type: 'number', width: 'sm' },
      { key: 'C95', base: 57, label: 'Valeur simulée en m³', type: 'computed', fmt: 'n0', check: 'F95' },
      { key: 'C101', base: 62, label: 'Facteur de correction C mesuré', type: 'computed', fmt: 'n3' },
      { key: 'C102', base: 63, label: 'Facteur de correction C théorique', type: 'computed', fmt: 'n3' },
    ],
  },
  {
    id: 'fonctionnel', title: 'Essai fonctionnel', icon: 'bell',
    fields: [
      { key: 'C105', base: 64, label: 'Alarme T° maxi', type: 'select', list: 'conformite', check: 'F105' },
      { key: 'C106', base: 65, label: 'Alarme T° mini', type: 'select', list: 'conformite', check: 'F106' },
      { key: 'C107', base: 66, label: 'Alarme Pr maxi', type: 'select', list: 'conformite', check: 'F107' },
      { key: 'C108', base: 67, label: 'Alarme Pr mini', type: 'select', list: 'conformite', check: 'F108' },
    ],
  },
  {
    id: 'resultats', title: "Résultats de l'essai", icon: 'award',
    fields: [
      { key: 'C110', label: 'Tolérance', type: 'computed', fmt: 'pct1' },
      { key: 'C111', base: 68, label: 'Erreur en %', type: 'computed', fmt: 'pct2', check: 'F111' },
      { key: 'C112', base: 69, label: 'Incertitude', type: 'computed', fmt: 'pct2', check: 'F112' },
      { key: 'C113', base: 70, label: 'Instrument accepté', type: 'computed' },
      { key: 'C114', base: 71, label: 'Motif du refus', type: 'combo', list: 'motifs', help: 'Choisir dans la liste la raison du refus' },
      { key: 'C115', base: 72, label: 'Nombre de vignettes apposées', type: 'computed' },
      { key: 'C116', base: 111, label: 'Nombre de marques réparateur apposées', type: 'computed' },
      { key: 'C117', base: 73, label: 'Nombre de marques fabricant et CT95 apposées', type: 'text', help: 'Nombre de marques + unité (ex. marques Elster)' },
      { key: 'C118', base: 108, label: 'Mise à jour du carnet métrologique', type: 'select', list: 'ouiNon' },
    ],
  },
  {
    id: 'index', title: 'Relevé des index', icon: 'list', indexes: true,
    fields: [
      { key: 'C120', base: 74, label: 'Volume mesuré compteur en m³', type: 'number', group: 'avant' },
      { key: 'C121', base: 75, label: 'Volume mesuré DCVG en m³', type: 'number', group: 'avant' },
      { key: 'C122', base: 76, label: 'Volume de base DCVG en Nm³', type: 'number', group: 'avant' },
      { key: 'C123', base: 77, label: 'Volume mesuré enregistreur en m³', type: 'number', group: 'avant' },
      { key: 'C124', base: 78, label: 'Volume de base enregistreur en Nm³', type: 'number', group: 'avant' },
      { key: 'C127', base: 79, label: 'Volume mesuré compteur en m³', type: 'number', group: 'apres' },
      { key: 'C128', base: 80, label: 'Volume mesuré DCVG en m³', type: 'number', group: 'apres' },
      { key: 'C129', base: 81, label: 'Volume de base DCVG en Nm³', type: 'number', group: 'apres' },
      { key: 'C130', base: 82, label: 'Volume mesuré enregistreur en m³', type: 'number', group: 'apres' },
      { key: 'C131', base: 83, label: 'Volume de base enregistreur en Nm³', type: 'number', group: 'apres' },
      { key: 'C134', base: 84, label: 'Volume mesuré compteur en m³', type: 'computed', group: 'ecart' },
      { key: 'C135', base: 85, label: 'Volume mesuré DCVG en m³', type: 'computed', group: 'ecart' },
      { key: 'C136', base: 86, label: 'Volume de base DCVG en Nm³', type: 'computed', group: 'ecart' },
      { key: 'C137', base: 87, label: 'Volume mesuré enregistreur en m³', type: 'computed', group: 'ecart' },
      { key: 'C138', base: 88, label: 'Volume de base enregistreur en Nm³', type: 'computed', group: 'ecart' },
    ],
  },
  {
    id: 'divers', title: 'Clôture', icon: 'flag',
    fields: [
      { key: 'C140', base: 89, label: 'Attachement N°', type: 'text', width: 'sm' },
      { key: 'C142', base: 110, label: 'N° de vignette', type: 'text', width: 'sm' },
      { key: 'C141', base: 90, label: 'Observations', type: 'textarea' },
    ],
  },
];

// Relevés (zone de calcul X146:X156 et X161:X171)
export const PRESSURE_READINGS = Array.from({ length: 11 }, (_, i) => 'X' + (146 + i));
export const TEMP_READINGS = Array.from({ length: 11 }, (_, i) => 'X' + (161 + i));

export const ALL_FIELDS = SECTIONS.flatMap((s) => s.fields);
export const FIELD = Object.fromEntries(ALL_FIELDS.map((f) => [f.key, f]));
export const INPUT_KEYS = [
  ...ALL_FIELDS.filter((f) => f.type !== 'computed').map((f) => f.key),
  ...PRESSURE_READINGS,
  ...TEMP_READINGS,
];

// Champs recopiés quand on part d'un rapport existant (macro « Copie_colle » :
// on garde l'administratif et l'identification, on vide les mesures).
export const COPY_KEYS = [
  'C3', 'C4', 'C5', 'C6', 'C8', 'C9', 'C10', 'B11', 'C13', 'C14', 'C15', 'C16', 'C17', 'C19', 'C20', 'C21', 'C22', 'C23', 'C24', 'C25',
  'C28', 'C29', 'C30', 'C31', 'C32', 'C33', 'C34', 'C35', 'C36', 'C37', 'C38', 'C39', 'C40', 'C41', 'C42',
  'C45', 'C46', 'C47', 'C48', 'C49', 'C52', 'C53', 'C54', 'C57', 'C58', 'C59', 'C60', 'C61', 'C62', 'C63', 'C70', 'C72',
];

// Feuille « Données » : colonne -> source (row 2 du classeur d'origine).
// 'S:C3' = Saisie!C3 ; autres = valeurs spéciales.
export const DONNEES_COLUMNS = [
  ['A', 'rec'], ['B', 'S:C2'], ['C', 'S:C3'], ['D', 'S:C4'], ['E', 'S:C6'], ['F', 'S:C7'], ['G', 'S:C8'], ['H', 'S:C9'],
  ['I', 'S:C16'], ['J', 'S:C14'], ['K', 'S:C15'], ['L', 'S:C19'], ['M', 'S:C20'], ['N', 'S:C21'], ['O', 'S:C22'], ['P', 'S:C54'],
  ['Q', 'S:C28'], ['R', 'S:C29'], ['S', 'S:C30'], ['T', 'S:C31'], ['U', 'S:C32'], ['V', 'S:C23'], ['W', 'S:C33'], ['X', 'S:C34'],
  ['Y', 'S:C35'], ['Z', 'S:C36'], ['AA', 'S:C37'], ['AB', 'S:C38'], ['AC', 'S:C39'], ['AD', 'S:C40'], ['AE', 'S:C41'], ['AF', 'S:C42'],
  ['AG', 'S:C45'], ['AH', 'S:C46'], ['AI', 'S:C47'], ['AJ', 'S:C48'], ['AK', 'S:C49'], ['AL', 'S:C52'], ['AM', 'S:C53'], ['AN', 'S:C57'],
  ['AO', 'S:C58'], ['AP', 'S:C59'], ['AQ', 'S:C61'], ['AR', 'S:C62'], ['AS', 'S:C63'], ['AT', 'S:C66'], ['AU', 'S:C67'], ['AV', 'S:C70'],
  ['AW', 'S:C71'], ['AX', 'S:C72'], ['AY', 'S:C73'], ['AZ', 'S:C85'], ['BA', 'S:C86'], ['BB', 'S:C87'], ['BC', 'S:C90'], ['BD', 'S:C92'],
  ['BE', 'S:C95'], ['BF', 'S:C96'], ['BG', 'S:C97'], ['BH', 'S:C98'], ['BI', 'S:C99'], ['BJ', 'S:C101'], ['BK', 'S:C102'], ['BL', 'S:C105'],
  ['BM', 'S:C106'], ['BN', 'S:C107'], ['BO', 'S:C108'], ['BP', 'S:C111'], ['BQ', 'S:C112'], ['BR', 'S:C113'], ['BS', 'S:C114'], ['BT', 'S:C115'],
  ['BU', 'S:C117'], ['BV', 'S:C120'], ['BW', 'S:C121'], ['BX', 'S:C122'], ['BY', 'S:C123'], ['BZ', 'S:C124'], ['CA', 'S:C127'], ['CB', 'S:C128'],
  ['CC', 'S:C129'], ['CD', 'S:C130'], ['CE', 'S:C131'], ['CF', 'S:C134'], ['CG', 'S:C135'], ['CH', 'S:C136'], ['CI', 'S:C137'], ['CJ', 'S:C138'],
  ['CK', 'S:C140'], ['CL', 'S:C141'], ['CM', 'zbz'], ['CN', 'verif'], ['CO', 'S:C5'], ['CP', 'verificateur'], ['CQ', 'S:C13'], ['CR', 'S:C24'],
  ['CS', 'S:C60'], ['CT', 'S:C25'], ['CU', 'S:C76'], ['CV', 'S:C77'], ['CW', 'S:C78'], ['CX', 'S:C79'], ['CY', 'S:C80'], ['CZ', 'S:C81'],
  ['DA', 'S:C82'], ['DB', 'S:C83'], ['DC', 'S:C10'], ['DD', 'S:C118'], ['DE', 'S:C17'], ['DF', 'S:C142'], ['DG', 'S:C116'],
];

// Messages de la colonne X de Saisie (consignes affichées quand un contrôle échoue)
export const CHECK_MESSAGES = {
  F11: 'Validité des moyens dépassée — vérifier les dates de validité, prévenir le gestionnaire des moyens',
  F13: 'PREVENIR LA DREETS',
  F14: 'PREVENIR LA DREETS',
  F15: 'ABANDON + PREVENIR LA DREETS',
  F16: 'FAIRE VP + PREVENIR LA DREETS',
  F17: 'ABANDON + PREVENIR LA DREETS',
  F19: 'ABANDON + PREVENIR LA DREETS + VP',
  F37: 'ABANDON + PREVENIR LA DREETS + REPARATION',
  F39: 'ABANDON + PREVENIR LA DREETS + REPARATION',
  F53: 'ABANDON + PREVENIR LA DREETS + REPARATION',
  F63: 'ABANDON + PREVENIR LA DREETS + REPARATION',
  F82: "Erreur au point de fonctionnement hors tolérance",
  F89: "ABANDON + PREVENIR LA DREETS (vérifier la plage de température de fonctionnement de l'appareil)",
  F95: 'Volume simulé différent de 1000 × poids d\'impulsion',
  F105: 'ABANDON + PREVENIR LA DREETS + REPARATION',
  F106: 'ABANDON + PREVENIR LA DREETS + REPARATION',
  F107: 'ABANDON + PREVENIR LA DREETS + REPARATION',
  F108: 'ABANDON + PREVENIR LA DREETS + REPARATION',
  F111: 'Erreur hors tolérance',
  F112: 'Incertitude ≥ 0,4 % (indicatif, non pris en compte dans la sanction — comme dans le tableur)',
  Z157: 'ALERTE, REFAIRE UN ESSAI (dispersion pression > 5 % de la moyenne)',
  Z172: 'ALERTE, REFAIRE UN ESSAI (dispersion température > 2 °C)',
};

export const CHECK_LABELS = {
  F11: 'Validité des moyens', F13: 'Délai VPE DCVG (12 mois)', F14: 'Vérification organisme désigné (36 mois)',
  F15: 'Échéance VPE compteur', F16: 'Marque de VP', F17: 'Plaque signalétique', F19: 'Scellements DCVG',
  F37: "Poids d'impulsion DCVG = compteur", F39: 'Plage de pression DCVG = capteur', F53: 'Plage de pression capteur = DCVG',
  F63: "Poids d'impulsion compteur = DCVG", F82: 'Erreur au point de fonctionnement', F89: 'Température ambiante',
  F95: 'Volume simulé', F105: 'Alarme T° maxi', F106: 'Alarme T° mini', F107: 'Alarme Pr maxi', F108: 'Alarme Pr mini',
  F111: 'Erreur de l\'essai', F112: 'Incertitude', Z157: 'Dispersion pression', Z172: 'Dispersion température',
};

// Anomalies proposées sur le courrier FOR SCE 022
export const ANOMALIES_022 = [
  'Délai de vérification du compteur dépassé',
  'Délai de vérification par un organisme indépendant dépassé',
  'Erreur du dispositif de conversion de volume de gaz hors tolérance',
  'Absence de marque réglementaire VPE',
  'Délai de vérification périodique du dispositif de conversion de volume de gaz dépassé',
  'Absence de scellement métrologique sur le dispositif de conversion de volume de gaz',
  'Position des doigts de gant non conforme',
  'Position sonde / capteur non conforme',
  "Poids d’impulsion du compteur différent de celui du dispositif de conversion de volume ",
  'Fonctionnement des alarmes non conforme',
];

export function typeCode(label) {
  const t = TYPES_VERIF.find((x) => x.label === label);
  return t ? t.code : '';
}

export function typeTitle(code) {
  return code === 'PE' ? 'VERIFICATION PERIODIQUE'
    : code === 'MES' ? 'MISE EN SERVICE'
      : code === 'PAR' ? 'VERIFICATION PRIMITIVE APRES REPARATION' : '';
}
