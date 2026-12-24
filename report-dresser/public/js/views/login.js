import { post } from '../api.js';
import { esc, icon } from '../util.js';
import { afterLogin } from '../main.js';
import { installApp, isInstalled } from '../install.js';
import { DEMO } from '../env.js';
import { logoSvg, playIntro } from '../logo.js';
// compte de la démo (données fictives, voir static/demo-data.js)
const DEMO_LOGIN = { email: 'demo@exemple.fr', password: 'Demo2027ok' };

export default function login(app) {
  app.innerHTML = `
  <div class="auth">
    <div class="intro-veil" aria-hidden="true"></div>
    <section class="auth-art">
      <div class="auth-art-inner">
        <button type="button" class="auth-mark" id="auth-mark" title="Revoir l'animation" aria-label="Dresser Utility Solutions : revoir l'animation du logo"><span>${logoSvg()}</span></button>
        <div class="auth-pitch">
          <h1>Rapports de vérification DCVG</h1>
          <p>Vérifications des dispositifs de conversion de volume de gaz : saisie terrain, calcul d'incertitude, rapports, constats et historique des appareils.</p>
          <ul>
            <li>Calculs identiques au logiciel VP VPE DCVG</li>
            <li>Rapports & constats prêts à imprimer</li>
            <li>Export Excel conforme au classeur d'origine</li>
          </ul>
        </div>
      </div>
    </section>
    <div class="auth-side">
    <form class="auth-card" id="login-form" novalidate>
      <h2>Connexion</h2>
      <p class="muted">Utilisez votre compte Report-dresser.</p>
      ${DEMO ? `<div class="banner info">${icon('info')}<span><b>Démo :</b> le compte de démonstration est déjà rempli, touchez « Se connecter ».<br><small>${esc(DEMO_LOGIN.email)} · ${esc(DEMO_LOGIN.password)}</small></span></div>` : ''}
      <label class="field"><span>Adresse mail</span><input name="username" inputmode="email" autocomplete="username" autocapitalize="off" spellcheck="false" required ${DEMO ? `value="${esc(DEMO_LOGIN.email)}"` : 'autofocus'}></label>
      <label class="field"><span>Mot de passe</span><input name="password" type="password" autocomplete="current-password" required ${DEMO ? `value="${esc(DEMO_LOGIN.password)}"` : ''}></label>
      <div class="banner ok" id="login-ok" role="status" hidden></div>
      <div class="form-error" id="login-error" role="alert" hidden></div>
      <button class="btn primary block" type="submit">Se connecter</button>
      <button class="btn ghost block" type="button" id="to-forgot">Première connexion ou mot de passe oublié ?</button>
      <button class="btn ghost block" type="button" id="install-app" data-install-app ${isInstalled() ? 'hidden' : ''}>${icon('download')} Installer l'application sur cet appareil</button>
    </form>
    <form class="auth-card" id="forgot-form" novalidate hidden>
      <h2>${icon('key')} Mon mot de passe</h2>
      <div class="stack" id="fg-step1">
        <p class="muted">Première connexion ou mot de passe oublié : saisissez l'adresse mail de votre compte, vous recevrez un <b>code à 6 chiffres</b> pour choisir votre mot de passe.</p>
        <label class="field"><span>Adresse mail</span><input name="email" type="email" autocomplete="email" autocapitalize="off" spellcheck="false"></label>
        <button class="btn primary block" type="submit">Recevoir un code</button>
      </div>
      <div class="stack" id="fg-step2" hidden>
        <div class="banner info" id="fg-sent" role="status"></div>
        <label class="field"><span>Code reçu par mail</span><input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="7" class="mono otp"></label>
        <label class="field"><span>Nouveau mot de passe</span><input name="password" type="password" autocomplete="new-password"><small class="help">10 caractères minimum, lettres et chiffres.</small></label>
        <label class="field"><span>Confirmation</span><input name="confirm" type="password" autocomplete="new-password"></label>
        <button class="btn primary block" type="submit">Enregistrer mon mot de passe</button>
        <button class="btn ghost block" type="button" id="fg-resend">Je n'ai rien reçu : renvoyer un code</button>
      </div>
      <div class="form-error" id="fg-error" role="alert" hidden></div>
      <button class="btn ghost block" type="button" id="fg-back">Retour à la connexion</button>
    </form>
    <form class="auth-card" id="mfa-form" novalidate hidden>
      <h2>${icon('shield')} Double authentification</h2>
      <p class="muted">Saisissez le code à 6 chiffres affiché par votre application d'authentification (Google Authenticator, Microsoft Authenticator…), ou un code de secours.</p>
      <label class="field"><span>Code</span><input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="12" required class="mono otp"></label>
      <div class="form-error" id="mfa-error" role="alert" hidden></div>
      <button class="btn primary block" type="submit">Vérifier</button>
      <button class="btn ghost block" type="button" id="mfa-back">Retour</button>
    </form>
    </div>
    <button type="button" class="intro-skip">Passer</button>
  </div>`;
  const auth = app.querySelector('.auth'), mark = app.querySelector('#auth-mark');
  playIntro(auth, mark);
  mark.onclick = () => playIntro(auth, mark, { force: true });
  const form = app.querySelector('#login-form');
  const mfa = app.querySelector('#mfa-form');
  const fg = app.querySelector('#forgot-form');
  const show = (el, text) => { el.textContent = text; el.hidden = false; };
  let mfaToken = null;

  const showLogin = (okMsg) => {
    mfa.hidden = true; fg.hidden = true; form.hidden = false;
    form.querySelector('button[type=submit]').disabled = false;
    form.password.value = '';
    const ok = app.querySelector('#login-ok');
    if (okMsg) show(ok, okMsg); else ok.hidden = true;
    (form.username.value ? form.password : form.username).focus();
  };
  mfa.querySelector('#mfa-back').onclick = () => showLogin();

  // ---------- mot de passe oublié / première connexion ----------
  const step1 = fg.querySelector('#fg-step1');
  const step2 = fg.querySelector('#fg-step2');
  const fgErr = fg.querySelector('#fg-error');
  const showForgot = () => {
    form.hidden = true; fg.hidden = false;
    step1.hidden = false; step2.hidden = true; fgErr.hidden = true;
    if (form.username.value.includes('@')) fg.email.value = form.username.value.trim();
    fg.email.focus();
  };
  app.querySelector('#to-forgot').onclick = showForgot;
  app.querySelector('#install-app').onclick = installApp;
  fg.querySelector('#fg-back').onclick = () => showLogin();
  // renvoi : on reste sur l'écran du code (le code déjà reçu reste utilisable si le renvoi est refusé)
  fg.querySelector('#fg-resend').onclick = async (e) => {
    const b = e.currentTarget;
    fgErr.hidden = true;
    b.disabled = true;
    try { await requestCode(b); } catch (ex) { show(fgErr, ex.message); b.disabled = false; }
  };

  async function requestCode(btn) {
    const r = await post('/password/forgot', { email: fg.email.value.trim() });
    if (r.testUnknown) throw new Error("Version test : aucun compte n'a cette adresse mail.");
    const sent = fg.querySelector('#fg-sent');
    sent.innerHTML = r.testCode
      ? `<span>Version test : aucun mail n'est envoyé. Votre code est <b class="mono">${esc(r.testCode)}</b> (valable ${esc(r.minutes)} min).</span>`
      : `<span>Si un compte correspond à <b>${esc(fg.email.value.trim())}</b>, un code vient d'y être envoyé. Il est valable ${esc(r.minutes)} minutes. Pensez à regarder dans les indésirables.</span>`;
    sent.insertAdjacentHTML('beforeend', '<button type="button" class="btn small ghost" id="fg-change">Modifier l\'adresse</button>');
    sent.querySelector('#fg-change').onclick = () => { step2.hidden = true; step1.hidden = false; fgErr.hidden = true; fg.email.focus(); };
    fg.code.value = r.testCode || '';
    fg.password.value = ''; fg.confirm.value = '';
    step1.hidden = true; step2.hidden = false;
    (r.testCode ? fg.password : fg.code).focus();
    btn.disabled = false;
  }
  fg.addEventListener('submit', async (e) => {
    e.preventDefault();
    fgErr.hidden = true;
    const btn = (step2.hidden ? step1 : step2).querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      if (step2.hidden) return await requestCode(btn);
      if (fg.password.value !== fg.confirm.value) throw new Error('Les deux mots de passe ne sont pas identiques.');
      await post('/password/reset', { email: fg.email.value.trim(), code: fg.code.value, password: fg.password.value });
      form.username.value = fg.email.value.trim();
      showLogin('Mot de passe enregistré : vous pouvez vous connecter.');
    } catch (ex) {
      show(fgErr, ex.message);
      btn.disabled = false;
    }
  });

  // ---------- double authentification ----------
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
      if (ex.data?.restart) { showLogin(); show(app.querySelector('#login-error'), ex.message); return; }
      show(err, ex.message); btn.disabled = false; mfa.code.select();
    }
  });

  // ---------- connexion ----------
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = app.querySelector('#login-error');
    err.hidden = true;
    app.querySelector('#login-ok').hidden = true;
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      const r = await post('/login', { username: form.username.value.trim(), password: form.password.value });
      if (r.mfaRequired) {
        mfaToken = r.mfaToken;
        form.hidden = true; mfa.hidden = false; mfa.code.value = ''; mfa.code.focus();
        return;
      }
      await afterLogin(r.user, r.csrf);
    } catch (ex) {
      show(err, ex.message);
      btn.disabled = false;
      form.password.select();
    }
  });
}
