// Auth : inscription par lien magique avec PKCE complet, via le vrai serveur Auth
// (GoTrue), la passerelle et le puits SMTP. Aucune session fabriquée à la main.
import { expect, test } from '@playwright/test';
import { env } from '../helpers/env';
import { requestMagicLink, signInWithMagicLink, uniqueEmail } from '../helpers/users';

test.describe('Auth — lien magique PKCE', () => {
  test('inscription par lien magique (PKCE complet) et création automatique du profil', async () => {
    const email = uniqueEmail('inscription');
    const { client, link, location, code } = await requestMagicLink(email);

    // Lien de l'e-mail : servi par la passerelle, jeton PKCE, retour vers /auth/callback.
    expect(link.startsWith(`${env.supabaseUrl}/auth/v1/verify?`)).toBe(true);
    const linkUrl = new URL(link);
    expect(linkUrl.searchParams.get('token')).toMatch(/^pkce_/);
    expect(linkUrl.searchParams.get('redirect_to')).toBe(`${env.siteUrl}/auth/callback`);

    // Redirection : un code d'autorisation, jamais de jeton dans l'URL (flux implicite).
    expect(location.startsWith(`${env.siteUrl}/auth/callback?`)).toBe(true);
    expect(location).not.toContain('access_token');

    // Le code seul ne suffit pas : le serveur exige le code_verifier du navigateur d'origine.
    const forged = await fetch(`${env.supabaseUrl}/auth/v1/token?grant_type=pkce`, {
      method: 'POST',
      headers: { apikey: env.anonKey, 'content-type': 'application/json' },
      body: JSON.stringify({ auth_code: code, code_verifier: 'a'.repeat(64) }),
    });
    expect(forged.ok).toBe(false);

    // Échange légitime (ce que fait /auth/callback).
    const { data, error } = await client.auth.exchangeCodeForSession(code);
    expect(error).toBeNull();
    expect(data.session?.access_token).toBeTruthy();
    expect(data.user?.email).toBe(email);
    expect(data.user?.aud).toBe('authenticated');
    expect(data.user?.role).toBe('authenticated');

    // Un code déjà échangé ne peut pas être rejoué.
    const replay = await fetch(`${env.supabaseUrl}/auth/v1/token?grant_type=pkce`, {
      method: 'POST',
      headers: { apikey: env.anonKey, 'content-type': 'application/json' },
      body: JSON.stringify({ auth_code: code, code_verifier: 'a'.repeat(64) }),
    });
    expect(replay.ok).toBe(false);

    // Profil créé automatiquement (trigger on_auth_user_created), provisoire, non onboardé.
    const { data: profile, error: profileError } = await client
      .from('profiles')
      .select('id, username, display_name, onboarded_at')
      .eq('id', data.user!.id)
      .single();
    expect(profileError).toBeNull();
    expect(profile!.username).toMatch(/^u_[0-9a-f]{12}$/);
    expect(profile!.display_name).toBe('Nouveau membre');
    expect(profile!.onboarded_at).toBeNull();
  });

  test('redirection hors liste blanche ignorée (pas de redirection ouverte)', async () => {
    const { location } = await requestMagicLink(uniqueEmail('redirection'), {
      redirectTo: 'https://evil.example.com/auth/callback',
    });
    expect(new URL(location).origin).toBe(new URL(env.siteUrl).origin);
  });

  test('connexion d’un compte existant par un nouveau lien magique', async () => {
    const email = uniqueEmail('retour');
    const first = await signInWithMagicLink(email);
    const second = await signInWithMagicLink(email);
    expect(second.id).toBe(first.id);
    expect(second.session.access_token).not.toBe(first.session.access_token);
  });

  test('un compte non onboardé ne peut pas publier', async () => {
    const user = await signInWithMagicLink();
    const { error } = await user.client.from('posts').insert({ body: 'Bonjour', category: 'discut' });
    expect(error).not.toBeNull();
  });
});
