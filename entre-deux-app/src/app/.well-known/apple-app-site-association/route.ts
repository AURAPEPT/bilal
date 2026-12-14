/**
 * GET /.well-known/apple-app-site-association : liens universels de l'appli iPhone (un lien du
 * site partagé ouvre l'appli si elle est installée). Contenu et sources : ./association.ts.
 * Propriétaire : CROISSANCE.
 *
 * - Variables (serveur) : APPLE_TEAM_ID et IOS_BUNDLE_ID (.env.example). Absentes ou mal
 *   formées : 404, jamais un fichier faux.
 * - JSON, `Content-Type: application/json`, réponse directe (aucune redirection : exigence
 *   d'Apple, « with no redirects »). Le proxy (src/proxy.ts) ne protège pas ce chemin.
 * - Lecture des variables à l'exécution : `await connection()` (doc de Next 16.5,
 *   node_modules/next/dist/docs/app/guides/environment-variables.md, « Runtime Environment
 *   Variables » : « You can safely read environment variables on the server during dynamic
 *   rendering »). Sans cela, avec `cacheComponents`, la route serait prérendue au build
 *   (node_modules/next/dist/docs/app/getting-started/route-handlers.md, « With Cache Components »).
 * - Cache : public, 1 h. Une réponse dynamique de Next porte sinon `private, no-cache, no-store`
 *   (node_modules/next/dist/docs/app/guides/cdn-caching.md) ; le fichier ne contient aucune donnée personnelle.
 *   Apple le relit via son propre CDN (« Apple’s content delivery network requests the
 *   apple-app-site-association file for your domain within 24 hours »).
 */
import { connection } from 'next/server'
import { buildAssociation } from './association'

const HEADERS = {
  'Content-Type': 'application/json',
  'Cache-Control': 'public, max-age=3600',
  'X-Content-Type-Options': 'nosniff',
} as const

export async function GET(): Promise<Response> {
  await connection()
  const association = buildAssociation(process.env.APPLE_TEAM_ID, process.env.IOS_BUNDLE_ID)
  if (!association) {
    return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } })
  }
  return new Response(JSON.stringify(association), { status: 200, headers: HEADERS })
}
