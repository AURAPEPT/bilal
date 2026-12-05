import type { NextConfig } from "next";

/*
 * En-têtes de sécurité (agent BACKEND).
 *
 * CSP STATIQUE (sans nonce), posée ici sur toutes les routes. Choix assumé :
 * une CSP à nonce impose un rendu dynamique de CHAQUE page (le nonce change à chaque
 * requête), ce qui est incompatible avec le shell statique de cacheComponents / Partial
 * Prerendering et avec partialPrefetching activés ci-dessous (cf.
 * node_modules/next/dist/docs/app/guides/content-security-policy.md, « Static vs Dynamic
 * Rendering with CSP »). Contrepartie : script-src doit garder 'unsafe-inline' (scripts
 * inline de Next pour le flux RSC, script de thème du layout). Le risque XSS est contenu
 * par ailleurs : React échappe tout le contenu, aucun dangerouslySetInnerHTML sur du
 * contenu utilisateur (règle du projet), et aucune origine tierce n'est autorisée pour les
 * scripts (connect-src limité à Supabase, form-action / frame-ancestors / object-src /
 * base-uri verrouillés).
 */

const isDev = process.env.NODE_ENV === "development";

/** Origine Supabase (https://<projet>.supabase.co, ou http://127.0.0.1:54321 en local). */
function supabaseOrigin(): URL | null {
  const raw = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" || url.protocol === "http:" ? url : null;
  } catch {
    return null;
  }
}

const supabase = supabaseOrigin();
const supabaseHttp = supabase ? supabase.origin : "";
// Realtime : WebSocket sur la même origine (https → wss, http → ws).
const supabaseWs = supabase ? supabase.origin.replace(/^http/, "ws") : "";

/** Fournisseurs OAuth (redirections après soumission de formulaire : connexion sans JS). */
const OAUTH_ORIGINS = ["https://accounts.google.com", "https://appleid.apple.com"];

const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' blob: data: ${supabaseHttp}`,
  `media-src 'self' blob: ${supabaseHttp}`,
  "font-src 'self'",
  `connect-src 'self' ${supabaseHttp} ${supabaseWs}${isDev ? " ws://localhost:* ws://127.0.0.1:*" : ""}`,
  "object-src 'none'",
  "base-uri 'self'",
  `form-action 'self' ${supabaseHttp} ${OAUTH_ORIGINS.join(" ")}`,
  "frame-ancestors 'none'",
  // En local, Supabase tourne en http : ne pas forcer https hors production.
  ...(isDev || supabase?.protocol === "http:" ? [] : ["upgrade-insecure-requests"]),
]
  .map((directive) => directive.replace(/\s+/g, " ").trim())
  .join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  // Navigateurs : HTTPS obligatoire pendant 2 ans (ignoré en http://localhost).
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "X-Frame-Options", value: "DENY" },
];

const nextConfig: NextConfig = {
  /* config options here */
  // Dossier de build : `.next` par défaut. NEXT_DIST_DIR=.next/qa permet un build de test
  // séparé, sans casser un `next start` qui tourne déjà sur `.next` (docs/TESTING.md §4).
  distDir: process.env.NEXT_DIST_DIR || ".next",
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  poweredByHeader: false,
  // nodemailer (src/lib/email/send.ts) n'est pas dans la liste intégrée de Next : on le charge
  // avec le require natif de Node plutôt que de le regrouper dans le bundle serveur (modules
  // net/tls/dns ; aucun build n'a pu être lancé pour vérifier le regroupement).
  serverExternalPackages: ["nodemailer"],
  images: {
    // Seuls les avatars (bucket public) peuvent passer par next/image ; les médias privés
    // utilisent des URL signées éphémères, affichées avec <img> / <video>.
    remotePatterns: supabase
      ? [
          {
            protocol: supabase.protocol === "http:" ? "http" : "https",
            hostname: supabase.hostname,
            port: supabase.port,
            pathname: "/storage/v1/object/public/avatars/**",
          },
        ]
      : [],
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
