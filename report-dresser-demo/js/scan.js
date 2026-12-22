// Scan d'une plaque signalétique : photo → lecture du texte sur l'appareil (Tesseract.js, sans
// service extérieur) → valeurs proposées pour les champs, que le technicien vérifie avant de
// les utiliser. Les fichiers de lecture (~7 Mo) sont téléchargés à la première utilisation,
// puis gardés sur l'appareil : le scan marche ensuite sans réseau.
import { esc, icon, modal } from './util.js';
import { parsePlate } from '../shared/plate.js';

const OCR = new URL('../vendor/ocr/', import.meta.url).href;
const STEPS = {
  'loading tesseract core': 'Préparation de la lecture…',
  'initializing tesseract': 'Préparation de la lecture…',
  'loading language traineddata': 'Chargement du modèle de lecture…',
  'loading language traineddata (from cache)': 'Chargement du modèle de lecture…',
  'initializing api': 'Préparation de la lecture…',
  'recognizing text': 'Lecture du texte…',
};
const TITLES = { dcvg: 'Plaque du DCVG', compteur: 'Plaque du compteur' };

// photo choisie : appareil photo (capture) ou galerie
export function pickPhoto({ camera = true } = {}) {
  return new Promise((resolve) => {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'image/*';
    if (camera) inp.setAttribute('capture', 'environment');
    inp.hidden = true;
    inp.addEventListener('change', () => { const f = inp.files[0]; inp.remove(); resolve(f || null); });
    inp.addEventListener('cancel', () => { inp.remove(); resolve(null); });
    document.body.append(inp);
    inp.click();
  });
}

// image redressée (orientation de la photo), mise à une taille où les petits caractères se lisent
// bien (agrandie ou réduite à 2400 px de côté), en niveaux de gris contrastés
async function prepare(file) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const big = Math.max(bmp.width, bmp.height);
  const k = 2400 / big;
  const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close?.();
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const hist = new Uint32Array(256);
  for (let i = 0; i < d.length; i += 4) { const g = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000 | 0; d[i] = g; hist[g]++; }
  const n = w * h;
  let lo = 0, hi = 255, acc = 0;
  while (lo < 254 && (acc += hist[lo]) < n * 0.01) lo++;
  acc = 0;
  while (hi > lo + 1 && (acc += hist[hi]) < n * 0.01) hi--;
  const span = Math.max(1, hi - lo);
  for (let i = 0; i < d.length; i += 4) { const g = Math.max(0, Math.min(255, (d[i] - lo) * 255 / span)); d[i] = d[i + 1] = d[i + 2] = g; }
  ctx.putImageData(img, 0, 0);
  return cv;
}

// codes-barres / QR codes (navigateurs qui le permettent, ex. Chrome sur Android)
async function readCodes(cv) {
  if (!('BarcodeDetector' in window)) return [];
  try {
    const formats = await window.BarcodeDetector.getSupportedFormats();
    if (!formats.length) return [];
    const found = await new window.BarcodeDetector({ formats }).detect(cv);
    return [...new Set(found.map((c) => String(c.rawValue || '').trim()).filter(Boolean))];
  } catch { return []; }
}

async function readText(cv, onStep, isCancelled) {
  const Tesseract = (await import(OCR + 'tesseract.esm.min.js')).default;
  const worker = await Tesseract.createWorker('eng', 1, {
    workerPath: OCR + 'worker.min.js', corePath: OCR + 'core', langPath: OCR + 'lang',
    workerBlobURL: false, gzip: true, cacheMethod: 'write',
    logger: (m) => onStep(STEPS[m.status] || null, m.status === 'recognizing text' ? m.progress : null),
  });
  try {
    if (isCancelled()) return '';
    await worker.setParameters({ preserve_interword_spaces: '1' });
    const { data } = await worker.recognize(cv);
    return data.text || '';
  } finally { worker.terminate(); }
}

/**
 * Photo → valeurs à confirmer.
 * @param {'dcvg'|'compteur'} kind
 * @param {{lists:object, camera?:boolean, known?:(serial:string)=>Promise<{text:string,reportId:number}|null>}} opts
 * @returns {Promise<{values:object, prefillFrom:number|null}|null>}
 */
