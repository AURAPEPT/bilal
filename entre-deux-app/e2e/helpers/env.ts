// Variables de la pile locale, lues dans process.env (playwright.config.ts charge
// .env.e2e, généré par `npm run stack:up`).
function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} manquant : lance « npm run stack:up » (génère .env.e2e) avant les tests.`);
  }
  return value;
}

export const env = {
  get supabaseUrl() {
    return required('NEXT_PUBLIC_SUPABASE_URL');
  },
  get anonKey() {
    return required('NEXT_PUBLIC_SUPABASE_ANON_KEY');
  },
  /** Réservé aux tests (préparation de données) : jamais côté navigateur. */
  get serviceRoleKey() {
    return required('SUPABASE_SERVICE_ROLE_KEY');
  },
  get siteUrl() {
    return process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
  },
  /** API HTTP du puits SMTP (scripts/local-stack/smtp-sink.mjs). */
  get mailApi() {
    return process.env.E2E_MAIL_API || 'http://127.0.0.1:54324';
  },
};
