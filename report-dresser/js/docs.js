// Documents imprimables générés à partir d'un rapport (mise en page A4).
// Chaque champ reprend la cellule correspondante des feuilles Rapport,
// Constat, Fiche Grdf, FOR SCE 022, FOR SCE 119 et Fiches GRT du classeur.
import { esc, fmtNum, fmtPct, fmtDate } from './util.js';
import { fileSrc } from './env.js';
import { FIELD, ANOMALIES_022, typeTitle } from '../shared/schema.js';
import { parseNumber, serialToDate } from '../shared/calc.js';

// Logo du modèle importé, sinon logo Dresser fourni avec l'application
const logoImg = (ctx) => `<img ${fileSrc(ctx.logo ? '/assets/logo' : 'img/dresser-logo.png')} alt="Dresser Utility Solutions">`;

// Valeur « Données » d'un champ : saisie typée ou valeur calculée figée
function makeGetter(r) {
  const S = r.computed?.S || {};
  return (key) => {
    const f = FIELD[key];
    let v;
    if (key in S && (!f || f.type === 'computed' || key === 'C2')) v = S[key];
    else {
      v = r.inputs[key];
      if (v !== undefined && f && (f.type === 'number' || f.type === 'int' || f.numeric)) v = parseNumber(v);
    }
    if (v && typeof v === 'object' && v.err) return v.err;
    return v === undefined || v === null ? '' : v;
  };
}
// IF(VLOOKUP(...)=0,"",VLOOKUP(...)) : 0 et vide s'affichent vides
const nz = (v) => (v === 0 || v === '' || v === null || v === undefined ? '' : v);
const n = (v, d) => (typeof v === 'number' ? fmtNum(v, d) : esc(v));
const t = (v) => esc(typeof v === 'number' ? fmtNum(v) : v);
const monthYear = (iso) => {
  if (!iso) return '';
  const [y, m] = String(iso).split('-');
  const mois = ['janv', 'févr', 'mars', 'avr', 'mai', 'juin', 'juil', 'août', 'sept', 'oct', 'nov', 'déc'];
  return `${mois[+m - 1]}-${y.slice(2)}`;
};

function header(r, ctx, title, { extraRight = '' } = {}) {
  const g = makeGetter(r);
  return `<div class="d-head">
    <div class="d-logo">${logoImg(ctx)}</div>
    <div class="d-addr">${esc(r.refs.adresseEntete || r.refs.organisme?.adresse || '')}</div>
    <div class="d-dates">
      <div><span>Date de la vérification :</span><b>${esc(fmtDate(r.inputs.C7))}</b></div>
      <div><span>Date d'émission :</span><b>${esc(fmtDate(r.emission_date || new Date().toISOString().slice(0, 10)))}</b></div>
      <div class="small"><span>Dernier passage d'un organisme tiers :</span><b>${esc(fmtDate(r.inputs.C14))}</b></div>
      ${extraRight}
    </div>
  </div>
  <div class="d-title"><div><span class="d-title-main">${esc(title)} ${esc(typeTitle(r.computed?.code))}</span><span class="d-no">N° : <b>${esc(g('C2'))}</b></span></div>
    <div class="d-attach">Attachement n° <b>${esc(nz(g('C140')))}</b></div></div>`;
}

function identification(r, compact = false) {
  const g = makeGetter(r);
  return `<div class="d-band">IDENTIFICATION DE L'INSTRUMENT A VERIFIER</div>
  <div class="d-grid2">
    <div>
      <div class="d-sub">${esc(r.refs.categorie || 'Dispositif de conversion de volume de gaz')}</div>
      <dl class="d-dl">
        <dt>Date et N° CET :</dt><dd>${t(nz(g('C23')))}</dd>
        <dt>Type :</dt><dd>${t(nz(g('C28')))}</dd>
        <dt>Désignation :</dt><dd>${t(nz(g('C30')))}</dd>
        <dt>N° série capteur pression :</dt><dd>${t(nz(g('C52')))}</dd>
        <dt>Plage de pression :</dt><dd>${t(nz(g('C39')))} <i>bar</i></dd>
        <dt>N° série sonde de T°C :</dt><dd>${t(nz(g('C54')))}</dd>
        <dt>Plage de température :</dt><dd>${t(nz(g('C38')))} <i>°C</i></dd>
      </dl>
      ${compact ? '' : `<div class="d-sub u">Valeurs de base associées</div>
      <dl class="d-dl">
        <dt>Température de base (Tb) :</dt><dd>${n(nz(g('C33')))} <i>°K</i></dd>
        <dt>Pression de base (Pb) :</dt><dd>${n(nz(g('C34')))} <i>bar</i></dd>
        <dt>BF 1 IMP :</dt><dd>${n(nz(g('C37')))} <i>m³</i></dd>
      </dl>`}
    </div>
    <div>
      <dl class="d-dl">
        <dt>Version métrologique :</dt><dd>${t(nz(g('C24')))}</dd>
        <dt>Checksum :</dt><dd>${t(nz(g('C25')))}</dd>
        <dt>Durée de la pile :</dt><dd>${t(nz(g('C42')))}</dd>
        <dt>Constructeur :</dt><dd>${t(nz(g('C31')))}</dd>
        <dt>Modèle :</dt><dd>${t(nz(g('C29')))}</dd>
        <dt>N° de série :</dt><dd><b>${t(nz(g('C32')))}</b></dd>
        <dt>Poids d'impulsion d'entrée :</dt><dd>${n(nz(g('C37')))} <i>m³</i></dd>
        <dt>Vb retransmis :</dt><dd>${n(nz(g('C40')))} <i>Nm³</i></dd>
        <dt>Vm retransmis :</dt><dd>${n(nz(g('C41')))} <i>m³</i></dd>
      </dl>
      ${compact ? '' : `<dl class="d-dl">
        <dt>Nature du gaz :</dt><dd>${t(nz(g('C35')))}</dd>
        <dt>Facteur compressibilité de base (Zb) :</dt><dd>${n(nz(g('C36')))}</dd>
        <dt>Facteur compressibilité (Z) :</dt><dd>${n(nz(g('C92')))}</dd>
      </dl>`}
    </div>
  </div>`;
}

