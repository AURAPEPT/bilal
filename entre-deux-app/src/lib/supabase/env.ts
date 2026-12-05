/**
 * Variables d'environnement PUBLIQUES de Supabase (isomorphe : serveur, proxy, navigateur).
 *
 * Les deux variables sont lues par leur nom littéral `process.env.NEXT_PUBLIC_…` pour que
 * Next les injecte dans le bundle navigateur. Aucune clé secrète ici : la clé service_role
 * n'est lue que dans `admin.ts` (server-only).
 */

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? ''

export type SupabaseEnv = { url: string; anonKey: string }

export const MISSING_SUPABASE_ENV_MESSAGE =
  'Supabase n’est pas configuré : renseigne NEXT_PUBLIC_SUPABASE_URL et NEXT_PUBLIC_SUPABASE_ANON_KEY ' +
  'dans .env.local (modèle : .env.example, procédure : docs/SETUP.md), puis relance le serveur.'

function isHttpUrl(value: string): boolean {
  try {
    const { protocol } = new URL(value)
    return protocol === 'https:' || protocol === 'http:'
  } catch {
    return false
  }
}

/** Configuration Supabase, ou `null` si une variable manque ou si l'URL est invalide. */
export function getSupabaseEnv(): SupabaseEnv | null {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !isHttpUrl(SUPABASE_URL)) return null
  return { url: SUPABASE_URL.replace(/\/+$/, ''), anonKey: SUPABASE_ANON_KEY }
}

/** Configuration Supabase ; lève une erreur explicite (en français) si elle manque. */
export function requireSupabaseEnv(): SupabaseEnv {
  const env = getSupabaseEnv()
  if (!env) throw new Error(MISSING_SUPABASE_ENV_MESSAGE)
  return env
}

let warned = false

/** Affiche une seule fois (par processus) l'erreur de configuration dans la console. */
export function warnMissingSupabaseEnv(): void {
  if (warned) return
  warned = true
  console.error(`[entre-deux] ${MISSING_SUPABASE_ENV_MESSAGE}`)
}

/**
 * URL publique du site (liens absolus, `redirectTo` OAuth / lien magique), sans « / » final.
 * Ordre : NEXT_PUBLIC_SITE_URL, puis l'URL de déploiement Vercel, puis http://localhost:3000.
 */
export function getSiteUrl(): string {
  const candidates = [
    process.env.NEXT_PUBLIC_SITE_URL,
    process.env.NEXT_PUBLIC_VERCEL_URL ? `https://${process.env.NEXT_PUBLIC_VERCEL_URL}` : undefined,
  ]
  for (const candidate of candidates) {
    if (candidate && isHttpUrl(candidate)) return candidate.replace(/\/+$/, '')
  }
  return 'http://localhost:3000'
}

/**
 * Options des cookies de session Supabase (fusionnées par @supabase/ssr avec ses valeurs par
 * défaut : path « / », SameSite=Lax, 400 jours). `Secure` dès que le site est servi en HTTPS,
 * pour que le jeton ne parte jamais sur une connexion en clair ; pas en local (http).
 */
export function supabaseCookieOptions(): { secure: boolean } {
  return { secure: getSiteUrl().startsWith('https://') }
}
