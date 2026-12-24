import { get, post } from '../api.js';
import { STATIC } from '../env.js';
import { navigate } from '../main.js';
import { authArt, introSkip, startIntro } from '../logo.js';

export default async function setup(app) {
  const s = await get('/setup');
  if (!s.needsSetup) return navigate('/login', { replace: true });
  app.innerHTML = `
  <div class="auth">
    ${authArt()}
    <div class="auth-side">
    <form class="auth-card wide" id="setup-form" novalidate>
      <h2>Installation de Report-dresser</h2>
      ${STATIC ? `<p class="muted">Créez le premier compte <b>administrateur</b> de cette version test. Il est enregistré uniquement dans ce navigateur : choisissez un mot de passe de test, pas votre vrai mot de passe.</p>`
    : `<p class="muted">Créez le premier compte <b>administrateur</b>. Le code d'installation est affiché dans la console du serveur au démarrage.</p>
      <label class="field"><span>Code d'installation</span><input name="token" required autocomplete="off"></label>`}
      <div class="grid2">
        <label class="field"><span>Nom complet</span><input name="fullName" required placeholder="Prénom Nom"></label>
        <label class="field"><span>Nom imprimé sur les rapports</span><input name="code" required placeholder="ex. J.DUPONT"></label>
      </div>
      <label class="field"><span>Adresse mail (sert à se connecter)</span><input name="email" type="email" required autocomplete="username" autocapitalize="off" spellcheck="false"></label>
      <label class="field"><span>Mot de passe (10 caractères min., lettres et chiffres)</span><input name="password" type="password" required autocomplete="new-password"></label>
      <div class="form-error" role="alert" hidden></div>
      <button class="btn primary block">Créer le compte administrateur</button>
    </form>
    </div>
    ${introSkip}
  </div>`;
  startIntro(app);
  const f = app.querySelector('form');
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = f.querySelector('.form-error');
    err.hidden = true;
    try {
      await post('/setup', Object.fromEntries(new FormData(f)));
      navigate('/login', { replace: true });
    } catch (ex) { err.textContent = ex.message; err.hidden = false; }
  });
}