export async function scanPlate(kind, { lists, camera = true, known } = {}) {
  for (;;) {
    const file = await pickPhoto({ camera });
    if (!file) return null;
    if (!/^image\//.test(file.type || 'image/')) { await modal({ title: TITLES[kind], body: '<p>Ce fichier n\'est pas une photo.</p>', actions: [{ label: 'Fermer', kind: 'primary' }] }); return null; }
    const url = URL.createObjectURL(file);
    try {
      const read = await reading(kind, file, url);
      if (!read) return null;
      const res = await results(kind, read, url, lists, known);
      if (res === 'retry') { camera = true; continue; }
      if (res === 'gallery') { camera = false; continue; }
      return res;
    } finally { URL.revokeObjectURL(url); }
  }
}

// fenêtre d'attente pendant la lecture ; null si annulée
function reading(kind, file, url) {
  let box, cancelled = false;
  const wait = modal({
    title: TITLES[kind],
    body: `<div class="scan-wait"><img src="${url}" alt="Photo de la plaque"><div class="scan-prog"><i></i></div>
      <p class="scan-step">Préparation de la photo…</p><p class="muted small">La lecture se fait sur cet appareil. La première fois, l'outil de lecture se télécharge (environ 7 Mo), ensuite il marche sans réseau.</p></div>`,
    actions: [{ label: 'Annuler', value: null }],
    onOpen: (w) => { box = w; },
  });
  wait.then(() => { cancelled = true; });
  const step = (txt, p) => {
    if (!box?.isConnected) return;
    if (txt) box.querySelector('.scan-step').textContent = txt;
    if (p !== null && p !== undefined) box.querySelector('.scan-prog i').style.width = `${Math.round(p * 100)}%`;
  };
  return (async () => {
    try {
      const cv = await prepare(file);
      const [text, codes] = await Promise.all([readText(cv, step, () => cancelled), readCodes(cv)]);
      if (cancelled) return null;
      box?.querySelector('[data-close]')?.click();
      return { text, codes };
    } catch (e) {
      if (cancelled) return null;
      box?.querySelector('[data-close]')?.click();
      const offline = !navigator.onLine || /fetch|network|import|load/i.test(String(e?.message || e));
      await modal({
        title: TITLES[kind],
        body: `<p>${offline ? "La lecture n'a pas pu démarrer : la première utilisation demande une connexion, pour télécharger l'outil de lecture. Réessayez avec du réseau, ensuite le scan marchera hors ligne." : "La photo n'a pas pu être lue."}</p><p class="muted small">${esc(String(e?.message || e))}</p>`,
        actions: [{ label: 'Fermer', kind: 'primary' }],
      });
      return null;
    }
  })();
}

// résultats à confirmer
async function results(kind, { text, codes }, url, lists, known) {
  const found = parsePlate(text, kind, lists, codes);
  const serialKey = kind === 'dcvg' ? 'C32' : 'C59';
  const serial = found.find((f) => f.key === serialKey)?.value;
  let prior = null;
  if (serial && known) { try { prior = await known(serial); } catch { prior = null; } }
  const raw = text.trim();
  const body = `<div class="scan-res">
    <img class="scan-img" src="${url}" alt="Photo de la plaque">
    ${found.length ? `<p>${found.length} information${found.length > 1 ? 's' : ''} lue${found.length > 1 ? 's' : ''} sur la plaque. <b>Vérifiez-les</b> : décochez ou corrigez ce qui est faux.</p>`
      : `<div class="banner warn">${icon('alert')}<span>Aucune information reconnue sur cette photo.</span></div>
        <ul class="scan-tips"><li>Plaque de face, qui remplit la photo</li><li>Bonne lumière, sans reflet ni flash direct</li><li>Plaque propre, photo nette</li></ul>`}
    ${prior ? `<label class="check scan-known"><input type="checkbox" id="scan-prefill" checked><span><b>Appareil déjà connu</b> : ${esc(prior.text)}<br><small class="muted">Reprendre aussi sa fiche (client, site, identification) depuis ce rapport</small></span></label>` : ''}
    <div class="scan-fields">${found.map((f, i) => `<div class="scan-f ${f.sure ? '' : 'maybe'}">
      <input type="checkbox" data-i="${i}" ${f.sure ? 'checked' : ''} aria-label="Utiliser : ${esc(f.label)}">
      <label class="sf-main"><span class="sf-l">${esc(f.label)}${f.sure ? '' : ' <em>à vérifier</em>'}</span>
        <input class="sf-v" data-v="${i}" value="${esc(f.value)}" ${/^C(33|34|37|62|63)$/.test(f.key) ? 'inputmode="decimal"' : ''}>
        ${f.seen ? `<small class="muted">lu : « ${esc(f.seen)} »</small>` : ''}
        ${f.key === serialKey ? '<small class="sf-note">Comparez-le à la plaque, caractère par caractère.</small>' : ''}</label></div>`).join('')}</div>
    ${raw ? `<details class="scan-raw"><summary>Texte lu sur la photo</summary><pre>${esc(raw)}</pre></details>` : ''}
  </div>`;
  const actions = [
    { label: 'Reprendre une photo', value: 'retry' },
    { label: 'Choisir une photo', value: 'gallery' },
  ];
  if (found.length || prior) {
    actions.push({
      label: 'Utiliser ces informations', kind: 'primary',
      onClick: (w) => {
        const values = {};
        for (const c of w.querySelectorAll('.scan-f input[type=checkbox]')) {
          if (!c.checked) continue;
          const f = found[+c.dataset.i];
          const v = w.querySelector(`[data-v="${c.dataset.i}"]`).value.trim();
          if (v) values[f.key] = v;
        }
        const prefillFrom = prior && w.querySelector('#scan-prefill')?.checked ? prior.reportId : null;
        return { values, prefillFrom };
      },
    });
  }
  return modal({
    title: TITLES[kind], wide: true, body, actions,
    onOpen: (w) => w.addEventListener('input', (e) => {
      // une valeur corrigée à la main est forcément à utiliser
      const i = e.target.dataset?.v;
      if (i !== undefined) w.querySelector(`.scan-f input[data-i="${i}"]`).checked = true;
    }),
  });
}
