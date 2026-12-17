// Appli iPhone v1.1 (agent CROISSANCE) : fichier des liens universels et bannière App Store,
// appelés en HTTP sur `next start` (pas de session, pas de navigateur).
//
// Les attentes suivent l'environnement du lancement (le même pour le serveur et pour les tests) :
//   - APPLE_TEAM_ID + IOS_BUNDLE_ID valides → 200 et le fichier ; sinon → 404 ;
//   - NEXT_PUBLIC_IOS_APP_STORE_ID (lu au build) → balise apple-itunes-app ; sinon aucune.
// Format vérifié dans la doc d'Apple « Supporting associated domains » :
// https://developer.apple.com/documentation/xcode/supporting-associated-domains
import { expect, test } from '@playwright/test';

const AASA_PATH = '/.well-known/apple-app-site-association';
const TEAM_ID = process.env.APPLE_TEAM_ID?.trim() ?? '';
const BUNDLE_ID = process.env.IOS_BUNDLE_ID?.trim() ?? '';
const CONFIGURED = /^[A-Z0-9]{10}$/.test(TEAM_ID) && /^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/.test(BUNDLE_ID);
const APP_STORE_ID = process.env.NEXT_PUBLIC_IOS_APP_STORE_ID?.trim() ?? '';

type Component = { '/': string; exclude?: boolean; comment?: string };
type Association = { applinks: { details: { appIDs: string[]; components: Component[] }[] } };

/** Reproduction des jokers d'Apple (« * » : zéro ou plus, « ? » : un caractère), première règle gagnante. */
function opensInApp(components: Component[], path: string): boolean {
  for (const c of components) {
    const pattern = c['/'].replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
    if (new RegExp(`^${pattern}$`).test(path)) return !c.exclude;
  }
  return false;
}

test.describe('liens universels : /.well-known/apple-app-site-association', () => {
  test('servi au chemin exact, sans redirection ni cookie', async ({ request }) => {
    const res = await request.get(AASA_PATH, { maxRedirects: 0 });
    expect([301, 302, 303, 307, 308]).not.toContain(res.status());
    expect(res.headers()['set-cookie']).toBeUndefined();
    expect(res.headers()['location']).toBeUndefined();

    if (!CONFIGURED) {
      expect(res.status()).toBe(404);
      return;
    }

    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toMatch(/^application\/json\b/);
    const cacheControl = res.headers()['cache-control'] ?? '';
    expect(cacheControl).not.toMatch(/private|no-store/);
    expect(cacheControl).toContain('public');

    const body = (await res.json()) as Association;
    expect(Object.keys(body)).toEqual(['applinks']);
    expect(body.applinks.details).toHaveLength(1);
    const [details] = body.applinks.details;
    expect(details.appIDs).toEqual([`${TEAM_ID}.${BUNDLE_ID}`]);

    const id = '0b6f5d1e-6c4f-4a57-9d7e-1f2a3b4c5d6e';
    for (const path of [`/post/${id}`, `/taff/${id}`, '/u/bilal_93', '/groupes/cuisine-paris']) {
      expect(opensInApp(details.components, path), path).toBe(true);
    }
    for (const path of [
      '/',
      '/fil',
      '/post',
      '/post/',
      '/taff',
      '/taff/nouveau',
      '/groupes/nouveau',
      '/groupes/cuisine-paris/membres',
      '/u/bilal_93/posts',
      '/auth/callback',
      '/auth/deconnexion',
      '/api/v1/account/delete',
      '/connexion',
      '/cgu',
      '/confidentialite',
      '/mentions-legales',
      '/cookies',
      '/regles',
      '/signaler',
      '/parametres',
      '/admin',
    ]) {
      expect(opensInApp(details.components, path), path).toBe(false);
    }
    // Préfixes revendiqués : /post/, /taff/, /u/, /groupes/ seulement.
    for (const c of details.components.filter((c) => !c.exclude)) {
      expect(c['/']).toMatch(/^\/(post|taff|u|groupes)\//);
    }
  });

  test('pas servi ailleurs (extension, sous-chemin), pas de méthode d’écriture', async ({ request }) => {
    for (const path of [`${AASA_PATH}.json`, `${AASA_PATH}/x`, '/apple-app-site-association']) {
      const res = await request.get(path, { maxRedirects: 0 });
      expect([200, 301, 302, 307, 308], path).not.toContain(res.status());
    }
    const post = await request.post(AASA_PATH, { maxRedirects: 0, data: {} });
    expect(post.status()).toBe(405);
  });
});

test.describe('bannière App Store (Smart App Banner)', () => {
  for (const path of ['/', '/cgu']) {
    test(`balise apple-itunes-app sur ${path} seulement si l’identifiant est défini`, async ({ request }) => {
      const res = await request.get(path, { maxRedirects: 0 });
      expect(res.status()).toBe(200);
      const html = await res.text();
      const metas = html.match(/<meta[^>]+name="apple-itunes-app"[^>]*>/g) ?? [];
      if (/^\d{1,20}$/.test(APP_STORE_ID)) {
        expect(metas).toHaveLength(1);
        expect(metas[0]).toContain(`content="app-id=${APP_STORE_ID}"`);
      } else {
        expect(metas).toHaveLength(0);
      }
    });
  }
});
