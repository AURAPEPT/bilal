import { post } from '../api.js';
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
      <p class="muted small">Mot de passe oublié ? Contactez un administrateur Report-dresser.</p>
    </form>
  </div>`;
  const form = app.querySelector('#login-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = app.querySelector('#login-error');
    err.hidden = true;
    const btn = form.querySelector('button');
    btn.disabled = true;
    try {
      const r = await post('/login', { username: form.username.value, password: form.password.value });
      await afterLogin(r.user, r.csrf);
    } catch (ex) {
      err.textContent = ex.message;
      err.hidden = false;
      btn.disabled = false;
      form.password.select();
    }
  });
  void esc;
}
