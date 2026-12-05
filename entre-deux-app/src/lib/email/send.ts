import 'server-only'

import { createTransport, type Transporter } from 'nodemailer'

/**
 * E-mails transactionnels en texte brut : accusé de réception d'une notice (art. 16 DSA),
 * notification de décision (art. 17 DSA), prévenance avant suppression d'un compte inactif.
 *
 * Variables d'environnement (serveur uniquement, jamais NEXT_PUBLIC_) :
 *   SMTP_HOST   hôte SMTP du prestataire ;
 *   SMTP_PORT   587 par défaut (STARTTLS exigé) ; 465 = TLS implicite ;
 *   SMTP_USER / SMTP_PASS   identifiants (les deux, ou aucun) ;
 *   SMTP_FROM   expéditeur : « adresse » ou « Nom <adresse> ».
 *
 * Garanties :
 * - TLS obligatoire (TLS implicite sur 465, STARTTLS exigé sinon, certificat vérifié, TLS 1.2
 *   minimum), sauf vers un hôte local (localhost, 127.0.0.1, ::1 : puits SMTP de la pile locale) ;
 * - texte brut uniquement, un seul destinataire ; retours à la ligne et caractères de contrôle
 *   retirés des en-têtes (pas d'injection d'en-tête) ;
 * - ne lève jamais : renvoie { ok: false, error } avec un code stable (EmailErrorCode) ;
 * - ne journalise jamais d'adresse ni de contenu : au plus un code d'erreur SMTP.
 */
export type EmailMessage = { to: string; subject: string; text: string; replyTo?: string }

/**
 * Codes renvoyés dans `error` :
 * - not_configured    : SMTP_HOST / SMTP_FROM absents ou invalides (rien n'a été tenté) ;
 * - invalid_recipient : adresse du destinataire invalide, ou refusée par le serveur SMTP ;
 * - invalid_message   : sujet ou texte vide ou trop long, replyTo invalide ;
 * - send_failed       : connexion, TLS, authentification ou délai dépassé (réessayer plus tard).
 */
export type EmailErrorCode = 'not_configured' | 'invalid_recipient' | 'invalid_message' | 'send_failed'

const MAX_ADDRESS_LENGTH = 254
const MAX_SUBJECT_LENGTH = 200
const MAX_TEXT_LENGTH = 100_000
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]'])
// Adresse « nue » : ni espace, ni virgule, ni chevron, ni guillemet (un seul destinataire).
const ADDRESS_PATTERN = /^[^@\s<>"',;:()[\]\\]+@[^@\s<>"',;:()[\]\\]+\.[^@\s<>"',;:()[\]\\]+$/

type SmtpConfig = {
  host: string
  port: number
  secure: boolean
  local: boolean
  auth: { user: string; pass: string } | undefined
  from: { name: string; address: string }
}

/** Remplace les caractères de contrôle (et séparateurs de ligne Unicode) par une espace. */
function stripControls(value: string, keepNewlines: boolean): string {
  let out = ''
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0
    const isControl = code < 0x20 || (code >= 0x7f && code <= 0x9f) || code === 0x2028 || code === 0x2029
    if (!isControl || (keepNewlines && (char === '\n' || char === '\t'))) out += char
    else out += ' '
  }
  return out
}

function headerValue(value: string): string {
  return stripControls(value, false).replace(/\s+/g, ' ').trim()
}

function parseAddress(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const address = headerValue(value)
  if (address.length === 0 || address.length > MAX_ADDRESS_LENGTH) return null
  return ADDRESS_PATTERN.test(address) ? address : null
}

/** « adresse » ou « Nom <adresse> » (SMTP_FROM). */
function parseSender(value: string): { name: string; address: string } | null {
  const raw = headerValue(value)
  const match = /^(.*)<([^<>]+)>$/.exec(raw)
  const address = parseAddress(match ? match[2] : raw)
  if (!address) return null
  const name = match ? match[1].replace(/^"|"$/g, '').trim().slice(0, 100) : ''
  return { name, address }
}