function compteurEnreg(r) {
  const g = makeGetter(r);
  return `<div class="d-grid2 d-box">
    <div><div class="d-sub u">Compteur associé</div>
      <dl class="d-dl">
        <dt>Désignation :</dt><dd>${t(nz(g('C57')))}</dd>
        <dt>Fabricant :</dt><dd>${t(nz(g('C58')))}</dd>
        <dt>Année de fabrication :</dt><dd>${t(nz(g('C62')))}</dd>
      </dl></div>
    <div><dl class="d-dl">
        <dt>Calibre :</dt><dd>${t(nz(g('C61')))}</dd>
        <dt>N° de série :</dt><dd>${t(nz(r.inputs.C59))}</dd>
        <dt>N° de série fabrication :</dt><dd>${t(nz(r.inputs.C60))}</dd>
        <dt>Date prochaine VPE :</dt><dd>${esc(monthYear(r.inputs.C15))}</dd>
        <dt>BF 1 IMP :</dt><dd>${n(nz(g('C63')))} <i>m³</i></dd>
      </dl></div>
  </div>
  <div class="d-grid2 d-box">
    <div><div class="d-sub u">Enregistreur associé</div>
      <dl class="d-dl">
        <dt>Désignation :</dt><dd>${t(nz(g('C45')))}</dd>
        <dt>N° de téléphone :</dt><dd>${t(nz(r.inputs.C48))}</dd>
      </dl></div>
    <div><dl class="d-dl">
        <dt>Fabricant :</dt><dd>${t(nz(g('C46')))}</dd>
        <dt>Durée de la pile :</dt><dd>${t(nz(g('C49')))}</dd>
        <dt>N° de série :</dt><dd>${t(nz(r.inputs.C47))}</dd>
      </dl></div>
  </div>`;
}

function indexTable(r) {
  const g = makeGetter(r);
  const z = (v) => (v === '' ? '0' : n(v));
  return `<table class="d-table">
    <thead><tr><th colspan="2"></th><th>Avant interv.</th><th>Après interv.</th><th>Écarts</th></tr></thead>
    <tbody>
      <tr><th>COMPTEUR</th><td>Volume mesuré en m³</td><td>${n(nz(g('C120')))}</td><td>${n(nz(g('C127')))}</td><td>${z(nz(g('C134')))}</td></tr>
      <tr><th rowspan="2">CONVERTISSEUR</th><td>Volume mesuré en m³</td><td>${n(nz(g('C121')))}</td><td>${n(nz(g('C128')))}</td><td>${z(nz(g('C135')))}</td></tr>
      <tr><td>Volume de base en Nm³</td><td>${n(nz(g('C122')))}</td><td>${n(nz(g('C129')))}</td><td>${z(nz(g('C136')))}</td></tr>
      <tr><th rowspan="2">ENREGISTREUR</th><td>Volume mesuré en m³</td><td>${n(nz(g('C123')))}</td><td>${n(nz(g('C130')))}</td><td>${z(nz(g('C137')))}</td></tr>
      <tr><td>Volume de base en Nm³</td><td>${n(nz(g('C124')))}</td><td>${n(nz(g('C131')))}</td><td>${z(nz(g('C138')))}</td></tr>
    </tbody></table>`;
}

function signatureBox(r, ctx) {
  return `<div class="d-sign">${r.signature ? `<img src="${esc(r.signature)}" alt="Signature">` : r.status === 'valide' ? '' : '<span class="muted">Signature</span>'}</div>`;
}

// signature du client recueillie sur l'écran en fin d'intervention (facultative)
function clientSignBox(r) {
  if (r.extra?.clientAbsent) return '<div class="d-sign d-sign-absent">Client absent lors de l\'intervention</div>';
  const cs = r.extra?.clientSign;
  return `<div class="d-sign">${cs?.img ? `<img src="${esc(cs.img)}" alt="Signature du client">` : ''}</div>${cs?.img && cs.name ? `<small class="d-sign-name">${esc(cs.name)}</small>` : ''}`;
}

function watermark(r) { return r.status === 'brouillon' ? '<div class="d-watermark">BROUILLON</div>' : r.status === 'annule' ? '<div class="d-watermark">ANNULÉ</div>' : ''; }

