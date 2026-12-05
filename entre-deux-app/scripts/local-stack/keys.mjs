#!/usr/bin/env node
// =============================================================================
// Pile locale : génère les clés API (JWT HS256 « anon » et « service_role »)
// à partir du secret partagé, puis écrit :
//   * <état>/keys.env : variables lues par les scripts de la pile ;
//   * .env.e2e        : variables de l'application Next.js (ignoré par git).
//
// Usage : node scripts/local-stack/keys.mjs --secret <s> --api-url <url>
//           --site-url <url> --keys-file <f> --app-env-file <f>
// Sans dépendance (node:crypto).
// =============================================================================
import { randomBytes } from 'node:crypto';
import { writeFileSync, mkdirSync, realpathSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { signJwt } from './jwt.mjs';

/** Mêmes revendications que les clés de démonstration de la CLI Supabase. */
export function makeKeys(secret) {
  const exp = 1983812996; // 2032-11-12 : clés stables d'un démarrage à l'autre
  return {
    anon: signJwt({ iss: 'supabase-demo', role: 'anon', exp }, secret),
    serviceRole: signJwt({ iss: 'supabase-demo', role: 'service_role', exp }, secret),
  };
}

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  if (i !== -1 && process.argv[i + 1] !== undefined) return process.argv[i + 1];
  throw new Error(`argument --${name} manquant`);
}

function optionalArg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i !== -1 && process.argv[i + 1] !== undefined ? process.argv[i + 1] : null;
}

const isMain = process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const secret = arg('secret');
  if (secret.length < 32) throw new Error('le secret JWT doit faire au moins 32 caractères');
  const apiUrl = arg('api-url');
  const siteUrl = arg('site-url');
  const keysFile = arg('keys-file');
  const appEnvFile = arg('app-env-file');
  const smtpPort = optionalArg('smtp-port');
  const { anon, serviceRole } = makeKeys(secret);

  mkdirSync(dirname(keysFile), { recursive: true });
  writeFileSync(
    keysFile,
    [`ANON_KEY=${anon}`, `SERVICE_ROLE_KEY=${serviceRole}`, ''].join('\n'),
    { mode: 0o600 },
  );

  writeFileSync(
    appEnvFile,
    [
      '# Généré par scripts/local-stack/keys.mjs (npm run stack:up) — NE PAS COMMITER.',
      '# Pile Supabase locale sans Docker : voir docs/TESTING.md.',
      '# Valeurs de DÉVELOPPEMENT uniquement (secret JWT public de la CLI Supabase).',
      `NEXT_PUBLIC_SUPABASE_URL=${apiUrl}`,
      `NEXT_PUBLIC_SUPABASE_ANON_KEY=${anon}`,
      `SUPABASE_SERVICE_ROLE_KEY=${serviceRole}`,
      `NEXT_PUBLIC_SITE_URL=${siteUrl}`,
      // E-mails vers le puits SMTP local (aucun envoi réel) et secret de la tâche quotidienne.
      ...(smtpPort
        ? ['SMTP_HOST=127.0.0.1', `SMTP_PORT=${smtpPort}`, 'SMTP_FROM="Entre-Deux <no-reply@entre-deux.test>"']
        : []),
      `CRON_SECRET=${randomBytes(32).toString('hex')}`,
      '',
    ].join('\n'),
    { mode: 0o600 },
  );
  console.log(`clés écrites dans ${keysFile} et ${appEnvFile}`);
}
