// Lecture des plaques signalétiques : valeurs proposées à partir du texte lu sur la photo
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePlate } from '../shared/plate.js';

const LISTS = {
  conversions: ['T', 'PT', 'PTZ'], fabDcvg: ['DÉMO INSTRUMENTS', 'FICTIF CONVERSION'], identDcvg: ['CONV-A1', 'CONV-A2 MID', 'CONV-C1'],
  gaz: ['NATUREL', 'PROPANE'], plagesT: ['-25 / +55', '-20 / +50'], plagesP: ['0,8/5', '1/10'],
  fabCompteur: ['COMPTEURS DÉMO'], identCompteur: ['CPT-D100', 'CPT-D200'], calibres: ['G4', 'G16', 'G65', 'G100'],
};
const pick = (r) => Object.fromEntries(r.map((x) => [x.key, [x.value, x.sure]]));

test('plaque de DCVG : valeurs reconnues', () => {
  const text = `FICTIF CONVERSION   CONV-C1
DCVG · CONVERSION PTZ
N° série : DV-24-01873
Tb 273,15 K · Pb 1,01325 bar
Gaz naturel   p = 0,8 - 5 bar   -25 / +55 °C
1 imp = 1 m3`;
  assert.deepEqual(pick(parsePlate(text, 'dcvg', LISTS)), {
    C29: ['PTZ', true], C30: ['CONV-C1', true], C31: ['FICTIF CONVERSION', true], C32: ['DV-24-01873', true],
    C33: ['273.15', true], C34: ['1.01325', true], C35: ['NATUREL', true], C37: ['1', true], C38: ['-25 / +55', true], C39: ['0,8/5', true],
  });
});

test('plaque de compteur : calibre, année, impulsion, erreurs de lecture courantes', () => {
  const text = `COMPTEURS DEMO  CPT-D2OO
G 65   Qmax 100 m3/h
S/N 12345678
Année 2019
1 Imp = 0,1 m³`;
  assert.deepEqual(pick(parsePlate(text, 'compteur', LISTS)), {
    C57: ['CPT-D200', true], C58: ['COMPTEURS DÉMO', true], C59: ['12345678', true], C61: ['G65', true], C62: ['2019', true], C63: ['0.1', true],
  });
});

test('texte réellement lu sur des photos floues (erreurs de lecture courantes)', () => {
  const dcvg = `FICTIF CONVERSION
CONV-C1- CONVERSION PTZ

N* série       DV-24-01873
™H273.15K Pb 1.01325 bar
Gaz naturel     p=08-5Sbar
261+485°C     limp=1m3`;
  assert.deepEqual(pick(parsePlate(dcvg, 'dcvg', LISTS)), {
    C29: ['PTZ', true], C30: ['CONV-C1', true], C31: ['FICTIF CONVERSION', true], C32: ['DV-24-01873', true],
    C33: ['273.15', true], C34: ['1.01325', true], C35: ['NATUREL', true], C37: ['1', true], C39: ['0,8/5', false],
  });
  const dcvg2 = 'N* séne          DV-24-01873\nT™h27315K Pb 101325 bar\n251 +55 °C     Limp=1m3';
  assert.deepEqual(pick(parsePlate(dcvg2, 'dcvg', LISTS)), {
    C32: ['DV-24-01873', true], C33: ['273.15', false], C34: ['1.01325', false], C37: ['1', true], C38: ['-25 / +55', false],
  });
  const cpt = 'COMPTEURS DEMO\nCPT-D200 G65\n\nSN         12345678\nQmax 100 m3  Pmax 16 bar\nAnnée 2019    timp=01m';
  assert.deepEqual(pick(parsePlate(cpt, 'compteur', LISTS)), {
    C57: ['CPT-D200', true], C58: ['COMPTEURS DÉMO', true], C59: ['12345678', true], C61: ['G65', true], C62: ['2019', true], C63: ['0.1', false],
  });
});

test('à vérifier : « N° » seul, code-barres, valeur hors liste ; litres convertis en m³', () => {
  const r = pick(parsePlate('No. 7788-AB\n0,9...10 bar\n10 dm3/imp', 'dcvg', LISTS));
  assert.deepEqual(r, { C32: ['7788-AB', false], C37: ['0.01', true], C39: ['0,9/10', false] });
  assert.deepEqual(pick(parsePlate('texte illisible', 'compteur', LISTS, ['A12345678'])), { C59: ['A12345678', false] });
  // le code-barres confirme le n° lu
  assert.deepEqual(pick(parsePlate('N° de série 99887766', 'compteur', LISTS, ['99887766'])), { C59: ['99887766', true] });
  assert.deepEqual(parsePlate('', 'dcvg', LISTS), []);
});