// ---------------- Rapport FOR SCE 019 ----------------
export function rapport(r, ctx) {
  const g = makeGetter(r);
  const S = r.computed?.S || {};
  const conf = S.C113 === 'RECONNU CONFORME';
  const vbDep = nz(g('C98')), vbArr = nz(g('C99'));
  const vbSim = (parseNumber(r.inputs.C99) || 0) - (parseNumber(r.inputs.C98) || 0);
  const simul = typeof S.C95 === 'number' ? S.C95 : 0;
  const cRef = typeof S.C102 === 'number' ? S.C102 : null;
  const zbz = typeof parseNumber(r.inputs.C36) === 'number' && typeof parseNumber(r.inputs.C92) === 'number' && parseNumber(r.inputs.C92) !== 0
    ? parseNumber(r.inputs.C36) / parseNumber(r.inputs.C92) : '';
  return `<article class="a4 doc">${watermark(r)}
    ${header(r, ctx, 'RAPPORT DE')}
    <div class="d-grid2 d-box">
      <div><dl class="d-dl wide"><dt>Demandeur :</dt><dd><b>${t(g('C3'))}</b><br>${t(g('C4'))}</dd>
        <dt>Lieu de vérification :</dt><dd><b>${t(g('C6'))}</b></dd>
        <dt>Version de document :</dt><dd>${t(g('C10'))}</dd></dl></div>
      <div><dl class="d-dl wide"><dt>Détenteur :</dt><dd>${t(g('C8'))}</dd>
        <dt>Identification point de comptage :</dt><dd>${t(g('C9'))}</dd></dl></div>
    </div>
    ${identification(r)}
    ${compteurEnreg(r)}
    <div class="d-band">RELEVÉS DE L'ESSAI</div>
    <div class="d-grid3">
      <dl class="d-dl"><dt>Pres. atmosphérique :</dt><dd>${n(nz(g('C85')), 3)} <i>bar</i></dd><dt>Pression du réseau :</dt><dd>${n(nz(g('C86')), 3)} <i>bar</i></dd></dl>
      <dl class="d-dl"><dt>Pression absolue :</dt><dd>${n(nz(g('C87')), 3)} <i>bar</i></dd><dt>Température gaz :</dt><dd>${n(nz(g('C90')), 2)} <i>°C</i></dd></dl>
      <dl class="d-dl"><dt>Zb / Z :</dt><dd>${n(zbz, 4)}</dd></dl>
    </div>
    <div class="d-grid2">
      <dl class="d-dl"><dt>VB départ en Nm³ :</dt><dd>${vbDep === '' ? '0' : n(vbDep)}</dd><dt>VB arrivée en Nm³ :</dt><dd>${vbArr === '' ? '0' : n(vbArr)}</dd><dt>VB simulé en Nm³ :</dt><dd>${n(vbSim)}</dd></dl>
      <dl class="d-dl"><dt>VM départ en m³ :</dt><dd>${nz(g('C96')) === '' ? '0' : n(g('C96'))}</dd><dt>VM arrivée en m³ :</dt><dd>${n(nz(g('C97')))}</dd><dt>VM simulé en m³ :</dt><dd>${n(nz(g('C95')))}</dd></dl>
    </div>
    <p class="d-note">Pour les dispositifs de conversion de volume de gaz sensibles uniquement à la température</p>
    <div class="d-grid2">
      <dl class="d-dl"><dt>Pres. atm moyenne du site :</dt><dd>${n(nz(g('C73')), 5)} <i>bar</i></dd>${nz(g('C70')) !== '' ? `<dt>Référence borne :</dt><dd>${t(g('C70'))}</dd>` : ''}</dl>
      <dl class="d-dl"><dt>Altitude du site :</dt><dd>${n(nz(g('C72')))} <i>m</i></dd>${nz(g('C71')) !== '' ? `<dt>Référence altitude :</dt><dd>${t(g('C71'))}</dd>` : ''}</dl>
    </div>
    <div class="d-band">ESSAI DES ALARMES</div>
    <div class="d-grid2">
      <dl class="d-dl"><dt>Alarme pression max. :</dt><dd>${t(nz(g('C107')))}</dd><dt>Alarme pression min. :</dt><dd>${t(nz(g('C108')))}</dd></dl>
      <dl class="d-dl"><dt>Alarme T° max. :</dt><dd>${t(nz(g('C105')))}</dd><dt>Alarme T° min. :</dt><dd>${t(nz(g('C106')))}</dd></dl>
    </div>
    <div class="d-band">RELEVÉS DES INDEX</div>
    ${indexTable(r)}
    <div class="d-band">RÉSULTATS</div>
    <div class="d-results">
      <div class="d-res-left">
        <div class="d-verdict ${conf ? 'ok' : 'ko'}">APPAREIL ${esc(S.C113 && typeof S.C113 === 'string' ? S.C113 : '')}</div>
        <div class="d-marks"><span>${t(nz(g('C115')))}</span><span>${t(nz(g('C117')))}</span><span>${t(nz(g('C116')))}</span></div>
        <table class="d-table d-res-table">
          <thead><tr><th class="l">Étalons utilisés — voir document :<br><small>${esc(g('C67'))}</small></th><th>Volume mesuré<br>en m³</th><th>Volume de base<br>en Nm³</th><th>Facteur de<br>conversion</th></tr></thead>
          <tbody>
            <tr><th class="l">Valeurs mesurées</th><td>${n(nz(simul))}</td><td>${n(vbSim)}</td><td>${n(nz(g('C101')), 3)}</td></tr>
            <tr><th class="l">Valeurs de référence</th><td>${n(nz(simul))}</td><td>${cRef !== null ? fmtNum(simul * cRef, 0) : ''}</td><td>${n(nz(g('C102')), 3)}</td></tr>
            <tr><th class="l">Écart</th><td></td><td>${cRef !== null ? fmtNum(vbSim - simul * cRef, 0) : ''}</td><td>${typeof S.C101 === 'number' && cRef !== null ? fmtNum(S.C101 - cRef, 3) : ''}</td></tr>
            <tr><th class="l">Erreur en %</th><td></td><td></td><td><b>${typeof S.C111 === 'number' ? fmtPct(S.C111, 2) : esc(S.C111?.err || '')}</b></td></tr>
            <tr><th class="l">Incertitude en %</th><td></td><td class="r">+/-</td><td><b>${typeof S.C112 === 'number' ? fmtPct(S.C112, 2) : esc(S.C112?.err || '')}</b></td></tr>
          </tbody>
        </table>
      </div>
      <div class="d-res-right">
        <dl class="d-dl"><dt>Suivant procédure interne :</dt><dd>${t(g('C66'))}</dd><dt>Mise à jour du carnet métrologique :</dt><dd>${t(nz(g('C118')))}</dd></dl>
        <div class="d-resp"><div>Responsable de la vérification :</div><b>${esc(r.technician?.code || '')}</b></div>
        <div class="d-sign-row"><div><small>Signature :</small>${signatureBox(r, ctx)}</div><div><small>N° VIGNETTE</small><b class="d-vign">${t(nz(g('C142')))}</b></div></div>
        ${ctx.cofrac && r.computed?.code === 'PE' && r.status === 'valide' ? `<img class="d-cofrac" ${fileSrc('/assets/cofrac')} alt="COFRAC">` : ''}
      </div>
    </div>
    <dl class="d-dl wide d-foot-fields"><dt>Motif si refus :</dt><dd>${t(nz(g('C114')))}</dd><dt>Observations :</dt><dd class="pre">${t(nz(g('C141')))}</dd></dl>
    <div class="d-footer"><span>${esc(String(r.refs.rapportRef || 'FOR SCE 019').split(' - ')[0])}</span><span>Page 1/1</span></div>
  </article>`;
}

