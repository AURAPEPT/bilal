// Logique métier des rapports : calcul, résumé, validation.
import { compute, toPlain, isErr } from '../shared/calc.js';
import { SECTIONS, INPUT_KEYS, FIELD, typeCode } from '../shared/schema.js';

export function computeReport(inputs, refs) {
  const r = compute(inputs, { refs, lists: { plagesTempAmb: refs.plagesTempAmb || [] } });
  const plainMap = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, k === 'Z' ? Object.fromEntries(Object.entries(v).map(([g, x]) => [g, toPlain(x)])) : toPlain(v)]));
  return {
    S: plainMap(r.S), F: plainMap(r.F), I: plainMap(r.I), checks: r.checks, code: r.code, refusCount: r.refusCount,
  };
}

export function sanitizeInputs(raw) {
  const out = {};
  for (const k of INPUT_KEYS) {
    const v = raw?.[k];
    if (v === undefined || v === null) continue;
    const s = String(v).slice(0, 2000);
    if (s.trim() !== '') out[k] = s;
  }
  return out;
}

export function summaryOf(inputs, computed) {
  const S = computed.S;
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const str = (v) => (typeof v === 'string' ? v : v && typeof v === 'object' ? null : v === null || v === undefined ? null : String(v));
  return {
    doc_number: str(S.C2),
    type_code: typeCode(inputs.B11) || null,
    verif_date: inputs.C7 || null,
    demandeur: inputs.C3 || null,
    detenteur: inputs.C8 || null,
    site: inputs.C6 || null,
    departement: inputs.C5 || null,
    pdc: inputs.C9 || null,
    dcvg_serial: inputs.C32 ? String(inputs.C32).trim() : null,
    dcvg_ident: inputs.C30 || null,
    compteur_serial: inputs.C59 ? String(inputs.C59).trim() : null,
    sanction: str(S.C113),
    error: num(S.C111),
    uncertainty: num(S.C112),
    version: inputs.C10 || null,
  };
}

// Contrôles bloquants avant validation définitive
export function validationProblems(inputs, computed, refs) {
  const problems = [];
  for (const s of SECTIONS) {
    for (const f of s.fields) {
      if (f.required && (inputs[f.key] === undefined || String(inputs[f.key]).trim() === '')) {
        problems.push({ field: f.key, message: `« ${f.label} » est obligatoire.` });
      }
      if (f.pattern && inputs[f.key] && !new RegExp(f.pattern).test(String(inputs[f.key]))) {
        problems.push({ field: f.key, message: `« ${f.label} » : format invalide.` });
      }
    }
  }
  const pr = Object.keys(inputs).filter((k) => /^X1(4[6-9]|5[0-6])$/.test(k));
  const tr = Object.keys(inputs).filter((k) => /^X1(6[1-9]|7[01])$/.test(k));
  if (!pr.length) problems.push({ field: 'X146', message: 'Saisir au moins un relevé de pression réseau.' });
  if (!tr.length) problems.push({ field: 'X161', message: 'Saisir au moins un relevé de température gaz.' });
  const S = computed.S;
  if (isErr(S.C2)) problems.push({ field: 'C2', message: 'Numéro de document incalculable (vérifier département, type, date).' });
  if (isErr(S.C111) || S.C111 === '' || S.C111 === null) problems.push({ field: 'C111', message: "L'erreur de l'essai n'a pas pu être calculée (vérifier les relevés et la simulation)." });
  if (isErr(S.C112)) problems.push({ field: 'C112', message: "L'incertitude n'a pas pu être calculée" + (inputs.C29 === 'T' ? ' (altitude obligatoire pour un DCVG de conversion T).' : '.') });
  if (refs.dateFinValidite && inputs.C7 && inputs.C7 > refs.dateFinValidite) {
    problems.push({ field: 'C7', message: `Validité des moyens dépassée (fin de validité le ${refs.dateFinValidite}). Prévenir le gestionnaire des moyens.` });
  }
  return problems;
}

export function nextVersionLabel(versions, current) {
  const list = versions && versions.length ? versions : ['V1'];
  const m = /^V(\d+)/.exec(String(current || 'V1'));
  const n = m ? +m[1] + 1 : 2;
  return list.find((v) => v.startsWith(`V${n} `) || v === `V${n}`) || `V${n} Annule et remplace la version V${n - 1}`;
}

export function fieldLabel(key) { return FIELD[key]?.label || key; }
