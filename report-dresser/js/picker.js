// Liste déroulante avec recherche : on peut choisir dans la liste (bouton ▾,
// clic dans le champ, flèche bas) ou taper une valeur nouvelle.
// Sur téléphone / tablette, une liste du classeur s'ouvre sans le clavier : il ne
// s'affiche que si l'on touche « Taper une valeur ».
import { esc, icon } from './util.js';

const MAX = 80;
const touch = () => window.matchMedia?.('(pointer: coarse)').matches;
// minuscules sans accents, pour chercher « genie » dans « Génie »
export const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
export const matches = (q, ...fields) => { const n = norm(q); return !n || fields.some((f) => norm(f).includes(n)); };

let seq = 0;
export function attachPicker(input, { load, render, text = (it) => it.value ?? it, onPick, empty = 'Aucun résultat', hint = '', noKeyboard = false }) {
  const id = `pick-${++seq}`;
  const wrap = document.createElement('span');
  wrap.className = 'pick';
  input.replaceWith(wrap);
  wrap.append(input);
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'pick-btn';
  btn.tabIndex = -1;
  btn.setAttribute('aria-label', 'Ouvrir la liste');
  btn.innerHTML = icon('chevron');
  wrap.append(btn);
  input.removeAttribute('list');
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-expanded', 'false');
  input.setAttribute('aria-controls', id);
  input.autocomplete = 'off';
  // liste à choix : pas de clavier au toucher (écran tactile)
  const quiet = () => { if (noKeyboard && touch()) input.inputMode = 'none'; };
  quiet();

  const panel = document.createElement('div');
  panel.className = 'pick-panel';
  panel.id = id;
  panel.setAttribute('role', 'listbox');
  panel.hidden = true;
  // dans <main> : le panneau disparaît avec la page
  (input.closest('main') || document.body).append(panel);

  let items = [], active = -1, req = 0, picking = false;

  function place() {
    const r = input.getBoundingClientRect();
    const below = window.innerHeight - r.bottom;
    const width = Math.min(Math.max(r.width, 300), window.innerWidth - 16);
    panel.style.width = width + 'px';
    panel.style.left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8)) + 'px';
    if (below < 260 && r.top > below) { panel.style.top = ''; panel.style.bottom = (window.innerHeight - r.top + 4) + 'px'; panel.style.maxHeight = Math.min(340, r.top - 12) + 'px'; }
    else { panel.style.bottom = ''; panel.style.top = (r.bottom + 4) + 'px'; panel.style.maxHeight = Math.min(340, below - 12) + 'px'; }
  }
  function setActive(i) {
    const opts = panel.querySelectorAll('[role=option]');
    opts.forEach((o, j) => o.classList.toggle('active', j === i));
    active = i;
    if (opts[i]) { opts[i].scrollIntoView({ block: 'nearest' }); input.setAttribute('aria-activedescendant', opts[i].id); }
    else input.removeAttribute('aria-activedescendant');
  }
  async function show(q) {
    const my = ++req;
    panel.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    place();
    if (!items.length) panel.innerHTML = '<div class="pick-empty">Chargement…</div>';
    let res;
    try { res = await load(q); } catch (e) { res = []; panel.innerHTML = `<div class="pick-empty">${esc(e.message)}</div>`; }
    if (my !== req || panel.hidden) return;
    items = res.slice(0, MAX);
    const cur = norm(input.value);
    const typeBtn = input.inputMode === 'none' ? `<button type="button" class="pick-type">${icon('keyboard')}Taper une valeur</button>` : '';
    panel.innerHTML = typeBtn + (items.length
      ? items.map((it, i) => `<div role="option" id="${id}-${i}" data-i="${i}" class="pick-opt ${norm(text(it)) === cur && cur ? 'current' : ''}">${render ? render(it) : esc(text(it))}</div>`).join('')
        + (res.length > MAX ? `<div class="pick-more">${res.length - MAX} autres résultats : précisez la recherche</div>` : '')
      : `<div class="pick-empty">${esc(empty)}</div>`) + (hint ? `<div class="pick-hint">${hint}</div>` : '');
    setActive(-1);
    place();
  }
  function hide() {
    req++;
    panel.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    active = -1;
  }
  function pick(i) {
    const it = items[i];
    if (it === undefined) return;
    hide();
    quiet();
    picking = true;
    input.value = text(it);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    picking = false;
    onPick?.(it);
  }

  input.addEventListener('input', () => { if (!picking) show(input.value); });
  input.addEventListener('pointerdown', () => { if (panel.hidden) setTimeout(() => show(''), 0); });
  input.addEventListener('focus', () => { if (input.dataset.openOnFocus) show(''); });
  btn.addEventListener('click', () => { if (panel.hidden) { input.focus(); show(''); } else hide(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); if (panel.hidden) show(''); else setActive(Math.min(active + 1, items.length - 1)); }
    else if (e.key === 'ArrowUp' && !panel.hidden) { e.preventDefault(); setActive(Math.max(active - 1, 0)); }
    else if (e.key === 'Enter' && !panel.hidden && active >= 0) { e.preventDefault(); pick(active); }
    else if (e.key === 'Escape' && !panel.hidden) { e.preventDefault(); e.stopPropagation(); hide(); }
    else if (e.key === 'Tab') hide();
  });
  input.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== input) { hide(); quiet(); } }, 120));
  // garder le focus dans le champ pendant le choix
  panel.addEventListener('mousedown', (e) => e.preventDefault());
  panel.addEventListener('click', (e) => {
    // saisie libre demandée : le clavier s'ouvre (le champ est refocalisé pour que le téléphone l'affiche)
    if (e.target.closest('.pick-type')) { input.inputMode = 'text'; input.blur(); input.focus(); show(input.value); return; }
    const o = e.target.closest('[data-i]');
    if (o) pick(+o.dataset.i);
  });
  panel.addEventListener('mousemove', (e) => { const o = e.target.closest('[data-i]'); if (o && +o.dataset.i !== active) setActive(+o.dataset.i); });
  const onScroll = (e) => { if (!panel.hidden && !panel.contains(e.target)) place(); };
  window.addEventListener('scroll', onScroll, true);
  window.addEventListener('resize', onScroll);
  document.addEventListener('pointerdown', (e) => { if (!panel.hidden && !wrap.contains(e.target) && !panel.contains(e.target)) hide(); });
  return { open: () => { input.focus(); show(''); }, close: hide };
}

// liste fixe (listes du classeur) : valeurs simples ou { value, group }
export function listPicker(input, values) {
  const items = (values || []).map((v) => (typeof v === 'object' ? v : { value: String(v) }));
  return attachPicker(input, {
    load: async (q) => items.filter((it) => matches(q, it.value, it.group)),
    render: (it) => `${esc(it.value)}${it.group ? ` <small class="muted">${esc(it.group)}</small>` : ''}`,
    text: (it) => it.value,
    empty: 'Aucune valeur de la liste : la saisie libre reste possible',
    noKeyboard: true,
  });
}
