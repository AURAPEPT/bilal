// node:sqlite (version test) : même interface synchrone (DatabaseSync, prepare,
// get/all/run, exec) au-dessus de sql.js, SQLite compilé en WebAssembly.
let SQL = null;
const initial = new Map(); // fichier -> contenu enregistré dans le navigateur
export const databases = new Map(); // fichier -> DatabaseSync ouverte
export const state = { dirty: false };

export function setEngine(sqljs) { SQL = sqljs; }
export function preload(file, bytes) { if (bytes) initial.set(file, bytes); else initial.delete(file); }

// valeurs acceptées par sql.js
const norm = (v) => {
  if (v === undefined) return null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'bigint') return Number(v);
  if (v instanceof Uint8Array && v.constructor !== Uint8Array) return new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
  return v;
};

class StatementSync {
  constructor(owner, sql) { this.owner = owner; this.sql = sql; }
  open(args) {
    const st = this.owner.db.prepare(this.sql);
    if (args.length) st.bind(args.map(norm));
    return st;
  }
  get(...args) {
    const st = this.open(args);
    try { return st.step() ? st.getAsObject() : undefined; } finally { st.free(); }
  }
  all(...args) {
    const st = this.open(args);
    const out = [];
    try { while (st.step()) out.push(st.getAsObject()); } finally { st.free(); }
    return out;
  }
  run(...args) {
    const st = this.open(args);
    try { st.step(); } finally { st.free(); }
    state.dirty = true;
    const db = this.owner.db;
    const changes = db.getRowsModified();
    const lastInsertRowid = db.exec('SELECT last_insert_rowid()')[0].values[0][0];
    return { changes, lastInsertRowid };
  }
}

export class DatabaseSync {
  constructor(file) {
    if (!SQL) throw new Error('Moteur SQLite non initialisé.');
    this.file = String(file);
    this.db = new SQL.Database(initial.get(this.file));
    databases.set(this.file, this);
  }
  exec(sql) { this.db.exec(sql); state.dirty = true; }
  prepare(sql) { return new StatementSync(this, sql); }
  close() { this.db.close(); databases.delete(this.file); }
  // contenu complet (pour l'enregistrement dans le navigateur)
  export() {
    const bytes = this.db.export();
    this.db.exec('PRAGMA foreign_keys = ON;');
    return bytes;
  }
  // recharge le contenu enregistré par un autre onglet
  replace(bytes) {
    this.db.close();
    this.db = new SQL.Database(bytes);
    this.db.exec('PRAGMA foreign_keys = ON;');
  }
}
export default { DatabaseSync };
