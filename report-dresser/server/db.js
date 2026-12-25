// Base de données SQLite (module natif node:sqlite, aucune dépendance compilée).
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export function openDb(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  migrate(db);
  return db;
}

function migrate(db) {
  const hasCol = (t, c) => db.prepare(`PRAGMA table_info(${t})`).all().some((x) => x.name === c);
  db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    full_name TEXT NOT NULL,
    code TEXT NOT NULL,              -- nom imprimé sur les rapports (ex. J.DUPONT)
    title TEXT,                      -- ex. Agent Technique d'Intervention
    phone TEXT,
    email TEXT,
    role TEXT NOT NULL CHECK (role IN ('technicien','responsable','admin')),
    active INTEGER NOT NULL DEFAULT 1,
    must_change_password INTEGER NOT NULL DEFAULT 0,
    signature TEXT,                  -- image PNG (data URL)
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    last_login TEXT
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    csrf TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    expires_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_by INTEGER
  );
  CREATE TABLE IF NOT EXISTS reports (
    id INTEGER PRIMARY KEY,
    doc_number TEXT,
    status TEXT NOT NULL DEFAULT 'brouillon' CHECK (status IN ('brouillon','valide','annule')),
    type_code TEXT,
    verif_date TEXT,
    demandeur TEXT,
    detenteur TEXT,
    site TEXT,
    departement TEXT,
    pdc TEXT,
    dcvg_serial TEXT,
    dcvg_ident TEXT,
    compteur_serial TEXT,
    sanction TEXT,
    error REAL,
    uncertainty REAL,
    version TEXT,
    inputs TEXT NOT NULL,
    computed TEXT,
    refs TEXT NOT NULL,
    extra TEXT NOT NULL DEFAULT '{}',
    technician_id INTEGER REFERENCES users(id),
    created_by INTEGER REFERENCES users(id),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    validated_by INTEGER REFERENCES users(id),
    validated_at TEXT,
    emission_date TEXT,
    signature TEXT,
    supersedes_id INTEGER REFERENCES reports(id),
    superseded_by_id INTEGER REFERENCES reports(id)
  );
  CREATE UNIQUE INDEX IF NOT EXISTS reports_doc_unique ON reports(doc_number) WHERE status = 'valide';
  CREATE INDEX IF NOT EXISTS reports_dcvg ON reports(dcvg_serial);
  CREATE INDEX IF NOT EXISTS reports_cpt ON reports(compteur_serial);
  CREATE INDEX IF NOT EXISTS reports_date ON reports(verif_date);
  CREATE TABLE IF NOT EXISTS audit (
    id INTEGER PRIMARY KEY,
    at TEXT NOT NULL DEFAULT (datetime('now')),
    user_id INTEGER,
    action TEXT NOT NULL,
    report_id INTEGER,
    details TEXT
  );
  `);
  if (!hasCol('sessions', 'last_seen')) db.exec('ALTER TABLE sessions ADD COLUMN last_seen TEXT');
  const addCol = (t, c, def) => { if (!hasCol(t, c)) db.exec(`ALTER TABLE ${t} ADD COLUMN ${c} ${def}`); };
  // double authentification (TOTP) ; sso_subject : ancienne connexion Microsoft, inutilisée
  addCol('users', 'totp_secret', 'TEXT');
  addCol('users', 'totp_enabled', 'INTEGER NOT NULL DEFAULT 0');
  addCol('users', 'totp_recovery', 'TEXT');
  addCol('users', 'totp_last_step', 'INTEGER');
  addCol('users', 'sso_subject', 'TEXT');
  addCol('sessions', 'method', "TEXT NOT NULL DEFAULT 'password'");
  db.exec(`
  CREATE TABLE IF NOT EXISTS attachments (
    id INTEGER PRIMARY KEY,
    report_id INTEGER NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    mime TEXT NOT NULL,
    size INTEGER NOT NULL,
    caption TEXT,
    data BLOB NOT NULL,
    created_by INTEGER REFERENCES users(id),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS attachments_report ON attachments(report_id);
  CREATE TABLE IF NOT EXISTS certificates (
    id INTEGER PRIMARY KEY,
    kind TEXT NOT NULL,               -- mano, baro, temp, autre
    instrument TEXT NOT NULL,         -- référence / n° de série de l'étalon
    number TEXT,                      -- n° du certificat
    lab TEXT,                         -- laboratoire
    calibrated_on TEXT NOT NULL,
    valid_until TEXT NOT NULL,
    notes TEXT,
    file_name TEXT,
    file_mime TEXT,
    file_data BLOB,
    created_by INTEGER REFERENCES users(id),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  -- codes « mot de passe oublié » envoyés par mail (seule l'empreinte est gardée)
  CREATE TABLE IF NOT EXISTS password_resets (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    code_hash TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    tries INTEGER NOT NULL DEFAULT 0,
    used INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS emails (
    id INTEGER PRIMARY KEY,
    kind TEXT NOT NULL,               -- rapport, rappel, test, mot-de-passe
    report_id INTEGER REFERENCES reports(id) ON DELETE SET NULL,
    recipients TEXT NOT NULL,
    subject TEXT NOT NULL,
    status TEXT NOT NULL,             -- envoye, erreur
    error TEXT,
    sent_by INTEGER REFERENCES users(id),
    sent_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS reminders_sent (
    key TEXT PRIMARY KEY,             -- ex. vpe|dcvg|123456|2027-01-04
    sent_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  -- tournées : arrêts importés d'un tableau d'interventions, ordre de passage (JSON)
  CREATE TABLE IF NOT EXISTS tours (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_id INTEGER NOT NULL REFERENCES users(id),
    name TEXT NOT NULL,
    data TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  `);
}

export function getSetting(db, key, fallback = null) {
  const r = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return r ? JSON.parse(r.value) : fallback;
}
export function setSetting(db, key, value, userId = null) {
  db.prepare(`INSERT INTO settings(key, value, updated_by) VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now'), updated_by = excluded.updated_by`)
    .run(key, JSON.stringify(value), userId);
}
export function audit(db, userId, action, reportId = null, details = null) {
  db.prepare('INSERT INTO audit(user_id, action, report_id, details) VALUES (?, ?, ?, ?)')
    .run(userId, action, reportId, details ? JSON.stringify(details) : null);
}

export function tx(db, fn) {
  db.exec('BEGIN');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}
