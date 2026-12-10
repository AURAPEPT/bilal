#!/usr/bin/env node
// =============================================================================
// Puits SMTP local (≈ Inbucket de `supabase start`), sans dépendance.
// Capture tous les e-mails envoyés par le serveur Auth et les expose en HTTP :
//
//   GET    /health
//   GET    /messages?to=<adresse>          liste (plus récent d'abord)
//   GET    /messages/latest?to=<adresse>   dernier e-mail reçu par l'adresse (404 sinon)
//   DELETE /messages[?to=<adresse>]        vide la boîte (ou celle d'une adresse)
//   GET    /templates/<nom>.html           gabarits d'e-mail français de Supabase Auth
//                                          (scripts/local-stack/templates, lus par GoTrue :
//                                          GOTRUE_MAILER_TEMPLATES_*, voir up.sh)
//
// Chaque message : { id, from, to[], subject, date, text, html, links[], verifyLinks[], otp }
// `verifyLinks` = liens …/auth/v1/verify?… (lien magique, confirmation, etc.).
// `otp` = code de connexion à 6 chiffres de l'e-mail (gabarits ci-dessus), ou null.
// Les messages bruts sont aussi écrits dans MAIL_DIR (débogage).
// =============================================================================
import net from 'node:net';
import http from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SMTP_PORT = Number(process.env.SMTP_PORT || 54325);
const HTTP_PORT = Number(process.env.MAIL_HTTP_PORT || 54324);
const HOST = process.env.MAIL_HOST || '127.0.0.1';
const MAIL_DIR = process.env.MAIL_DIR || '';
const MAX_MESSAGES = 2000;
const TEMPLATES_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'templates');

const messages = [];
let counter = 0;

// -----------------------------------------------------------------------------
// Décodage MIME (en-têtes, multipart, quoted-printable, base64, mots encodés)
// -----------------------------------------------------------------------------
function decodeWords(value) {
  return value.replace(/=\?([^?]+)\?([bqBQ])\?([^?]*)\?=/g, (_, charset, enc, text) => {
    const buf =
      enc.toUpperCase() === 'B'
        ? Buffer.from(text, 'base64')
        : Buffer.from(
            text.replace(/_/g, ' ').replace(/=([0-9A-Fa-f]{2})/g, (_m, h) => String.fromCharCode(parseInt(h, 16))),
            'latin1',
          );
    return buf.toString(/utf-?8/i.test(charset) ? 'utf8' : 'latin1');
  });
}

function parseHeaders(text) {
  const headers = {};
  const unfolded = text.replace(/\r?\n[ \t]+/g, ' ');
  for (const line of unfolded.split(/\r?\n/)) {
    const i = line.indexOf(':');
    if (i <= 0) continue;
    const key = line.slice(0, i).trim().toLowerCase();
    const value = decodeWords(line.slice(i + 1).trim());
    headers[key] = headers[key] ? `${headers[key]}, ${value}` : value;
  }
  return headers;
}

function splitEntity(raw) {
  const m = /\r?\n\r?\n/.exec(raw);
  if (!m) return { headers: parseHeaders(raw), body: '' };
  return { headers: parseHeaders(raw.slice(0, m.index)), body: raw.slice(m.index + m[0].length) };
}

function decodeBody(body, encoding, charset) {
  const enc = String(encoding || '').toLowerCase();
  let buf;
  if (enc === 'base64') {
    buf = Buffer.from(body.replace(/\s+/g, ''), 'base64');
  } else if (enc === 'quoted-printable') {
    const bytes = body
      .replace(/=\r?\n/g, '')
      .replace(/=([0-9A-Fa-f]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
    buf = Buffer.from(bytes, 'latin1');
  } else {
    buf = Buffer.from(body, 'latin1');
  }
  return buf.toString(/utf-?8/i.test(charset || 'utf-8') ? 'utf8' : 'latin1');
}

function collectParts(raw, out) {
  const { headers, body } = splitEntity(raw);
  const ctype = headers['content-type'] || 'text/plain';
  const boundary = /boundary="?([^";]+)"?/i.exec(ctype)?.[1];
  if (/^multipart\//i.test(ctype) && boundary) {
    const pieces = body.split(`--${boundary}`);
    for (const piece of pieces.slice(1)) {
      if (piece.startsWith('--')) break;
      collectParts(piece.replace(/^\r?\n/, ''), out);
    }
    return;
  }
  const charset = /charset="?([^";]+)"?/i.exec(ctype)?.[1];
  const text = decodeBody(body, headers['content-transfer-encoding'], charset);
  if (/^text\/html/i.test(ctype)) out.html.push(text);
  else if (/^text\/plain/i.test(ctype)) out.text.push(text);
}