// ---------------- Constat FOR SCE 020 ----------------
export function constat(r, ctx) {
  const g = makeGetter(r);
  const S = r.computed?.S || {};
  const conf = S.C113 === 'RECONNU CONFORME';
  return `<article class="a4 doc">${watermark(r)}
    ${header(r, ctx, 'CONSTAT DE')}
    <div class="d-grid2 d-box">
      <div><dl class="d-dl wide"><dt>Demandeur :</dt><dd><b>${t(g('C3'))}</b><br>${t(g('C4'))}</dd>
        <dt>Lieu de vérification :</dt><dd><b>${t(g('C6'))}</b></dd><dt>Version de document :</dt><dd>${t(g('C10'))}</dd></dl></div>
      <div><dl class="d-dl wide"><dt>Détenteur :</dt><dd>${t(g('C8'))}</dd><dt>PDC :</dt><dd>${t(g('C9'))}</dd></dl></div>
    </div>
    ${identification(r, true)}
    ${compteurEnreg(r)}
    <div class="d-band">RELEVÉS DES INDEX</div>
    <p class="small">Étalons utilisés — voir document : ${esc(g('C67'))}</p>
    ${indexTable(r)}
    <dl class="d-dl wide"><dt>Observations :</dt><dd class="pre">${t(nz(g('C141')))}</dd></dl>
    <div class="d-band">RÉSULTATS</div>
    <div class="d-results">
      <div class="d-res-left">
        <div class="d-verdict ${conf ? 'ok' : 'ko'}">APPAREIL ${esc(typeof S.C113 === 'string' ? S.C113 : '')}</div>
        <div class="d-marks"><span>${t(nz(g('C115')))}</span><span>${t(nz(g('C117')))}</span><span>${t(nz(g('C116')))}</span></div>
        <dl class="d-dl wide"><dt>Motif si refus :</dt><dd>${t(nz(g('C114')))}</dd><dt>Mise à jour du carnet métrologique :</dt><dd>${t(nz(g('C118')))}</dd></dl>
        <div class="d-resp"><div>Responsable de la vérification</div><b>${esc(r.technician?.code || '')}</b></div>
      </div>
      <div class="d-res-right">
        <dl class="d-dl"><dt>Suivant procédure interne :</dt><dd>${t(g('C66'))}</dd><dt>Incertitude en % :</dt><dd><b>+/- ${typeof S.C112 === 'number' ? fmtPct(S.C112, 2) : ''}</b></dd><dt>N° Vignette :</dt><dd>${t(nz(g('C142')))}</dd></dl>
        <div><small>Signature :</small>${signatureBox(r, ctx)}</div>
        ${ctx.cofrac && r.computed?.code === 'PE' && r.status === 'valide' ? `<img class="d-cofrac" ${fileSrc('/assets/cofrac')} alt="COFRAC">` : ''}
      </div>
    </div>
    <div class="d-legal">
      <p>La reproduction de ce constat n'est autorisée que sous la forme de fac-similé photographique intégral.</p>
      <p>Ce document ne peut pas être utilisé en lieu et place d'un certificat d'étalonnage.</p>
      <p>Ce document est réalisé suivant les recommandations du fascicule de documentation X 07-011 définissant le constat de vérification. Il peut être utilisé pour démontrer le raccordement du moyen de mesure aux étalons nationaux ou internationaux, sous réserve qu'il réponde aux recommandations du fascicule de documentation X 07-015.</p>
    </div>
    <div class="d-footer"><span>${esc(String(r.refs.constatRef || 'FOR SCE 020').split(' - ')[0])}</span><span>Page 1/1</span></div>
  </article>`;
}

