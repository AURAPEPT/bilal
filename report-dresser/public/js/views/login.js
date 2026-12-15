import { post, get } from '../api.js';
import { pageQuery } from '../env.js';
import { esc, icon } from '../util.js';
import { afterLogin } from '../main.js';

export default function login(app) {
  app.innerHTML = `
  <div class="auth">
    <div class="auth-art" aria-hidden="true">
      <div class="auth-art-inner">
        <span class="logo-plate big"><img class="auth-logo" src="/img/dresser-logo.png" alt="Dresser Utility Solutions"></span>
        <span class="auth-tag">Report-dresser</span>
        <h1>Rapports de vérification DCVG</h1>
        <p>Vérifications des dispositifs de conversion de volume de gaz : saisie terrain, calcul d'incertitude, rapports, constats et historique des appareils.</p>
        <ul>
          <li>${icon('check')}Calculs identiques au logiciel VP VPE DCVG</li>
          <li>${icon('check')}Rapports & constats prêts à imprimer</li>
          <li>${icon('check')}Export Excel conforme au classeur d'origine</li>
        </ul>
      </div>
    </div>
    <form class="auth-card" id="login-form" novalidate>
      <img class="auth-logo sm" src="/img/dresser-logo.png" alt="Dresser Utility Solutions">
      <h2>Connexion</h2>
      <p class="muted">Utilisez votre compte Report-dresser.</p>
      <label class="field"><span>Identifiant</span><input name="username" autocomplete="username" required autofocus></label>
      <label class="field"><span>Mot de passe</span><input name="password" type="password" autocomplete="current-password" required></label>
      <div class="form-error" id="login-error" role="alert" hidden></div>
      <button class="btn primary block" type="submit">Se connecter</button>
      <div id="sso-zone"></div>
      <p class="muted small">Mot de passe oublié ? Contactez un administrateur Report-dresser.</p>
    </form>
    <form class="auth-card" id="mfa-form" novalidate hidden>
      <img class="auth-logo sm" src="/img/dresser-logo.png" alt="Dresser Utility Solutions">
      <h2>${icon('shield')} Double authentification</h2>
      <p class="muted">Saisissez le code à 6 chiffres affiché par votre application d'authentification (Microsoft Authenticator, Google Authenticator…), ou un code de secours.</p>
      <label class="field"><span>Code</span><input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="12" required class="mono otp"></label>
      <div class="form-error" id="mfa-error" role="alert" hidden></div>
      <button class="btn primary block" type="submit">Vérifier</button>
      <button class="btn ghost block" type="button" id="mfa-back">Retour</button>
    </form>
  </div>`;
  const form = app.querySelector('#login-form');
  const mfa = app.querySelector('#mfa-form');
  const q = pageQuery();
  if (q.get('sso_error')) { const er = app.querySelector('#login-error'); er.textContent = q.get('sso_error'); er.hidden = false; }
  get('/setup').then((s) => {
    if (!s.sso?.enabled) return;
    const next = q.get('next') || '/';
    app.querySelector('#sso-zone').innerHTML = `<div class="or"><span>ou</span></div>
      <a class="btn block sso-btn" href="/api/auth/oidc/start?next=${encodeURIComponent(next)}"><svg viewBox="0 0 21 21" width="18" height="18" aria-hidden="true"><path fill="#f25022" d="M1 1h9v9H1z"/><path fill="#7fba00" d="M11 1h9v9h-9z"/><path fill="#00a4ef" d="M1 11h9v9H1z"/><path fill="#ffb900" d="M11 11h9v9h-9z"/></svg>${esc(s.sso.label || 'Se connecter avec Microsoft')}</a>`;
  }).catch(() => {});
  let mfaToken = null;
  const showLogin = () => { mfa.hidden = true; form.hidden = false; form.querySelector('button').disabled = false; form.password.value = ''; form.password.focus(); };
  mfa.querySelector('#mfa-back').onclick = showLogin;
  mfa.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = mfa.querySelector('#mfa-error');
    err.hidden = true;
    const btn = mfa.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      const r = await post('/login/mfa', { mfaToken, code: mfa.code.value.trim() });
      await afterLogin(r.user, r.csrf);
    } catch (ex) {
      if (ex.data?.restart) { showLogin(); const er = app.querySelector('#login-error'); er.textContent = ex.message; er.hidden = false; return; }
      err.textContent = ex.message; err.hidden = false; btn.disabled = false; mfa.code.select();
    }
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = app.querySelector('#login-error');
    err.hidden = true;
    const btn = form.querySelector('button');
    btn.disabled = true;
    try {
      const r = await post('/login', { username: form.username.value, password: form.password.value });
      if (r.mfaRequired) {
        mfaToken = r.mfaToken;
        form.hidden = true; mfa.hidden = false; mfa.code.value = ''; mfa.code.focus();
        return;
      }
      await afterLogin(r.user, r.csrf);
    } catch (ex) {
      err.textContent = ex.message;
      err.hidden = false;
      btn.disabled = false;
      form.password.select();
    }
  });
}
