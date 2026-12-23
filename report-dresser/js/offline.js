// Mode hors ligne : dernière session connue (pour consulter les listes et
// saisir sur le terrain) et file d'attente des brouillons non envoyés.
// Les données restent sur l'appareil et sont effacées à la déconnexion.
import { post, put } from './api.js';
import { KEY_PREFIX } from './env.js';

const K_SESSION = KEY_PREFIX + 'session';
const K_OUTBOX = KEY_PREFIX + 'outbox';
const K_SYNCED = KEY_PREFIX + 'synced';
export const syncedId = (key) => read(K_SYNCED, {})[key] || null;

const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };

export function cacheSession(user, config) {
  if (!user || !config) return;
  write(K_SESSION, { user, config, at: Date.now() });
}
export function cachedSession() {
  const s = read(K_SESSION, null);
  // au-delà de 30 jours sans connexion, on redemande une connexion en ligne
  return s && s.user && Date.now() - s.at < 30 * 86400000 ? s : null;
}
// Listes de choix (clients, appareils) : dernière version connue, pour la saisie sans réseau
const K_LOOKUP = KEY_PREFIX + 'lookup.';
export async function lookup(name, fetcher) {
  try {
    const d = await fetcher();
    write(K_LOOKUP + name, d);
    return d;
  } catch (e) {
    const c = e.status === 0 ? read(K_LOOKUP + name, null) : null;
    if (c) return c;
    throw e;
  }
}

export function clearCache({ outbox: alsoOutbox = false } = {}) {
  localStorage.removeItem(K_SESSION);
  for (const k of Object.keys(localStorage)) if (k.startsWith(K_LOOKUP)) localStorage.removeItem(k);
  if (alsoOutbox) { localStorage.removeItem(K_OUTBOX); localStorage.removeItem(K_SYNCED); }
}

export const outbox = () => read(K_OUTBOX, []);
export const outboxItem = (key) => outbox().find((x) => x.key === key) || null;
export function queueDraft({ key, reportId, body }) {
  const list = outbox();
  const k = key || `local-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const item = {
    key: k, reportId: reportId || null, body, savedAt: new Date().toISOString(),
    label: [body.inputs?.C3, body.inputs?.C32 && 'DCVG ' + body.inputs.C32].filter(Boolean).join(' · ') || 'Brouillon sans titre',
  };
  const i = list.findIndex((x) => x.key === k);
  if (i >= 0) list[i] = item; else list.push(item);
  if (!write(K_OUTBOX, list)) throw new Error("Stockage de l'appareil plein : impossible d'enregistrer hors ligne.");
  return k;
}
export function dropDraft(key) { write(K_OUTBOX, outbox().filter((x) => x.key !== key)); }

let syncing = null;
export function syncOutbox() {
  syncing ||= (async () => {
    let ok = 0;
    const failed = [];
    for (const item of outbox()) {
      try {
        if (item.reportId) await put(`/reports/${item.reportId}`, item.body);
        else {
          const r = await post('/reports', item.body);
          // si l'éditeur est encore ouvert sur ce brouillon, il continuera sur le rapport créé
          const m = read(K_SYNCED, {}); m[item.key] = r.id; write(K_SYNCED, m);
        }
        dropDraft(item.key);
        ok++;
      } catch (e) {
        if (e.status === 0) throw e; // toujours hors ligne
        failed.push(`${item.label} : ${e.message}`);
      }
    }
    return { ok, failed };
  })().finally(() => { syncing = null; });
  return syncing;
}