// ---------------- Fiche mouvement GRDF ----------------
export function ficheGrdf(r, ctx) {
  const g = makeGetter(r);
  const vbSim = (parseNumber(r.inputs.C99) || 0) - (parseNumber(r.inputs.C98) || 0);
  const zbz = parseNumber(r.inputs.C92) ? (parseNumber(r.inputs.C36) || 0) / parseNumber(r.inputs.C92) : '';
  return `<article class="a4 doc">${watermark(r)}
    <div class="d-head"><div class="d-logo">${logoImg(ctx)}</div><div></div>
      <div class="d-dates"><div><span>Date de la vérification :</span><b>${esc(fmtDate(r.inputs.C7))}</b></div><div><span>Date d'émission :</span><b>${esc(fmtDate(r.emission_date || new Date().toISOString().slice(0, 10)))}</b></div></div></div>
    <h2 class="d-h2">FICHE MOUVEMENT LIÉE AU CONSTAT DE ${esc(typeTitle(r.computed?.code))}</h2>
    <p class="center">N° : <b>${esc(g('C2'))}</b></p>
    <dl class="d-dl wide"><dt>Poste :</dt><dd>${t(g('C9'))}<br>${t(g('C8'))}</dd><dt>Lieu de vérification :</dt><dd><b>${t(g('C6'))}</b></dd></dl>
    <div class="d-band">COMPTEUR ASSOCIÉ</div>
    <div class="d-grid2"><dl class="d-dl"><dt>Désignation :</dt><dd>${t(nz(g('C57')))}</dd><dt>Fabricant :</dt><dd>${t(nz(g('C58')))}</dd><dt>Année de fabrication :</dt><dd>${t(nz(g('C62')))}</dd></dl>
      <dl class="d-dl"><dt>Date prochaine VPE :</dt><dd>${esc(monthYear(r.inputs.C15))}</dd><dt>N° de série :</dt><dd>${t(nz(r.inputs.C59))}</dd><dt>Calibre :</dt><dd>${t(nz(g('C61')))}</dd><dt>BF 1 IMP :</dt><dd>${n(nz(g('C63')))} <i>m³</i></dd></dl></div>
    <div class="d-band">DONNÉES DE RETRANSMISSION</div>
    <div class="d-sub">${esc(r.refs.categorie || '')}</div>
    <div class="d-grid2"><dl class="d-dl"><dt>Désignation :</dt><dd>${t(nz(g('C30')))}</dd><dt>Vb retransmis :</dt><dd>${n(nz(g('C40')))} <i>Nm³</i></dd><dt>Vm retransmis :</dt><dd>${n(nz(g('C41')))} <i>m³</i></dd></dl>
      <dl class="d-dl"><dt>N° de série :</dt><dd>${t(nz(g('C32')))}</dd><dt>Constructeur :</dt><dd>${t(nz(g('C31')))}</dd><dt>Durée de la pile :</dt><dd>${t(nz(g('C42')))}</dd></dl></div>
    <div class="d-grid2 d-box"><div><div class="d-sub u">Enregistreur associé</div><dl class="d-dl"><dt>Désignation :</dt><dd>${t(nz(g('C45')))}</dd><dt>Fabricant :</dt><dd>${t(nz(g('C46')))}</dd><dt>N° de téléphone :</dt><dd>${t(nz(r.inputs.C48))}</dd></dl></div>
      <div><dl class="d-dl"><dt>N° de série :</dt><dd>${t(nz(r.inputs.C47))}</dd><dt>Durée de la pile :</dt><dd>${t(nz(g('C49')))}</dd></dl></div></div>
    <div class="d-band">RELEVÉS DE L'ESSAI</div>
    <p class="d-note">Pour les dispositifs de conversion de volume de gaz sensibles uniquement à la température</p>
    <div class="d-grid2"><dl class="d-dl"><dt>Pres. atm moyenne du site :</dt><dd>${n(nz(g('C73')), 5)} <i>bar</i></dd></dl><dl class="d-dl"><dt>Altitude du site :</dt><dd>${n(nz(g('C72')))} <i>m</i></dd></dl></div>
    <p class="d-note">Pour tous les ensembles de conversion de volume de gaz</p>
    <div class="d-grid2"><dl class="d-dl"><dt>Pres. atmosphérique :</dt><dd>${n(nz(g('C85')), 3)} <i>bar</i></dd><dt>Pression du réseau :</dt><dd>${n(nz(g('C86')), 3)} <i>bar</i></dd></dl>
      <dl class="d-dl"><dt>Pression absolue :</dt><dd>${n(nz(g('C87')), 3)} <i>bar</i></dd><dt>Température du gaz :</dt><dd>${n(nz(g('C90')), 2)} <i>°C</i></dd><dt>Zb / Z :</dt><dd>${n(zbz, 4)}</dd></dl></div>
    <div class="d-grid2"><dl class="d-dl"><dt>VB départ en Nm³ :</dt><dd>${n(g('C98') || 0)}</dd><dt>VB arrivée en Nm³ :</dt><dd>${n(g('C99') || 0)}</dd><dt>VB simulé en Nm³ :</dt><dd>${n(vbSim)}</dd></dl>
      <dl class="d-dl"><dt>VM départ en m³ :</dt><dd>${n(g('C96') || 0)}</dd><dt>VM arrivée en m³ :</dt><dd>${n(nz(g('C97')))}</dd><dt>VM simulé en m³ :</dt><dd>${n(nz(g('C95')))}</dd></dl></div>
    <div class="d-band">ESSAI DES ALARMES</div>
    <div class="d-grid2"><dl class="d-dl"><dt>Alarme pression max. :</dt><dd>${t(nz(g('C107')))}</dd><dt>Alarme pression min. :</dt><dd>${t(nz(g('C108')))}</dd></dl>
      <dl class="d-dl"><dt>Alarme T° max. :</dt><dd>${t(nz(g('C105')))}</dd><dt>Alarme T° min. :</dt><dd>${t(nz(g('C106')))}</dd></dl></div>
    <div class="d-band">RELEVÉS DES INDEX</div>
    ${indexTable(r)}
    <dl class="d-dl wide"><dt>Observations :</dt><dd class="pre">${t(nz(g('C141')))}</dd></dl>
    <div class="d-grid2 d-signs"><div><small>Signature du client :</small>${clientSignBox(r)}</div><div><small>Signature du prestataire :</small> <b>${esc(r.technician?.code || '')}</b>${signatureBox(r, ctx)}</div></div>
  </article>`;
}

// ---------------- FOR SCE 022 : anomalies ----------------
export function for022(r, ctx) {
  const g = makeGetter(r);
  const a = r.extra?.for022 || {};
  const dreets = (ctx.lists?.dreets || []).find(([reg]) => reg === a.region);
  return `<article class="a4 doc letter">${watermark(r)}
    <div class="d-letter-head">
      <div><dl class="d-dl"><dt>Nom :</dt><dd>${esc(r.technician?.code || '')}</dd><dt>Adresse :</dt><dd>${esc(r.refs.adresseEntete || '')}</dd><dt>Portable :</dt><dd>${esc(r.technician?.phone || '')}</dd></dl></div>
      <div class="d-logo">${logoImg(ctx)}</div>
    </div>
    <div class="d-letter-to"><dl class="d-dl"><dt>A :</dt><dd>${esc(a.region ? 'DREETS ' + a.region : '')}</dd><dt>Mail :</dt><dd>${esc(dreets ? dreets[1] : '')}</dd></dl>
      <p>Le : ${esc(fmtDate(r.inputs.C7))}</p></div>
    <dl class="d-dl"><dt>N/Réf :</dt><dd>${esc(g('C2'))}</dd><dt>Objet :</dt><dd><b>Anomalies constatées pendant une vérification sur site d'un dispositif de conversion de volume de gaz</b></dd></dl>
    <p>Messieurs,</p>
    <p>Lors de notre intervention pour la réalisation de la :</p>
    <p class="center"><b>${esc(r.computed?.code === 'PE' ? 'Vérification périodique' : r.inputs.B11 || '')} d'un dispositif de conversion de volume de gaz</b></p>
    <p>Effectuée dans les conditions suivantes :</p>
    <dl class="d-dl wide"><dt>Nom du demandeur :</dt><dd>${t(g('C3'))}</dd><dt>Nom du détenteur :</dt><dd>${t(g('C8'))}</dd><dt>Adresse du lieu de vérification :</dt><dd>${t(g('C6'))}</dd>
      <dt>Instruments vérifiés :</dt><dd>${t(g('C30'))} — n° ${t(g('C32'))}</dd><dt>Date de l'intervention :</dt><dd>${esc(fmtDate(r.inputs.C7))}</dd></dl>
    <p>Nous avons constaté, par rapport à l'arrêté du 11 juillet 2003, les anomalies suivantes :</p>
    <ul class="d-checks">${ANOMALIES_022.map((x, i) => `<li class="${(a.anomalies || []).includes(i) ? 'on' : ''}"><span class="box">${(a.anomalies || []).includes(i) ? '✕' : ''}</span>${esc(x)}</li>`).join('')}
      <li class="${a.autre ? 'on' : ''}"><span class="box">${a.autre ? '✕' : ''}</span>Autre : ${esc(a.autre || '')}</li></ul>
    <dl class="d-dl wide"><dt>COMMENTAIRES :</dt><dd class="pre">${esc(a.commentaires || '')}</dd></dl>
    <p>Cordiales salutations</p>
    <div class="d-sign-end"><b>${esc(r.technician?.code || '')}</b>${signatureBox(r, ctx)}</div>
    <div class="d-footer"><span>FOR SCE 022 ind F</span><span></span></div>
  </article>`;
}

