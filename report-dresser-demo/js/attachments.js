// Photos et pièces jointes d'un rapport (galerie, envoi, légendes)
import { api, get, put, del } from './api.js';
import { fileSrc, fileHref } from './env.js';
import { esc, icon, toast, confirmBox, fmtDateTime } from './util.js';

const MAX_SIDE = 2000;
const fmtSize = (n) => (n > 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' Mo' : Math.max(1, Math.round(n / 1024)) + ' Ko');

// Les photos du téléphone sont réduites (2000 px, JPEG) avant l'envoi
async function prepare(file) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size < 400000) return file;
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    if (k === 1 && file.type === 'image/jpeg' && file.size < 2500000) return file;
    const cv = document.createElement('canvas');
    cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
    cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
    const blob = await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.85));
    return blob ? new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : file;
  } catch { return file; }
}

export async function mountAttachments(el, reportId, { editable = false } = {}) {
  // ces champs ne font pas partie du formulaire du rapport
  for (const ev of ['input', 'change']) el.addEventListener(ev, (e) => e.stopPropagation());
  async function load() {
    let list;
    try { list = await get(`/reports/${reportId}/attachments`); }
    catch (e) { el.innerHTML = `<p class="muted small">${esc(e.message)}</p>`; return; }
    const imgs = list.filter((a) => a.mime.startsWith('image/'));
    const files = list.filter((a) => !a.mime.startsWith('image/'));
    el.innerHTML = `
      <div class="card-head"><h3>${icon('upload')}Photos et pièces jointes <small class="muted">${list.length}</small></h3>
        ${editable ? `<label class="btn small primary">${icon('plus')}Ajouter<input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" multiple hidden data-add></label>` : ''}</div>
      ${!list.length ? `<p class="muted small">${editable ? 'Ajoutez des photos (plaque signalétique, plombs, installation…) ou des PDF. Sur téléphone, le bouton ouvre directement l\'appareil photo.' : 'Aucune pièce jointe.'}</p>` : ''}
      ${imgs.length ? `<div class="gallery">${imgs.map((a) => `<figure data-id="${a.id}">
        <a ${fileHref(`/api/attachments/${a.id}`)} target="_blank" rel="noopener"><img ${fileSrc(`/api/attachments/${a.id}`)} alt="${esc(a.caption || a.name)}" loading="lazy"></a>
        <figcaption>${editable ? `<input class="cap" value="${esc(a.caption || '')}" placeholder="Légende…" maxlength="300" data-cap="${a.id}">` : esc(a.caption || '')}
        <small class="muted">${esc(fmtSize(a.size))} · ${esc(a.author || '')}</small>
        ${editable ? `<button class="icon-btn danger" data-del="${a.id}" aria-label="Supprimer ${esc(a.name)}">${icon('trash')}</button>` : ''}</figcaption></figure>`).join('')}</div>` : ''}
      ${files.length ? `<ul class="file-list">${files.map((a) => `<li>${icon('file')}<a ${fileHref(`/api/attachments/${a.id}?download=1`)}>${esc(a.name)}</a>
        <small class="muted">${esc(fmtSize(a.size))} · ${esc(fmtDateTime(a.created_at))}</small>
        ${editable ? `<button class="icon-btn danger" data-del="${a.id}" aria-label="Supprimer ${esc(a.name)}">${icon('trash')}</button>` : ''}</li>`).join('')}</ul>` : ''}
      <div class="upload-progress muted small" hidden></div>`;
  }
  el.addEventListener('change', async (e) => {
    if (!e.target.matches('[data-add]')) return;
    const files = [...e.target.files];
    const prog = el.querySelector('.upload-progress');
    prog.hidden = false;
    let n = 0;
    for (const f of files) {
      prog.textContent = `Envoi ${++n}/${files.length} : ${f.name}…`;
      try {
        const body = await prepare(f);
        await api(`/reports/${reportId}/attachments`, { method: 'POST', body, headers: { 'X-File-Name': encodeURIComponent(body.name || f.name) } });
      } catch (err) { toast(`${f.name} : ${err.message}`, 'error', 6000); }
    }
    load();
  });
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-del]');
    if (!b) return;
    e.preventDefault();
    if (!(await confirmBox('Supprimer la pièce jointe', 'Elle sera définitivement supprimée du rapport.', 'Supprimer', 'danger'))) return;
    try { await del(`/attachments/${b.dataset.del}`); load(); } catch (err) { toast(err.message, 'error'); }
  });
  el.addEventListener('focusout', async (e) => {
    if (!e.target.matches('[data-cap]')) return;
    try { await put(`/attachments/${e.target.dataset.cap}`, { caption: e.target.value }); } catch (err) { toast(err.message, 'error'); }
  });
  await load();
}
