// Registre des médias vérifiés (migration 8) : en base, un membre ne peut rattacher à un
// post, un message, son profil ou un groupe qu'un fichier vérifié par le serveur.
//   - apiVerifyMedia : vraie vérification par POST /api/v1/media/verify (serveur Next requis :
//     projets mobile, desktop, v1) ;
//   - registerVerifiedMedia : inscription directe par le service_role, comme le serveur APRÈS
//     lecture du contenu (projet api, sans serveur Next).
import { env } from './env';
import { serviceClient } from './supabase';
import type { TestUser } from './users';

export type MediaBucket = 'avatars' | 'post-media' | 'message-media';
export type MediaKind = 'image' | 'video';

export interface V1Response {
  status: number;
  headers: Headers;
  // Corps JSON du contrat docs/API_V1.md : { ok, data } ou { ok: false, error, message }.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  json: any;
}

/** Appel d'une route /api/v1 du serveur Next (jamais de redirection suivie). */
export async function callV1(
  route: string,
  opts: { token?: string | null; body?: unknown; rawBody?: string; method?: string; headers?: Record<string, string> } = {},
): Promise<V1Response> {
  const headers: Record<string, string> = { ...opts.headers };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  let body: string | undefined = opts.rawBody;
  if (opts.body !== undefined) {
    body = JSON.stringify(opts.body);
    headers['Content-Type'] ??= 'application/json';
  }
  const res = await fetch(`${env.siteUrl}/api/v1/${route}`, {
    method: opts.method ?? 'POST',
    headers,
    body,
    redirect: 'manual',
  });
  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { unparsed: text };
  }
  return { status: res.status, headers: res.headers, json };
}

/** Vérifie et inscrit des fichiers par l'API (comme l'appli iPhone). */
export async function apiVerifyMedia(
  user: TestUser,
  bucket: MediaBucket,
  paths: string[],
  expected: MediaKind[] = paths.map(() => 'image'),
): Promise<V1Response> {
  return callV1('media/verify', { token: user.session.access_token, body: { bucket, paths, expected } });
}

const MIME_BY_EXT: Record<string, [MediaKind, string]> = {
  jpg: ['image', 'image/jpeg'],
  jpeg: ['image', 'image/jpeg'],
  png: ['image', 'image/png'],
  webp: ['image', 'image/webp'],
  gif: ['image', 'image/gif'],
  mp4: ['video', 'video/mp4'],
  webm: ['video', 'video/webm'],
  mov: ['video', 'video/quicktime'],
};

/**
 * Inscrit au registre des fichiers DÉJÀ envoyés par `ownerId`, sans lire leur contenu (type
 * déduit de l'extension) : mêmes RPC que src/lib/media/verify.ts, réservées au service_role.
 */
export async function registerVerifiedMedia(ownerId: string, bucket: MediaBucket, paths: string[]): Promise<void> {
  const service = serviceClient();
  const begin = await service.rpc('begin_media_verification', { p_owner: ownerId, p_bucket: bucket, p_names: paths });
  if (begin.error) throw new Error(`begin_media_verification : ${begin.error.message}`);
  const rows = (begin.data ?? []) as Array<{ object_name: string; object_id: string; object_version: string | null }>;
  const items = paths.map((name) => {
    const row = rows.find((r) => r.object_name === name);
    if (!row) throw new Error(`registre : fichier absent de Storage (${name})`);
    const [kind, mime] = MIME_BY_EXT[name.split('.').pop()!.toLowerCase()] ?? ['image', 'image/png'];
    return { name, kind, mime, object_id: row.object_id, object_version: row.object_version };
  });
  const reg = await service.rpc('register_verified_media', { p_owner: ownerId, p_bucket: bucket, p_items: items });
  if (reg.error) throw new Error(`register_verified_media : ${reg.error.message}`);
}