// ---------------- FOR SCE 119 : ajournement ----------------
export function for119(r, ctx) {
  const g = makeGetter(r);
  const b = r.extra?.for119 || {};
  return `<article class="a4 doc">${watermark(r)}
    <div class="d-head"><div class="d-logo">${logoImg(ctx)}</div><h2 class="d-h2">Fiche d'ajournement de VPE DCVG</h2><div></div></div>
    <p class="right">N° de GI : <b>${t(g('C9'))}</b></p>
    <dl class="d-dl wide"><dt>Délivré à :</dt><dd>${t(g('C3'))}</dd><dt>Nom du détenteur :</dt><dd>${t(g('C8'))}</dd><dt>Lieu de vérification :</dt><dd>${t(g('C6'))}</dd><dt>Nature de la vérification :</dt><dd>${esc(b.nature || r.inputs.B11 || '')}</dd></dl>
    <dl class="d-dl wide d-box"><dt>Type d'instrument :</dt><dd>Dispositif de Conversion de Volume de Gaz</dd><dt>Nombre d'instrument :</dt><dd>1</dd>
      <dt>Constructeur :</dt><dd>${t(g('C31'))}</dd><dt>Désignation :</dt><dd>${t(g('C30'))} — modèle ${t(g('C29'))}</dd><dt>N° de série :</dt><dd>${t(g('C32'))}</dd></dl>
    <p>La vérification a été effectuée conformément à la réglementation en vigueur.</p>
    <dl class="d-dl wide"><dt>Jugement issu de la vérification :</dt><dd><b>Ajournement de la prestation</b></dd><dt>Identification de la cause :</dt><dd>${esc(b.cause || '')}</dd>
      <dt>Date de prochaine VPE compteur :</dt><dd>${esc(monthYear(r.inputs.C15))}</dd><dt>COMMENTAIRES :</dt><dd class="pre">${esc(b.commentaires || '')}</dd></dl>
    <dl class="d-dl"><dt>Date de la vérification :</dt><dd>${esc(fmtDate(r.inputs.C7))}</dd></dl>
    <div class="d-sign-end"><div>Le responsable de la vérification</div><div>Nom : <b>${esc(r.technician?.code || '')}</b></div><div>Visa :</div>${signatureBox(r, ctx)}</div>
    <div class="d-footer"><span>FOR SCE 119 Ind A</span><span></span></div>
  </article>`;
}

