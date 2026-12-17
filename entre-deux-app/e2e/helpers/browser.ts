// Session dans le navigateur (projets Playwright mobile/desktop).
import type { BrowserContext, Page } from '@playwright/test';
import { createServerClient } from '@supabase/ssr';
import { env } from './env';
import { latestEmail, waitForMagicLink } from './mail';
import type { TestUser } from './users';

interface JarCookie {
  name: string;
  value: string;
  options?: { path?: string; maxAge?: number; sameSite?: string | boolean; httpOnly?: boolean; secure?: boolean };
}

/**
 * Cookies de session au format exact de @supabase/ssr (sb-<ref>-auth-token,
 * base64, découpage en morceaux), produits par la bibliothèque elle-même.
 */
export async function sessionCookies(user: TestUser) {
  const jar = new Map<string, JarCookie>();
  const ssr = createServerClient(env.supabaseUrl, env.anonKey, {
    cookies: {
      getAll: () => [...jar.values()].map(({ name, value }) => ({ name, value })),
      setAll: (list) => {
        for (const c of list) jar.set(c.name, c as JarCookie);
      },
    },
  });
  const { error } = await ssr.auth.setSession({
    access_token: user.session.access_token,
    refresh_token: user.session.refresh_token,
  });
  if (error) throw new Error(`setSession : ${error.message}`);
  for (let i = 0; i < 20 && jar.size === 0; i++) await new Promise((r) => setTimeout(r, 25));
  const cookies = [...jar.values()].filter((c) => c.value);
  if (cookies.length === 0) throw new Error('aucun cookie de session produit par @supabase/ssr');
  const { hostname } = new URL(env.siteUrl);
  return cookies.map((c) => ({
    name: c.name,
    value: c.value,
    domain: hostname,
    path: c.options?.path ?? '/',
    httpOnly: false,
    secure: false,
    sameSite: 'Lax' as const,
    expires: Math.floor(Date.now() / 1000) + (c.options?.maxAge ?? 3600),
  }));
}

/** Connecte `user` dans le contexte navigateur (sans passer par l'interface). */
export async function loginInBrowser(context: BrowserContext, user: TestUser): Promise<void> {
  await context.addCookies(await sessionCookies(user));
}

/**
 * Parcours réel dans le navigateur : après que l'interface a demandé le lien
 * magique pour `email` (formulaire de connexion), ouvre le lien reçu dans `page`.
 * Le vérificateur PKCE posé par le navigateur est alors échangé par /auth/callback.
 * Passer `afterId` = (await latestEmail(email))?.id relevé AVANT la demande.
 */
export async function openMagicLink(page: Page, email: string, afterId?: string | null): Promise<void> {
  const { link } = await waitForMagicLink(email, { afterId });
  await page.goto(link);
}

export { latestEmail };
