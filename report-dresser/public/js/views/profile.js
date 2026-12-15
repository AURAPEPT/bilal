// Mon profil : coordonnées, mot de passe, signature
import { get, put, post } from '../api.js';
import { $, esc, icon, toast, ROLE_LABELS } from '../util.js';
import { state, navigate } from '../main.js';

export default async function profile(main) {
  const u = state.user;
  const { signature } = await get('/me/signature');
  main.innerHTML = `
  <div class="page-head"><div><h1>Mon profil</h1><div class="sub muted">${esc(u.username)} · ${esc(ROLE_LABELS[u.role])}</div></div></div>
  ${u.mustChangePassword ? `<div class="banner warn">${icon('key')}<span>Votre mot de passe a été défini par un administrateur : choisissez un nouveau mot de passe personnel.</span></div>` : ''}
  <div class="grid-2">
    <section class="card">
      <h3>${icon('user')}Informations</h3>
      <form id="info" class="stack">
        <div class="kv"><span>Nom</span><b>${esc(u.fullName)}</b></div>
        <div class="kv"><span>Nom imprimé sur les rapports</span><b class="mono">${esc(u.code)}</b></div>
        <label class="field"><span class="lbl">Fonction</span><input name="title" value="${esc(u.title || '')}" placeholder="ex. Agent Technique d'Intervention"></label>
        <label class="field"><span class="lbl">Téléphone portable</span><input name="phone" value="${esc(u.phone || '')}" inputmode="tel"><small class="help">Imprimé sur le courrier d'anomalies (FOR SCE 022).</small></label>
        <label class="field"><span class="lbl">E-mail</span><input name="email" type="email" value="${esc(u.email || '')}"></label>
        <div><button class="btn primary">${icon('save')}Enregistrer</button></div>
      </form>
    </section>
    <section class="card">
      <h3>${icon('key')}Mot de passe</h3>
      <form id="pw" class="stack">
        <label class="field"><span class="lbl">Mot de passe actuel</span><input name="current" type="password" autocomplete="current-password" required></label>
        <label class="field"><span class="lbl">Nouveau mot de passe</span><input name="next" type="password" autocomplete="new-password" minlength="10" required><small class="help">10 caractères minimum, lettres et chiffres.</small></label>
        <label class="field"><span class="lbl">Confirmation</span><input name="confirm" type="password" autocomplete="new-password" required></label>
        <div><button class="btn primary">Changer le mot de passe</button></div>
      </form>
    </section>
    <section class="card span2">
      <h3>${icon('pen')}Signature</h3>
      <p class="muted small">Elle est apposée sur les documents au moment où vous validez un rapport (vous pouvez choisir de ne pas signer). Dessinez-la ou importez une image (PNG/JPEG, fond blanc ou transparent).</p>
      <div class="sig-wrap">
        <div class="sig-current"><small>Signature actuelle</small><div class="sig-box">${signature ? `<img src="${esc(signature)}" alt="Signature actuelle">` : '<span class="muted">Aucune</span>'}</div>
          ${signature ? `<button class="btn small danger ghost" id="sig-del">${icon('trash')}Supprimer</button>` : ''}</div>
        <div class="sig-new"><small>Nouvelle signature</small>
          <canvas id="pad" width="560" height="180" aria-label="Zone de signature"></canvas>
          <div class="row">
            <button class="btn small" id="pad-clear">Effacer</button>
            <label class="btn small">${icon('upload')}Importer une image<input type="file" id="sig-file" accept="image/png,image/jpeg" hidden></label>
            <button class="btn small primary" id="pad-save">${icon('save')}Enregistrer la signature</button>
          </div>
        </div>
      </div>
    </section>
  </div>`;

  $('#info', main).addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(e.target));
    try { const r = await put('/me', fd); state.user = r.user; toast('Profil enregistré', 'success'); } catch (err) { toast(err.message, 'error'); }
  });
  $('#pw', main).addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(e.target));
    if (fd.next !== fd.confirm) return toast('Les deux mots de passe ne correspondent pas.', 'error');
    try {
      await post('/me/password', { current: fd.current, next: fd.next });
      const wasForced = state.user.mustChangePassword;
      state.user.mustChangePassword = false;
      e.target.reset();
      toast('Mot de passe modifié. Vos autres sessions ont été déconnectées.', 'success');
      if (wasForced) navigate('/', { replace: true });
    } catch (err) { toast(err.message, 'error'); }
  });

  // ---- pavé de signature ----
  const cv = $('#pad', main);
  const ctx = cv.getContext('2d');
  let drawing = false, empty = true, last = null;
  const reset = () => { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height); empty = true; };
  reset();
  const pos = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * (cv.width / r.width), (e.clientY - r.top) * (cv.height / r.height)]; };
  cv.addEventListener('pointerdown', (e) => { drawing = true; last = pos(e); cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', (e) => {
    if (!drawing) return;
    const p = pos(e);
    ctx.strokeStyle = '#0b2a6f'; ctx.lineWidth = 2.6; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(...last); ctx.lineTo(...p); ctx.stroke();
    last = p; empty = false;
  });
  const stop = () => { drawing = false; };
  cv.addEventListener('pointerup', stop); cv.addEventListener('pointerleave', stop);
  $('#pad-clear', main).onclick = reset;
  $('#sig-file', main).addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 2_000_000) return toast('Image trop lourde (2 Mo max.)', 'error');
    const img = new Image();
    img.onload = () => {
      reset();
      const k = Math.min(cv.width / img.width, cv.height / img.height);
      ctx.drawImage(img, (cv.width - img.width * k) / 2, (cv.height - img.height * k) / 2, img.width * k, img.height * k);
      empty = false;
      URL.revokeObjectURL(img.src);
    };
    img.src = URL.createObjectURL(file);
  });
  $('#pad-save', main).onclick = async () => {
    if (empty) return toast('Dessinez ou importez une signature.', 'error');
    try {
      const r = await put('/me/signature', { signature: cv.toDataURL('image/png') });
      state.user = r.user;
      toast('Signature enregistrée', 'success');
      profile(main);
    } catch (err) { toast(err.message, 'error'); }
  };
  $('#sig-del', main)?.addEventListener('click', async () => {
    const r = await put('/me/signature', { signature: null });
    state.user = r.user;
    toast('Signature supprimée', 'success');
    profile(main);
  });
}