// ---------------- Fiche d'intervention GRT ----------------
export function ficheGrt(r, ctx) {
  const S = r.computed?.S || {};
  const gr = r.extra?.grt || {};
  const pick = (k, auto) => (gr[k] !== undefined && gr[k] !== '' ? parseNumber(gr[k]) : auto);
  const D20 = pick('D20', parseNumber(r.inputs.C78)), F20 = pick('F20', parseNumber(r.inputs.C79)), H20 = pick('H20', typeof S.C81 === 'number' ? S.C81 : null);
  const D21 = pick('D21', parseNumber(r.inputs.C77)), F21 = pick('F21', null), H21 = pick('H21', parseNumber(r.inputs.C76));
  const pct = (a, b, f) => (typeof a === 'number' && typeof b === 'number' && b !== 0 ? fmtPct(f(a, b), 2) : '');
  const edate12 = (iso) => { if (!iso) return ''; const [y, m, d] = iso.split('-'); return `${d}/${m}/${+y + 1}`; };
  const bypass = typeof S.C102 === 'number' ? S.C102 : null;
  const dIdx = (parseNumber(r.inputs.C127) || 0) - (parseNumber(r.inputs.C120) || 0);
  return `<article class="a4 doc">${watermark(r)}
    <div class="d-head"><div class="d-logo">${logoImg(ctx)}</div><h2 class="d-h2">Fiche d'intervention sur un DCVG de type PTZ</h2><div></div></div>
    <div class="d-band">ORGANISME VÉRIFICATEUR</div>
    <div class="d-grid2"><dl class="d-dl"><dt>Organisme vérificateur :</dt><dd>DRESSER</dd></dl><dl class="d-dl"><dt>Date de la vérification :</dt><dd>${esc(fmtDate(r.inputs.C7))}</dd></dl></div>
    <div class="d-band">LOCALISATION</div>
    <dl class="d-dl wide"><dt>Territoire / agence :</dt><dd>${esc(gr.agence || '')}</dd><dt>Nom et adresse du poste :</dt><dd>${esc(r.inputs.C6 || '')}</dd></dl>
    <div class="d-band">IDENTIFICATION DE L'INSTRUMENT</div>
    <div class="d-grid3"><dl class="d-dl"><dt>Marque :</dt><dd>${esc(r.inputs.C31 || '')}</dd></dl><dl class="d-dl"><dt>Modèle :</dt><dd>${esc(r.inputs.C30 || '')}</dd></dl><dl class="d-dl"><dt>N° de série :</dt><dd>${esc(r.inputs.C32 || '')}</dd></dl></div>
    <div class="d-band">ÉTALONS UTILISÉS</div>
    <table class="d-table"><thead><tr><th>Grandeur</th><th>Référence / n° série</th><th>Date de validité</th></tr></thead><tbody>
      <tr><td>Pression</td><td>${esc(r.refs.mano?.ref || '')}</td><td>${esc(edate12(r.refs.mano?.date))}</td></tr>
      <tr><td>Température</td><td>${esc(r.refs.temp?.ref || '')}</td><td>${esc(edate12(r.refs.temp?.date))}</td></tr></tbody></table>
    <div class="d-band">CONTRÔLE AU POINT DE FONCTIONNEMENT</div>
    <table class="d-table"><thead><tr><th></th><th>Pression (barA)</th><th>Température (°C)</th><th>CC</th></tr></thead><tbody>
      <tr><th class="l">Valeurs étalon</th><td>${n(D20 ?? '')}</td><td>${n(F20 ?? '')}</td><td>${n(H20 ?? '', 4)}</td></tr>
      <tr><th class="l">Valeurs DCVG</th><td>${n(D21 ?? '')}</td><td>${n(F21 ?? '')}</td><td>${n(H21 ?? '', 4)}</td></tr>
      <tr><th class="l">ÉCART (%)</th><td>${pct(D21, D20, (a, b) => (a - b) / b)}</td><td>${pct(F21, F20, (a, b) => ((a + 273.15) - (b + 273.15)) / (273.15 + b))}</td><td>${pct(H21, H20, (a, b) => (a - b) / b)}</td></tr></tbody></table>
    <div class="d-band">RELEVÉ DES INDEX AVANT/APRÈS INTERVENTIONS</div>
    <table class="d-table"><thead><tr><th></th><th>Heure</th><th>Index compteur</th><th>Index cond° mesurage</th><th>Index cond° de base</th></tr></thead><tbody>
      <tr><th class="l">AVANT</th><td>${esc(gr.heureAvant || '')}</td><td>${n(nz(parseNumber(r.inputs.C120) ?? ''))}</td><td>${n(nz(parseNumber(r.inputs.C121) ?? ''))}</td><td>${n(nz(parseNumber(r.inputs.C122) ?? ''))}</td></tr>
      <tr><th class="l">APRÈS</th><td>${esc(gr.heureApres || '')}</td><td>${n(nz(parseNumber(r.inputs.C127) ?? ''))}</td><td>${n(nz(parseNumber(r.inputs.C128) ?? ''))}</td><td>${n(nz(parseNumber(r.inputs.C129) ?? ''))}</td></tr></tbody></table>
    <div class="d-grid2"><dl class="d-dl wide"><dt>Bypass :</dt><dd>${bypass !== null ? fmtNum(bypass, 3) + ' → ' + fmtNum(bypass * dIdx, 2) : ''}</dd>
      <dt>Volume simulé :</dt><dd>${n((parseNumber(r.inputs.C129) || 0) - (parseNumber(r.inputs.C122) || 0))}</dd><dt>Observations :</dt><dd class="pre">${esc(gr.observations || '')}</dd></dl>
      <div><small>Nom / visa intervenant</small><div><b>${esc(r.technician?.code || '')}</b></div>${signatureBox(r, ctx)}</div></div>
    <div class="d-footer"><span>TYP-0071_006</span><span></span></div>
  </article>`;
}

