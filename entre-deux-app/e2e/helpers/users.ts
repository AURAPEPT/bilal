// Création d'utilisateurs connectés par le VRAI parcours : lien magique (PKCE)
// envoyé par Auth, capturé par le puits SMTP, ouvert, puis code échangé.
import { randomBytes } from 'node:crypto';
import type { Session, SupabaseClient, User } from '@supabase/supabase-js';
import { env } from './env';
import { latestEmail, waitForMagicLink } from './mail';
import { anonClient } from './supabase';

export interface TestUser {
  id: string;
  email: string;
  username: string | null;
  client: SupabaseClient;
  session: Session;
  user: User;
}

export interface MagicLinkResult {
  client: SupabaseClient;
  email: string;
  /** Lien reçu par e-mail (…/auth/v1/verify?token=pkce_…&type=…&redirect_to=…). */
  link: string;
  /** Redirection renvoyée par /verify (…/auth/callback?code=…). */
  location: string;
  code: string;
}

let seq = 0;

/** Adresse unique par test (les e-mails du puits sont filtrés par adresse). */
export function uniqueEmail(prefix = 'qa'): string {
  seq += 1;
  return `${prefix}.${Date.now().toString(36)}${seq.toString(36)}${randomBytes(3).toString('hex')}@entre-deux.test`;
}

/** Pseudo valide (^[a-z0-9_]{3,20}$) et unique. */
export function uniqueUsername(prefix = 'qa'): string {
  return `${prefix}_${randomBytes(6).toString('hex')}`.slice(0, 20);
}

/**
 * Demande un lien magique, l'ouvre comme le ferait le navigateur (sans suivre la
 * redirection) et renvoie le `code` PKCE destiné à /auth/callback, SANS l'échanger.
 */
export async function requestMagicLink(
  email: string,
  { redirectTo = `${env.siteUrl}/auth/callback`, client = anonClient() } = {},
): Promise<MagicLinkResult> {
  const before = (await latestEmail(email))?.id ?? null;
  // Auth impose un délai minimal entre deux e-mails à la même adresse
  // (GOTRUE_SMTP_MAX_FREQUENCY = 1 s dans la pile locale, comme `supabase start`).
  for (let attempt = 1; ; attempt++) {
    const { error } = await client.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: redirectTo, shouldCreateUser: true },
    });
    if (!error) break;
    if (attempt >= 5 || !/only request this after/i.test(error.message)) {
      throw new Error(`signInWithOtp : ${error.message}`);
    }
    await new Promise((r) => setTimeout(r, 1100));
  }
  const { link } = await waitForMagicLink(email, { afterId: before });
  const res = await fetch(link, { redirect: 'manual' });
  const location = res.headers.get('location');
  if (res.status !== 303 && res.status !== 302) {
    throw new Error(`lien magique : HTTP ${res.status} au lieu d'une redirection (${await res.text()})`);
  }
  if (!location) throw new Error('lien magique : pas d’en-tête Location');
  const url = new URL(location);
  const code = url.searchParams.get('code');
  if (!code) {
    throw new Error(`lien magique : pas de code PKCE dans la redirection (${location})`);
  }
  return { client, email, link, location, code };
}

/** Parcours complet : lien magique + échange du code (comme /auth/callback). */
export async function signInWithMagicLink(email = uniqueEmail()): Promise<TestUser> {
  const { client, code } = await requestMagicLink(email);
  const { data, error } = await client.auth.exchangeCodeForSession(code);
  if (error || !data.session) throw new Error(`exchangeCodeForSession : ${error?.message}`);
  return { id: data.user.id, email, username: null, client, session: data.session, user: data.user };
}

export interface OnboardingInput {
  username?: string;
  displayName?: string;
  city?: string;
}

/** Termine l'onboarding (pseudo, nom, CGU, attestation d'âge) via l'API, sous RLS. */
export async function completeOnboarding(user: TestUser, input: OnboardingInput = {}): Promise<TestUser> {
  const now = new Date().toISOString();
  const username = input.username ?? uniqueUsername();
  const { error } = await user.client
    .from('profiles')
    .update({
      username,
      display_name: input.displayName ?? `Testeur ${username.slice(-4)}`,
      city: input.city ?? null,
      terms_accepted_at: now,
      age_attested_at: now,
      onboarded_at: now,
    })
    .eq('id', user.id);
  if (error) throw new Error(`onboarding : ${error.message}`);
  return { ...user, username };
}

/**
 * Utilisateur connecté (session réelle) et, par défaut, onboardé.
 *   const alice = await createLoggedInUser();
 *   await alice.client.from('posts').insert({ … });
 */
export async function createLoggedInUser(
  opts: { email?: string; onboard?: boolean } & OnboardingInput = {},
): Promise<TestUser> {
  const user = await signInWithMagicLink(opts.email ?? uniqueEmail());
  return opts.onboard === false ? user : completeOnboarding(user, opts);
}

/** Rend deux utilisateurs amis : demande de `a`, acceptation par `b` (RPC). */
export async function makeFriends(a: TestUser, b: TestUser): Promise<string> {
  const { data, error } = await a.client
    .from('friendships')
    .insert({ addressee_id: b.id })
    .select('id')
    .single();
  if (error || !data) throw new Error(`demande d'ami : ${error?.message}`);
  const { error: e2 } = await b.client.rpc('respond_friend_request', { request: data.id, accept: true });
  if (e2) throw new Error(`acceptation : ${e2.message}`);
  return data.id as string;
}
