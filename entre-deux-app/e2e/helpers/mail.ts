// Lecture des e-mails capturés par le puits SMTP local (≈ Inbucket).
import { env } from './env';

export interface CapturedEmail {
  id: string;
  from: string;
  to: string[];
  subject: string;
  date: string;
  text: string;
  html: string;
  links: string[];
  /** Liens …/auth/v1/verify?… (lien magique, confirmation, changement d'e-mail). */
  verifyLinks: string[];
}

/** Dernier e-mail reçu par l'adresse, ou null. */
export async function latestEmail(email: string): Promise<CapturedEmail | null> {
  const res = await fetch(`${env.mailApi}/messages/latest?to=${encodeURIComponent(email.toLowerCase())}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`puits SMTP : HTTP ${res.status}`);
  return (await res.json()) as CapturedEmail;
}

/**
 * Attend un e-mail pour l'adresse, plus récent que `afterId` (identifiant du
 * dernier e-mail connu avant l'action, cf. latestEmail()).
 */
export async function waitForEmail(
  email: string,
  { afterId, timeoutMs = 15_000 }: { afterId?: string | null; timeoutMs?: number } = {},
): Promise<CapturedEmail> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const mail = await latestEmail(email);
    if (mail && (afterId == null || Number(mail.id) > Number(afterId))) return mail;
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`aucun e-mail reçu par ${email} en ${timeoutMs} ms (puits SMTP : ${env.mailApi})`);
}

/** Attend l'e-mail et renvoie son lien de vérification (lien magique). */
export async function waitForMagicLink(email: string, opts: { afterId?: string | null; timeoutMs?: number } = {}) {
  const mail = await waitForEmail(email, opts);
  const link = mail.verifyLinks[0];
  if (!link) throw new Error(`e-mail sans lien de vérification : « ${mail.subject} »`);
  return { link, mail };
}

export async function clearMailbox(email?: string): Promise<void> {
  const qs = email ? `?to=${encodeURIComponent(email.toLowerCase())}` : '';
  await fetch(`${env.mailApi}/messages${qs}`, { method: 'DELETE' });
}