// ---------------- Note de calcul d'incertitude ----------------
export function incertitude(r) {
  const I = r.computed?.I || {};
  const S = r.computed?.S || {};
  const v = (x, d = 6) => (x && typeof x === 'object' && x.err ? x.err : typeof x === 'number' ? fmtNum(x, d) : esc(x ?? ''));
  const e = (x) => (x && typeof x === 'object' && x.err ? x.err : typeof x === 'number' ? x.toExponential(4).replace('.', ',') : esc(x ?? ''));
  const isT = r.inputs.C29 === 'T';
  const src = (title, ref, rows, total) => `<tr class="grp"><th colspan="5">${esc(title)} <small>— ${esc(ref || '')}</small></th></tr>
    ${rows.map(([c, d, q, u, f]) => `<tr><td>${c}</td><td>${d}</td><td class="num">${q}</td><td class="num">${u}</td><td>${f}</td></tr>`).join('')}
    <tr class="tot"><td>${total[0]}</td><td>Somme quadratique</td><td></td><td class="num"><b>${total[1]}</b></td><td></td></tr>`;
  return `<article class="a4 doc incert">
    <h2 class="d-h2">Synthèse finale du calcul d'incertitude</h2>
    <p class="center mono">${esc(S.C2 && typeof S.C2 === 'string' ? S.C2 : '')}</p>
    <div class="d-grid3">
      <dl class="d-dl"><dt>Pmano</dt><dd>${v(I.B69, 0)} Pa</dd><dt>Pbaro</dt><dd>${v(I.B70, 0)} Pa</dd><dt>Pm = Pmano + Pbaro</dt><dd>${v(I.B71, 0)} Pa</dd><dt>Palt</dt><dd>${v(I.B73, 2)} Pa</dd></dl>
      <dl class="d-dl"><dt>Tb</dt><dd>273,15 K</dd><dt>Tm</dt><dd>${v(I.E70, 3)} °C</dd><dt>Tm</dt><dd>${v(I.E71, 3)} K</dd><dt>Zb / Z</dt><dd>${v(I.E73, 4)} / ${v(I.E74, 4)}</dd></dl>
      <dl class="d-dl"><dt>Vessai</dt><dd>${v(I.H69, 0)} m³</dd><dt>Vréf (PT)</dt><dd>${v(I.H71, 4)} m³</dd><dt>Vréf (T)</dt><dd>${v(I.H73, 4)} m³</dd><dt>Conversion · gaz</dt><dd>${esc(r.inputs.C29 || '')} · ${esc(r.inputs.C35 || '')}</dd></dl>
    </div>
    <table class="d-table incert-table"><thead><tr><th>Source</th><th>Description</th><th>Quantification</th><th>Incertitude type</th><th>Loi</th></tr></thead><tbody>
      ${src('B10 : mesure de pression moyenne du gaz (Pmano)', r.refs.mano?.ref, [
        ['U(Rac)', 'Raccordement COFRAC', v(I.E8, 2) + ' Pa', v(I.F8, 4), 'b/2'],
        ['U(temp)', 'Correction / température', v(I.E9, 4) + ' Pa', v(I.F9, 4), 'b/√3'],
        ['U(res)', 'Erreur lecture / résolution', v(I.E10, 2) + ' Pa', v(I.F10, 4), 'b/2√3'],
        ['U(der)', 'Dérive entre 2 vérifications', v(I.E11, 2) + ' Pa', v(I.F11, 4), 'b/√3'],
      ], ['UB10', v(I.F14, 4)])}
      ${src('B11 : mesure de pression atmosphérique (Pbaro)', r.refs.baro?.ref, [
        ['U(Rac)', 'Raccordement COFRAC', v(I.E17, 2) + ' Pa', v(I.F17, 4), 'b/2'],
        ['U(temp)', 'Correction / température', v(I.E18, 2) + ' Pa', v(I.F18, 4), 'b/√3'],
        ['U(res)', 'Erreur lecture / résolution', v(I.E19, 2) + ' Pa', v(I.F19, 4), 'b/2√3'],
        ['U(der)', 'Dérive entre 2 vérifications', v(I.E20, 2) + ' Pa', v(I.F20, 4), 'b/√3'],
      ], ['UB11', v(I.F23, 4)])}
      ${isT ? src("B12 : pression en fonction de l'altitude (Palt)", r.refs.baro?.ref, [
        ['U(Rac)', 'Raccordement COFRAC', v(I.E26, 2) + ' Pa', v(I.F26, 4), 'b/2'],
        ['U(temp)', 'Correction / température', v(I.E27, 2) + ' Pa', v(I.F27, 4), 'b/√3'],
        ['U(res)', 'Erreur lecture / résolution', v(I.E28, 2) + ' Pa', v(I.F28, 4), 'b/2√3'],
        ['U(der)', 'Dérive entre 2 vérifications', v(I.E29, 2) + ' Pa', v(I.F29, 4), 'b/√3'],
      ], ['UB12', v(I.F32, 4)]) : ''}
      ${src('B20 : mesure de température moyenne du gaz (Tm)', r.refs.temp?.ref, [
        ['U(Rac)', 'Raccordement COFRAC', v(I.E35, 3) + ' °C', v(I.F35, 5), 'b/2'],
        ['U(res)', 'Erreur lecture / résolution', v(I.E37, 3) + ' °C', v(I.F37, 5), 'b/2√3'],
        ['U(der)', 'Dérive entre 2 vérifications', v(I.E38, 3) + ' °C', v(I.F38, 5), 'b/√3'],
      ], ['UB20', v(I.F41, 5)])}
      ${src('B30 : détermination du coefficient Zb', '', [['U(res)', 'Erreur lecture / résolution', '0,0001', e(I.F44), 'b/√3']], ['UB30', e(I.F47)])}
      ${src('B40 : détermination du coefficient Z', '', [['U(res)', 'Modélisation de Z (Pm, Tm)', e(I.E50), e(I.F50), 'b/√3']], ['UB40', e(I.F53)])}
    </tbody></table>
    <div class="d-grid2">
      <div><h3 class="d-h3">Erreurs de justesse des étalons</h3>
        <dl class="d-dl"><dt>Erreur chaîne de mesure (PT, PTZ)</dt><dd>${typeof I.I62 === 'number' ? fmtPct(I.I62, 4) : v(I.I62)}</dd>
        <dt>Erreur chaîne de mesure (T)</dt><dd>${typeof I.I61 === 'number' ? fmtPct(I.I61, 4) : isT ? v(I.I61) : '<span class="muted">sans objet (DCVG ' + esc(r.inputs.C29 || '') + ')</span>'}</dd>
        <dt>Correction appliquée à l'erreur</dt><dd>${typeof S.X111 === 'number' ? fmtPct(S.X111, 4) : v(S.X111)}</dd></dl></div>
      <div><h3 class="d-h3">Incertitude sur Vréf et finale</h3>
        <dl class="d-dl"><dt>U(Vréf) ${isT ? 'T' : 'PT/PTZ'}</dt><dd>${v(isT ? I.I88 : I.D88, 6)} m³</dd>
        <dt>U(erreur)</dt><dd>${e(isT ? I.I98 : I.D98)}</dd>
        <dt><b>Incertitude élargie (k = 2)</b></dt><dd><b>${typeof (isT ? I.I99 : I.D99) === 'number' ? fmtPct(isT ? I.I99 : I.D99, 3) : v(isT ? I.I99 : I.D99)}</b></dd></dl></div>
    </div>
    <p class="small muted">Calcul identique à la feuille « Incert » du logiciel ${esc(r.refs.referenceTableur || '')} — paramètres : ${esc(r.refs.fichierParametres || '')}.</p>
  </article>`;
}

export const DOCS = [
  { id: 'rapport', label: 'Rapport', code: 'FOR SCE 019', render: rapport },
  { id: 'constat', label: 'Constat', code: 'FOR SCE 020', render: constat },
  { id: 'grdf', label: 'Fiche mouvement GRDF', code: '', render: ficheGrdf },
  { id: 'for022', label: 'Courrier anomalies', code: 'FOR SCE 022', render: for022 },
  { id: 'for119', label: 'Fiche ajournement', code: 'FOR SCE 119', render: for119 },
  { id: 'grt', label: 'Fiche GRT', code: 'PTZ', render: ficheGrt },
  { id: 'incert', label: "Calcul d'incertitude", code: 'Incert', render: incertitude },
];
export { serialToDate };