function readConfig(): SmtpConfig | null {
  const host = headerValue(process.env.SMTP_HOST ?? '').toLowerCase()
  const fromRaw = process.env.SMTP_FROM ?? ''
  if (!host || !fromRaw || /[\s/]/.test(host)) return null

  const portRaw = (process.env.SMTP_PORT ?? '').trim()
  const port = portRaw === '' ? 587 : Number(portRaw)
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null

  const user = process.env.SMTP_USER ?? ''
  const pass = process.env.SMTP_PASS ?? ''
  if ((user === '') !== (pass === '')) return null

  const from = parseSender(fromRaw)
  if (!from) return null

  return {
    host,
    port,
    secure: port === 465,
    local: LOCAL_HOSTS.has(host),
    auth: user ? { user, pass } : undefined,
    from,
  }
}

/** Vrai si SMTP_HOST, SMTP_FROM (et SMTP_PORT, SMTP_USER/SMTP_PASS s'ils sont fournis) sont valides. */
export function isEmailConfigured(): boolean {
  return readConfig() !== null
}

let cached: { key: string; transporter: Transporter } | null = null
let warnedNotConfigured = false

function getTransporter(config: SmtpConfig): Transporter {
  const key = JSON.stringify([config.host, config.port, config.auth?.user ?? '', config.auth?.pass ?? ''])
  if (cached?.key === key) return cached.transporter
  const transporter = createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    // TLS obligatoire hors local : STARTTLS exigé (échec si le serveur ne le propose pas).
    requireTLS: !config.secure && !config.local,
    tls: config.local ? undefined : { minVersion: 'TLSv1.2', rejectUnauthorized: true },
    auth: config.auth,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
    dnsTimeout: 10_000,
    logger: false,
    debug: false,
    disableFileAccess: true,
    disableUrlAccess: true,
    maxRecipients: 1,
  })
  cached = { key, transporter }
  return transporter
}

function errorDetails(error: unknown): { code: string; responseCode: number | null } {
  if (typeof error !== 'object' || error === null) return { code: 'unknown', responseCode: null }
  const { code, responseCode } = error as { code?: unknown; responseCode?: unknown }
  return {
    code: typeof code === 'string' && /^[A-Z_]{1,32}$/.test(code) ? code : 'unknown',
    responseCode: typeof responseCode === 'number' ? responseCode : null,
  }
}

/**
 * Envoie un e-mail en texte brut à UN destinataire. Ne lève jamais.
 * Exemple : `const r = await sendEmail({ to, subject, text }); if (!r.ok) …r.error…`
 */
export async function sendEmail(message: EmailMessage): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const config = readConfig()
    if (!config) {
      if (!warnedNotConfigured) {
        warnedNotConfigured = true
        console.warn('[email] SMTP non configuré (SMTP_HOST, SMTP_FROM) : aucun e-mail envoyé.')
      }
      return { ok: false, error: 'not_configured' satisfies EmailErrorCode }
    }

    const to = parseAddress(message?.to)
    if (!to) return { ok: false, error: 'invalid_recipient' satisfies EmailErrorCode }

    let replyTo: string | undefined
    if (message.replyTo !== undefined && message.replyTo !== '') {
      const parsed = parseAddress(message.replyTo)
      if (!parsed) return { ok: false, error: 'invalid_message' satisfies EmailErrorCode }
      replyTo = parsed
    }

    let subject = typeof message.subject === 'string' ? headerValue(message.subject) : ''
    if (subject.length > MAX_SUBJECT_LENGTH) subject = `${subject.slice(0, MAX_SUBJECT_LENGTH - 1)}…`
    const text =
      typeof message.text === 'string' ? stripControls(message.text.replace(/\r\n?/g, '\n'), true).trimEnd() : ''
    if (!subject || !text.trim() || text.length > MAX_TEXT_LENGTH) {
      return { ok: false, error: 'invalid_message' satisfies EmailErrorCode }
    }

    await getTransporter(config).sendMail({
      from: config.from,
      to,
      replyTo,
      subject,
      text,
      // RFC 3834 : message automatique, pas de réponse automatique en retour.
      headers: { 'Auto-Submitted': 'auto-generated' },
    })
    return { ok: true }
  } catch (error) {
    const { code, responseCode } = errorDetails(error)
    // Jamais l'adresse ni le contenu, ni error.message (le serveur peut y recopier l'adresse).
    console.error(`[email] envoi impossible (${code}${responseCode ? ` ${responseCode}` : ''})`)
    if (code === 'EENVELOPE') return { ok: false, error: 'invalid_recipient' satisfies EmailErrorCode }
    return { ok: false, error: 'send_failed' satisfies EmailErrorCode }
  }
}
