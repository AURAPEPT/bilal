// Vérifie que le moteur de calcul redonne EXACTEMENT les valeurs calculées par
// Excel et stockées dans le classeur d'origine. Nécessite le modèle :
//   REPORT_DRESSER_TEMPLATE=/chemin/Logiciel_VP_VPe_Dcvg.xlsm npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { importTemplate } from '../server/template.js';
import { Workbook } from '../server/xlsx.js';
import { compute, toPlain } from '../shared/calc.js';

const tpl = process.env.REPORT_DRESSER_TEMPLATE || path.resolve('data/template.xlsm');
const skip = !fs.existsSync(tpl) && 'modèle Excel absent (définir REPORT_DRESSER_TEMPLATE)';

const close = (a, b, msg) => {
  const ok = a === b || Math.abs(a - b) <= 1e-12 * Math.max(1, Math.abs(b));
  assert.ok(ok, `${msg}: obtenu ${a}, attendu (Excel) ${b}`);
};

test('Cas 1 : valeurs de la feuille Saisie/Incert du modèle', { skip }, async () => {
  const buf = fs.readFileSync(tpl);
  const { refs, lists } = await importTemplate(buf);
  const wb = await Workbook.load(buf);
  const S = await wb.readSheet('Saisie');
  const I = await wb.readSheet('Incert');
  const v = (c) => (c && typeof c === 'object' && 'v' in c ? c.v : c);
  const inputs = {
    B11: 'Mise En Service', C3: 'Test', C5: '89', C10: 'V1', C29: 'PT', C30: 'CORUS EVO+', C35: 'NATUREL',
    C33: '273.15', C34: '1.01325', C36: '1', C92: '1', C37: '1', C63: '1',
    C76: '4.036', C77: '4.23', C78: '3.215+1.01325', C79: '8.46', C80: '1',
    C85: '1.016', C89: '4', C96: '275', C97: '1275', C98: '330', C99: '4404',
    X146: '3.253', X147: '3.25', X161: '8.46', X162: '8.47',
    C15: '2030-12-01', C16: 'MID', C17: 'OUI', C19: 'OUI', C39: '0,8/20', C53: '0,8/20',
    C105: 'CONFORME', C106: 'CONFORME', C107: 'CONFORME', C108: 'CONFORME',
  };
  const r = compute(inputs, { refs, lists });
  for (const c of ['C81', 'C82', 'C83', 'C86', 'C87', 'C88', 'C90', 'C91', 'C101', 'C102', 'C110']) {
    close(r.S[c], v(S[c]), `Saisie!${c}`);
  }
  for (const c of ['E8', 'F8', 'H8', 'I8', 'E9', 'F9', 'H9', 'I9', 'H10', 'H11', 'H12', 'H13', 'I13', 'F14',
    'E17', 'F17', 'H17', 'I17', 'E18', 'H18', 'I18', 'H19', 'H20', 'H21', 'H22', 'I22', 'F23', 'F32',
    'E35', 'F35', 'H35', 'I35', 'H36', 'I36', 'H37', 'H38', 'H39', 'H40', 'I40', 'F41', 'F47', 'E50', 'F53',
    'I62', 'B83', 'C83', 'D83', 'B84', 'D84', 'B85', 'C85', 'D85', 'D88', 'B95', 'C95', 'D95', 'B96', 'C96', 'D96', 'D98', 'D99']) {
    close(r.I[c], v(I[c]), `Incert!${c}`);
  }
  // Valeurs enregistrées dans Données (ligne 5) : erreur et incertitude
  close(r.S.C111, -0.002803887796078353, 'Erreur (Données!BP5)');
  close(r.S.C112, 0.000914618352045168, 'Incertitude (Données!BQ5)');
  assert.equal(r.S.C113, 'RECONNU CONFORME');
});

test('Cas 2 : rapport « 95- MES- 26- 12- 2346104189-TEST-V1 » (Données ligne 6)', { skip }, async () => {
  const buf = fs.readFileSync(tpl);
  const { refs, lists } = await importTemplate(buf);
  const base = {
    B11: 'Mise En Service', C3: 'TEST', C5: '95', C7: '2026-12-04', C9: 'TEST', C10: 'V1', C32: '2346104189',
    C29: 'PT', C30: 'CORUS EVO+', C35: 'NATUREL', C33: '273.15', C34: '1.01325', C36: '1', C92: '1', C37: '1', C63: '1',
    C76: '1.2533', C77: '1.3596', C78: '1.362', C79: '19.24', C80: '1',
    C85: '1.033', C96: '2355', C97: '3355', C98: '1001', C99: '2252', X146: '0.329', X161: '19.24',
    C15: '2026-12-01', C16: 'MID', C17: 'OUI', C19: 'OUI', C20: 'OUI', C39: '0,8/20', C53: '0,8/20',
    C105: 'CONFORME', C106: 'CONFORME', C107: 'CONFORME', C108: 'CONFORME',
  };
  // La température ambiante n'est pas enregistrée dans « Données » : on retrouve
  // celle qui redonne l'incertitude stockée (preuve que la chaîne de calcul est identique).
  let match = null;
  for (let t = -20; t <= 50; t++) {
    const r = compute({ ...base, C89: String(t) }, { refs, lists });
    if (Math.abs(r.S.C112 - 0.0018478113227619617) <= 1e-15) { match = { t, r }; break; }
  }
  assert.ok(match, 'aucune température ambiante entière ne redonne l\'incertitude stockée');
  const r = match.r;
  assert.equal(r.S.C2, '95- MES- 26- 12- 2346104189-TEST-V1');
  close(r.S.C101, 1.251, 'C simulé');
  close(r.S.C102, 1.255738428104033, 'C calculé');
  close(r.S.C111, -0.003705022571528904, 'Erreur');
  close(r.S.C81, 1.2557384281040334, 'Coefficient C');
  close(r.S.C82, -0.0019418280506991537, 'Erreur % C');
  close(r.S.C83, -0.0017621145374450658, 'Erreur % P');
  assert.equal(r.S.C113, 'RECONNU CONFORME');
  assert.equal(r.S.C115, '1 Vignette verte');
  console.log('# température ambiante retrouvée :', match.t, '°C');
});