function decodeEntities(s) {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function extractLinks(html, text) {
  const links = new Set();
  for (const m of html.matchAll(/href\s*=\s*["']([^"']+)["']/gi)) links.add(decodeEntities(m[1]));
  for (const m of `${html}\n${text}`.matchAll(/https?:\/\/[^\s"'<>]+/g)) links.add(decodeEntities(m[0]));
  return [...links];
}

// Code à usage unique ({{ .Token }}) : nombre isolé de 6 à 10 chiffres, hors liens.
function extractOtp(html, text) {
  const plain = `${text}\n${decodeEntities(html.replace(/<[^>]*>/g, ' '))}`.replace(/https?:\/\/[^\s"'<>]+/g, ' ');
  return /(?:^|[^\d])(\d{6,10})(?![\d])/.exec(plain)?.[1] ?? null;
}

function parseMessage(raw, envelope) {
  const { headers } = splitEntity(raw);
  const parts = { html: [], text: [] };
  collectParts(raw, parts);
  const html = parts.html.join('\n');
  const text = parts.text.join('\n');
  const links = extractLinks(html, text);
  return {
    id: String(++counter),
    from: headers.from || envelope.from,
    to: envelope.to,
    subject: headers.subject || '',
    date: new Date().toISOString(),
    text,
    html,
    links,
    verifyLinks: links.filter((l) => /\/auth\/v1\/verify\?/.test(l) || /\/verify\?token=/.test(l)),
    otp: extractOtp(html, text),
  };
}

// -----------------------------------------------------------------------------
// Serveur SMTP (sans STARTTLS ni AUTH : le serveur Auth n'en demande pas)
// -----------------------------------------------------------------------------
const smtp = net.createServer((socket) => {
  let buffer = '';
  let inData = false;
  let dataLines = [];
  let envelope = { from: '', to: [] };
  const reply = (line) => socket.write(`${line}\r\n`);
  reply('220 entre-deux-local-smtp ESMTP puits de test');

  socket.on('data', (chunk) => {
    buffer += chunk.toString('latin1');
    let idx;
    while ((idx = buffer.indexOf('\r\n')) !== -1) {
      const line = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);
      if (inData) {
        if (line === '.') {
          inData = false;
          const raw = dataLines.join('\r\n');
          dataLines = [];
          const msg = parseMessage(raw, envelope);
          messages.unshift(msg);
          if (messages.length > MAX_MESSAGES) messages.length = MAX_MESSAGES;
          if (MAIL_DIR) {
            writeFile(path.join(MAIL_DIR, `${msg.id}.eml`), Buffer.from(raw, 'latin1')).catch(() => {});
          }
          console.log(`[smtp] ${msg.to.join(', ')} — « ${msg.subject} »`);
          envelope = { from: '', to: [] };
          reply(`250 OK id=${msg.id}`);
        } else {
          dataLines.push(line.startsWith('..') ? line.slice(1) : line);
        }
        continue;
      }
      const cmd = line.slice(0, 4).toUpperCase();
      if (cmd === 'EHLO') {
        socket.write('250-entre-deux-local-smtp\r\n250-8BITMIME\r\n250-SIZE 52428800\r\n250 SMTPUTF8\r\n');
      } else if (cmd === 'HELO') {
        reply('250 entre-deux-local-smtp');
      } else if (cmd === 'MAIL') {
        envelope = { from: (/<([^>]*)>/.exec(line)?.[1] ?? '').toLowerCase(), to: [] };
        reply('250 OK');
      } else if (cmd === 'RCPT') {
        envelope.to.push((/<([^>]*)>/.exec(line)?.[1] ?? '').toLowerCase());
        reply('250 OK');
      } else if (cmd === 'DATA') {
        inData = true;
        reply('354 Fin des données par <CR><LF>.<CR><LF>');
      } else if (cmd === 'RSET') {
        envelope = { from: '', to: [] };
        reply('250 OK');
      } else if (cmd === 'NOOP') {
        reply('250 OK');
      } else if (cmd === 'QUIT') {
        reply('221 Au revoir');
        socket.end();
      } else {
        reply('502 Commande non implémentée');
      }
    }
  });
  socket.on('error', () => {});
});

// -----------------------------------------------------------------------------
// API HTTP
// -----------------------------------------------------------------------------
function send(res, status, body) {
  const data = Buffer.from(JSON.stringify(body));
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': data.length });
  res.end(data);
}

const api = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const to = url.searchParams.get('to')?.toLowerCase();
  const filtered = to ? messages.filter((m) => m.to.includes(to)) : messages;
  if (req.method === 'GET' && url.pathname === '/health') return send(res, 200, { ok: true, count: messages.length });
  const template = /^\/templates\/([a-z_]+)\.html$/.exec(url.pathname);
  if (req.method === 'GET' && template) {
    readFile(path.join(TEMPLATES_DIR, `${template[1]}.html`), 'utf8').then(
      (body) => {
        const data = Buffer.from(body);
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-length': data.length });
        res.end(data);
      },
      () => send(res, 404, { message: 'gabarit inconnu' }),
    );
    return undefined;
  }
  if (req.method === 'GET' && url.pathname === '/messages') return send(res, 200, filtered);
  if (req.method === 'GET' && url.pathname === '/messages/latest') {
    return filtered.length ? send(res, 200, filtered[0]) : send(res, 404, { message: 'aucun e-mail' });
  }
  if (req.method === 'DELETE' && url.pathname === '/messages') {
    if (to) {
      for (let i = messages.length - 1; i >= 0; i--) if (messages[i].to.includes(to)) messages.splice(i, 1);
    } else {
      messages.length = 0;
    }
    return send(res, 200, { ok: true });
  }
  return send(res, 404, { message: 'route inconnue' });
});

if (MAIL_DIR) await mkdir(MAIL_DIR, { recursive: true });
smtp.listen(SMTP_PORT, HOST, () => console.log(`[smtp] puits SMTP sur ${HOST}:${SMTP_PORT}`));
api.listen(HTTP_PORT, HOST, () => console.log(`[smtp] API HTTP sur http://${HOST}:${HTTP_PORT}`));

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    smtp.close();
    api.close();
    process.exit(0);
  });
}
