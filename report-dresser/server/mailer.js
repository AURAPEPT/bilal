// Envoi de mails (SMTP). Configuration par variables d'environnement :
//   SMTP_URL   ex. smtps://utilisateur:motdepasse@smtp.office365.com:465
//              ou smtp://utilisateur:motdepasse@smtp.office365.com:587 (STARTTLS)
//              « json » : aucun envoi réel, messages conservés en mémoire (tests)
//   MAIL_FROM  ex. "Report-dresser <report@dresser.fr>"
import nodemailer from 'nodemailer';

let transport = null;
let transportUrl = null;
export const sentForTests = [];

export function mailEnabled() { return !!process.env.SMTP_URL; }

function getTransport() {
  const url = process.env.SMTP_URL;
  if (!url) return null;
  if (transport && transportUrl === url) return transport;
  transportUrl = url;
  transport = url === 'json'
    ? nodemailer.createTransport({ jsonTransport: true })
    : nodemailer.createTransport(url, { disableFileAccess: true, disableUrlAccess: true });
  return transport;
}

const EMAIL = /^[^\s@<>()[\]\\,;:"]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,62}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,62}[A-Za-z0-9])?)+$/;
export const isEmail = (s) => typeof s === 'string' && s.length <= 254 && EMAIL.test(s);
// Liste d'adresses saisie par l'utilisateur -> tableau validé (adresses simples uniquement)
export function parseRecipients(input, max = 20) {
  const list = (Array.isArray(input) ? input : String(input || '').split(/[,;\s]+/))
    .map((s) => String(s).trim().toLowerCase()).filter(Boolean);
  const uniq = [...new Set(list)];
  const bad = uniq.filter((e) => e.length > 254 || !EMAIL.test(e));
  if (bad.length) throw new Error(`Adresse invalide : ${bad.slice(0, 3).join(', ')}`);
  if (!uniq.length) throw new Error('Indiquez au moins un destinataire.');
  if (uniq.length > max) throw new Error(`${max} destinataires au maximum.`);
  return uniq;
}

export async function sendMail({ to, subject, text, html, attachments = [], replyTo }) {
  const t = getTransport();
  if (!t) throw new Error("L'envoi de mails n'est pas configuré sur le serveur (SMTP_URL).");
  const msg = {
    from: process.env.MAIL_FROM || 'Report-dresser <no-reply@localhost>',
    to: to.join(', '), subject: String(subject).replace(/[\r\n]+/g, ' ').slice(0, 250), text, html, attachments,
    ...(replyTo ? { replyTo } : {}),
  };
  const info = await t.sendMail(msg);
  if (process.env.SMTP_URL === 'json') {
    sentForTests.push({ ...msg, attachments: attachments.map((a) => ({ filename: a.filename, size: a.content?.length })) });
    if (sentForTests.length > 50) sentForTests.shift();
  }
  return info;
}

export const escHtml = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Gabarit HTML sobre aux couleurs Dresser
export function mailLayout(title, bodyHtml) {
  return `<!doctype html><html lang="fr"><body style="margin:0;background:#f4f6fa;font-family:Arial,Helvetica,sans-serif;color:#0f172a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;background:#fff;border-radius:10px;overflow:hidden;border:1px solid #e2e8f0">
<tr><td style="background:#2d60a2;color:#fff;padding:16px 24px;font-size:17px;font-weight:bold">${escHtml(title)}</td></tr>
<tr><td style="padding:22px 24px;font-size:14px;line-height:1.55">${bodyHtml}</td></tr>
<tr><td style="padding:12px 24px;font-size:11.5px;color:#64748b;border-top:1px solid #e2e8f0">Message envoyé par Report-dresser — Dresser Utility Solutions.</td></tr>
</table></td></tr></table></body></html>`;
}
