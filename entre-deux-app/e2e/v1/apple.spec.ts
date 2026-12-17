// Révocation « Se connecter avec Apple » (src/lib/account/apple-jwt.ts), sans réseau externe :
// secret client ES256 vérifié avec la clé publique, échanges contre un faux appleid.apple.com
// local (127.0.0.1). Rien n'est envoyé à Apple.
import { generateKeyPairSync, verify } from 'node:crypto';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test } from '@playwright/test';
import { APPLE_ID_ORIGIN, createAppleClientSecret, revokeAppleAuthorization } from '../../src/lib/account/apple-jwt';

const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const PEM = privateKey.export({ format: 'pem', type: 'pkcs8' }).toString();
const BASE = { teamId: 'TEAM123456', keyId: 'KEY1234567', privateKey: PEM };

function decode(part: string) {
  return JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
}

/** Vérifie un secret client : en-tête, charge, signature ES256 (r||s, 64 octets). */
function checkSecret(jwt: string, clientId: string) {
  const [h, p, s] = jwt.split('.');
  expect(decode(h)).toEqual({ alg: 'ES256', kid: BASE.keyId });
  const payload = decode(p);
  expect(payload).toMatchObject({ iss: BASE.teamId, aud: APPLE_ID_ORIGIN, sub: clientId });
  const signature = Buffer.from(s, 'base64url');
  expect(signature).toHaveLength(64);
  expect(verify('sha256', Buffer.from(`${h}.${p}`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, signature)).toBe(true);
  return payload as { iat: number; exp: number };
}

function fakeIdToken(sub: string) {
  const enc = (v: object) => Buffer.from(JSON.stringify(v)).toString('base64url');
  return `${enc({ alg: 'RS256', kid: 'x' })}.${enc({ iss: APPLE_ID_ORIGIN, sub, aud: 'fr.entredeux.app' })}.sig`;
}

interface Seen {
  path: string;
  contentType: string | undefined;
  form: Record<string, string>;
}

type Handler = (path: string, form: Record<string, string>) => { status: number; body?: object };

/** Faux serveur Apple local ; `seen` garde chaque requête reçue. */
async function fakeApple(handler: Handler): Promise<{ origin: string; seen: Seen[]; server: Server }> {
  const seen: Seen[] = [];
  const server = createServer(async (req: IncomingMessage, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const form = Object.fromEntries(new URLSearchParams(raw));
    const path = req.url ?? '';
    seen.push({ path, contentType: req.headers['content-type'], form });
    const { status, body } = handler(path, form);
    res.writeHead(status, body ? { 'Content-Type': 'application/json' } : {});
    res.end(body ? JSON.stringify(body) : '');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return { origin: `http://127.0.0.1:${port}`, seen, server };
}

test.describe('secret client Apple (JWT ES256)', () => {
  test('en-tête, charge et signature valides ; durée bornée', () => {
    const now = Date.UTC(2026, 11, 6, 12, 0, 0);
    const payload = checkSecret(createAppleClientSecret(BASE, 'fr.entredeux.app', { now }), 'fr.entredeux.app');
    expect(payload.iat).toBe(now / 1000);
    expect(payload.exp - payload.iat).toBe(300);

    const short = checkSecret(createAppleClientSecret(BASE, 'a', { now, ttlSeconds: 1 }), 'a');
    expect(short.exp - short.iat).toBe(60);
    const long = checkSecret(createAppleClientSecret(BASE, 'a', { now, ttlSeconds: 10 ** 9 }), 'a');
    expect(long.exp - long.iat).toBe(15_777_000);
  });

  test('clé fournie avec des « \\n » littéraux ou en base64 seul', () => {
    const escaped = PEM.trim().replace(/\n/g, '\\n');
    checkSecret(createAppleClientSecret({ ...BASE, privateKey: escaped }, 'svc'), 'svc');
    const bare = PEM.replace(/-----[A-Z ]+-----/g, '').replace(/\s+/g, '');
    checkSecret(createAppleClientSecret({ ...BASE, privateKey: bare }, 'svc'), 'svc');
  });
});

test.describe('révocation (faux appleid.apple.com local)', () => {
  const credentials = { ...BASE, clientIds: ['fr.entredeux.app', 'fr.entredeux.web'] };

  test('code refusé par le 1er client_id, accepté par le 2e : refresh_token révoqué', async () => {
    const apple = await fakeApple((path, form) => {
      if (path === '/auth/token') {
        if (form.client_id !== 'fr.entredeux.web') return { status: 400, body: { error: 'invalid_client' } };
        return { status: 200, body: { access_token: 'at', refresh_token: 'rt', id_token: fakeIdToken('001.apple.sub') } };
      }
      return { status: 200 };
    });
    try {
      const outcome = await revokeAppleAuthorization({
        credentials,
        authorizationCode: 'c0de',
        expectedSub: '001.apple.sub',
        origin: apple.origin,
      });
      expect(outcome).toBe('revoked');
      expect(apple.seen.map((s) => `${s.path} ${s.form.client_id}`)).toEqual([
        '/auth/token fr.entredeux.app',
        '/auth/token fr.entredeux.web',
        '/auth/revoke fr.entredeux.web',
      ]);
      for (const s of apple.seen) expect(s.contentType).toBe('application/x-www-form-urlencoded');
      const [first, second, revoke] = apple.seen;
      expect(first.form).toMatchObject({ code: 'c0de', grant_type: 'authorization_code' });
      expect(first.form.redirect_uri).toBeUndefined();
      checkSecret(first.form.client_secret, 'fr.entredeux.app');
      checkSecret(second.form.client_secret, 'fr.entredeux.web');
      expect(revoke.form).toMatchObject({ token: 'rt', token_type_hint: 'refresh_token' });
      checkSecret(revoke.form.client_secret, 'fr.entredeux.web');
    } finally {
      apple.server.close();
    }
  });

  test('sans refresh_token : access_token révoqué', async () => {
    const apple = await fakeApple((path) =>
      path === '/auth/token'
        ? { status: 200, body: { access_token: 'at-only', id_token: fakeIdToken('sub-2') } }
        : { status: 200 },
    );
    try {
      const outcome = await revokeAppleAuthorization({
        credentials,
        authorizationCode: 'c',
        expectedSub: 'sub-2',
        origin: apple.origin,
      });
      expect(outcome).toBe('revoked');
      expect(apple.seen[1].form).toMatchObject({ token: 'at-only', token_type_hint: 'access_token' });
    } finally {
      apple.server.close();
    }
  });

  test('code d’un autre compte Apple : rien n’est révoqué', async () => {
    const apple = await fakeApple((path) =>
      path === '/auth/token'
        ? { status: 200, body: { access_token: 'at', refresh_token: 'rt', id_token: fakeIdToken('quelqu-un-d-autre') } }
        : { status: 200 },
    );
    try {
      const outcome = await revokeAppleAuthorization({
        credentials,
        authorizationCode: 'c',
        expectedSub: 'le-bon-sub',
        origin: apple.origin,
      });
      expect(outcome).toBe('mismatch');
      expect(apple.seen.map((s) => s.path)).toEqual(['/auth/token']);
    } finally {
      apple.server.close();
    }
  });

  test('code refusé partout, révocation refusée ou réseau coupé : « failed »', async () => {
    const refused = await fakeApple(() => ({ status: 400, body: { error: 'invalid_grant' } }));
    const revokeKo = await fakeApple((path) =>
      path === '/auth/token'
        ? { status: 200, body: { refresh_token: 'rt', id_token: fakeIdToken('s') } }
        : { status: 400, body: { error: 'invalid_request' } },
    );
    try {
      const common = { credentials, authorizationCode: 'c', expectedSub: 's' };
      expect(await revokeAppleAuthorization({ ...common, origin: refused.origin })).toBe('failed');
      expect(refused.seen).toHaveLength(2);
      expect(await revokeAppleAuthorization({ ...common, origin: revokeKo.origin })).toBe('failed');
      expect(revokeKo.seen.map((s) => s.path)).toEqual(['/auth/token', '/auth/revoke']);

      // Port fermé : erreur réseau, aucune exception propagée.
      const closed = await fakeApple(() => ({ status: 200 }));
      const origin = closed.origin;
      await new Promise((r) => closed.server.close(r));
      expect(await revokeAppleAuthorization({ ...common, origin, timeoutMs: 2000 })).toBe('failed');
    } finally {
      refused.server.close();
      revokeKo.server.close();
    }
  });
});
