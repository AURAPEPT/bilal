#!/usr/bin/env node
// =============================================================================
// Passerelle API de la pile locale (rôle de Kong dans Supabase), sans dépendance.
//
//   /auth/v1/verify, /auth/v1/callback, /auth/v1/authorize  → Auth (sans apikey :
//                                         liens d'e-mail et redirections OAuth)
//   /auth/v1/*     → Auth (GoTrue)       apikey obligatoire
//   /rest/v1/*     → PostgREST           apikey obligatoire (retirée avant transfert)
//   /storage/v1/*  → émulateur Storage   (comme Kong : pas d'apikey, le JWT suffit)
//   /realtime/v1/* → 501 : le serveur Realtime n'est pas fourni (voir docs/TESTING.md)
//   /functions/v1, /graphql/v1 → 501
//
// Clé API : en-tête `apikey` ou paramètre `?apikey=`, comparée aux clés anon et
// service_role (comme le plugin key-auth de Kong). CORS : origines autorisées
// uniquement (http://localhost:3000 par défaut), en-têtes CORS des services
// amont remplacés.
// =============================================================================
import http from 'node:http';

const PORT = Number(process.env.GATEWAY_PORT || 54321);
const HOST = process.env.GATEWAY_HOST || '127.0.0.1';
const ANON_KEY = process.env.ANON_KEY;
const SERVICE_ROLE_KEY = process.env.SERVICE_ROLE_KEY;
const ALLOWED_ORIGINS = (process.env.CORS_ORIGINS || 'http://localhost:3000,http://127.0.0.1:3000')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const UPSTREAMS = {
  auth: { host: '127.0.0.1', port: Number(process.env.AUTH_PORT || 9999) },
  rest: { host: '127.0.0.1', port: Number(process.env.REST_PORT || 3001) },
  storage: { host: '127.0.0.1', port: Number(process.env.STORAGE_PORT || 54326) },
};

if (!ANON_KEY || !SERVICE_ROLE_KEY) {
  console.error('ANON_KEY et SERVICE_ROLE_KEY sont obligatoires');
  process.exit(1);
}

const agent = new http.Agent({ keepAlive: true, maxSockets: 64 });

const HOP_BY_HOP = new Set([
  'connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'te', 'trailer', 'transfer-encoding', 'upgrade',
]);

function corsHeaders(req) {
  const origin = req.headers.origin;
  if (!origin || !ALLOWED_ORIGINS.includes(origin)) return {};
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-credentials': 'true',
    'access-control-expose-headers':
      'Content-Range, Content-Length, Content-Type, Content-Location, Location, Range-Unit, Preference-Applied, X-Supabase-Api-Version, ETag, Last-Modified',
    vary: 'Origin',
  };
}

function sendJson(req, res, status, body, extra = {}) {
  const data = Buffer.from(JSON.stringify(body));
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': data.length,
    ...corsHeaders(req),
    ...extra,
  });
  res.end(data);
}

function checkApiKey(req, url) {
  const key = req.headers.apikey || url.searchParams.get('apikey');
  if (!key) {
    return { status: 401, body: { message: 'No API key found in request', hint: 'No `apikey` request header or url param was found.' } };
  }
  if (key !== ANON_KEY && key !== SERVICE_ROLE_KEY) {
    return { status: 401, body: { message: 'Invalid API key', hint: 'Double check your Supabase `anon` or `service_role` API key.' } };
  }
  return null;
}

function resolveRoute(pathname) {
  const routes = [
    { prefix: '/auth/v1', upstream: 'auth', open: ['/verify', '/callback', '/authorize'] },
    { prefix: '/rest/v1', upstream: 'rest', stripApiKey: true },
    { prefix: '/storage/v1', upstream: 'storage', noApiKey: true },
  ];
  for (const r of routes) {
    if (pathname === r.prefix || pathname.startsWith(`${r.prefix}/`)) {
      const rest = pathname.slice(r.prefix.length) || '/';
      const open = r.noApiKey || (r.open || []).some((o) => rest === o || rest.startsWith(`${o}/`));
      return { ...r, rest, open };
    }
  }
  return null;
}

function proxy(req, res, route, url) {
  const target = UPSTREAMS[route.upstream];
  const headers = {};
  for (const [k, v] of Object.entries(req.headers)) {
    if (!HOP_BY_HOP.has(k)) headers[k] = v;
  }
  if (route.stripApiKey) delete headers.apikey;
  const clientIp = req.socket.remoteAddress?.replace(/^::ffff:/, '') || '127.0.0.1';
  headers['x-forwarded-for'] = req.headers['x-forwarded-for'] ? `${req.headers['x-forwarded-for']}, ${clientIp}` : clientIp;
  headers['x-forwarded-proto'] = 'http';
  headers['x-forwarded-prefix'] = route.prefix;
  headers.host = `${target.host}:${target.port}`;
  const search = new URLSearchParams(url.search);
  if (route.stripApiKey) search.delete('apikey');
  const qs = search.toString();

  const upstreamReq = http.request(
    {
      host: target.host,
      port: target.port,
      method: req.method,
      path: `${route.rest}${qs ? `?${qs}` : ''}`,
      headers,
      agent,
    },
    (upstreamRes) => {
      const out = {};
      for (const [k, v] of Object.entries(upstreamRes.headers)) {
        if (HOP_BY_HOP.has(k) || k.startsWith('access-control-')) continue;
        out[k] = v;
      }
      res.writeHead(upstreamRes.statusCode || 502, { ...out, ...corsHeaders(req) });
      upstreamRes.pipe(res);
    },
  );
  upstreamReq.on('error', (err) => {
    if (res.headersSent) return res.destroy(err);
    sendJson(req, res, 502, { message: `Service amont « ${route.upstream} » indisponible`, hint: err.message });
  });
  req.pipe(upstreamReq);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const pathname = url.pathname;

  if (req.method === 'OPTIONS' && req.headers['access-control-request-method']) {
    const cors = corsHeaders(req);
    res.writeHead(cors['access-control-allow-origin'] ? 204 : 403, {
      ...cors,
      'access-control-allow-methods': 'GET, HEAD, PUT, PATCH, POST, DELETE, OPTIONS',
      'access-control-allow-headers': req.headers['access-control-request-headers'] || '*',
      'access-control-max-age': '3600',
      'content-length': '0',
    });
    return res.end();
  }

  if (pathname === '/health') return sendJson(req, res, 200, { ok: true });

  if (pathname.startsWith('/realtime/v1')) {
    return sendJson(req, res, 501, {
      message: 'Realtime non disponible dans la pile locale (pas de serveur Realtime sans Docker).',
      hint: 'Voir docs/TESTING.md : le temps réel est à vérifier sur un projet Supabase (staging).',
    });
  }
  if (pathname.startsWith('/functions/v1') || pathname.startsWith('/graphql/v1')) {
    return sendJson(req, res, 501, { message: `${pathname.split('/')[1]} n'est pas fourni par la pile locale.` });
  }

  const route = resolveRoute(pathname);
  if (!route) return sendJson(req, res, 404, { message: 'no Route matched with those values' });
  if (!route.open) {
    const problem = checkApiKey(req, url);
    if (problem) {
      req.resume();
      return sendJson(req, res, problem.status, problem.body);
    }
  }
  return proxy(req, res, route, url);
});

// WebSocket (Realtime) : refusé proprement.
server.on('upgrade', (req, socket) => {
  const body = JSON.stringify({ message: 'Realtime non disponible dans la pile locale.' });
  socket.end(
    `HTTP/1.1 501 Not Implemented\r\ncontent-type: application/json\r\ncontent-length: ${Buffer.byteLength(body)}\r\nconnection: close\r\n\r\n${body}`,
  );
});

server.keepAliveTimeout = 65_000;
server.listen(PORT, HOST, () => {
  console.log(`[gateway] passerelle API sur http://${HOST}:${PORT} (CORS : ${ALLOWED_ORIGINS.join(', ')})`);
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    server.close();
    process.exit(0);
  });
}
