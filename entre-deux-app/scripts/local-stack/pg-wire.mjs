// =============================================================================
// Client PostgreSQL minimal (protocole v3, requêtes étendues avec paramètres),
// sans dépendance, pour les services Node de la pile locale.
//
// Limites assumées (pile locale uniquement) : authentification « trust » ou mot
// de passe en clair, résultats au format texte, pas de COPY ni de TLS.
// =============================================================================
import net from 'node:net';

const TYPE_PARSERS = {
  16: (v) => v === 't', // bool
  20: (v) => (Number.isSafeInteger(Number(v)) ? Number(v) : v), // int8
  21: Number, // int2
  23: Number, // int4
  700: Number, // float4
  701: Number, // float8
  114: JSON.parse, // json
  3802: JSON.parse, // jsonb
};

export class PgError extends Error {
  constructor(fields) {
    super(fields.M || 'erreur PostgreSQL');
    this.name = 'PgError';
    this.severity = fields.S;
    this.code = fields.C;
    this.detail = fields.D;
    this.hint = fields.H;
    this.where = fields.W;
  }
}

function cstr(s) {
  return Buffer.concat([Buffer.from(s, 'utf8'), Buffer.from([0])]);
}

function message(type, payload) {
  const len = Buffer.alloc(4);
  len.writeInt32BE(payload.length + 4);
  return type ? Buffer.concat([Buffer.from(type, 'ascii'), len, payload]) : Buffer.concat([len, payload]);
}

function int16(n) {
  const b = Buffer.alloc(2);
  b.writeInt16BE(n);
  return b;
}

function int32(n) {
  const b = Buffer.alloc(4);
  b.writeInt32BE(n);
  return b;
}

export class Client {
  constructor({ host = '127.0.0.1', port = 5432, user, database = 'postgres', password, applicationName = 'local-stack' }) {
    this.options = { host, port, user, database, password, applicationName };
    this.buffer = Buffer.alloc(0);
    this.queue = [];
    this.current = null;
    this.closed = false;
  }

  connect() {
    return new Promise((resolve, reject) => {
      const socket = net.createConnection({ host: this.options.host, port: this.options.port });
      this.socket = socket;
      socket.setNoDelay(true);
      this.current = { kind: 'startup', resolve, reject };
      socket.on('connect', () => {
        const params = Buffer.concat([
          int32(196608),
          cstr('user'), cstr(this.options.user),
          cstr('database'), cstr(this.options.database),
          cstr('application_name'), cstr(this.options.applicationName),
          cstr('client_encoding'), cstr('UTF8'),
          Buffer.from([0]),
        ]);
        socket.write(message(null, params));
      });
      socket.on('data', (chunk) => this.#onData(chunk));
      socket.on('error', (err) => this.#fail(err));
      socket.on('close', () => {
        this.closed = true;
        this.#fail(new Error('connexion PostgreSQL fermée'));
      });
    });
  }

  #fail(err) {
    const pending = this.current ? [this.current, ...this.queue] : [...this.queue];
    this.current = null;
    this.queue = [];
    for (const p of pending) p.reject(err);
  }

  #onData(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    while (this.buffer.length >= 5) {
      const type = String.fromCharCode(this.buffer[0]);
      const len = this.buffer.readInt32BE(1);
      if (this.buffer.length < len + 1) break;
      const payload = this.buffer.subarray(5, len + 1);
      this.buffer = this.buffer.subarray(len + 1);
      this.#handle(type, payload);
    }
  }

  #handle(type, payload) {
    const cur = this.current;
    switch (type) {
      case 'R': {
        const code = payload.readInt32BE(0);
        if (code === 0) return; // AuthenticationOk
        if (code === 3 && this.options.password != null) {
          this.socket.write(message('p', cstr(this.options.password)));
          return;
        }
        this.#fail(new Error(`méthode d'authentification PostgreSQL non prise en charge (${code})`));
        this.socket.destroy();
        return;
      }
      case 'E': {
        const fields = {};
        let i = 0;
        while (i < payload.length && payload[i] !== 0) {
          const key = String.fromCharCode(payload[i]);
          const end = payload.indexOf(0, i + 1);
          fields[key] = payload.subarray(i + 1, end).toString('utf8');
          i = end + 1;
        }
        const err = new PgError(fields);
        if (cur && cur.kind === 'startup') {
          this.current = null;
          cur.reject(err);
        } else if (cur) {
          cur.error = err;
        }
        return;
      }
      case 'T': {
        if (!cur) return;
        const n = payload.readInt16BE(0);
        let i = 2;
        const fields = [];
        for (let f = 0; f < n; f++) {
          const end = payload.indexOf(0, i);
          const name = payload.subarray(i, end).toString('utf8');
          i = end + 1;
          const typeOid = payload.readInt32BE(i + 6);
          i += 18;
          fields.push({ name, typeOid });
        }
        cur.fields = fields;
        return;
      }
      case 'D': {
        if (!cur) return;
        const n = payload.readInt16BE(0);
        let i = 2;
        const row = {};
        for (let c = 0; c < n; c++) {
          const len = payload.readInt32BE(i);
          i += 4;
          const field = cur.fields[c];
          if (len === -1) {
            row[field.name] = null;
          } else {
            const text = payload.subarray(i, i + len).toString('utf8');
            i += len;
            const parse = TYPE_PARSERS[field.typeOid];
            row[field.name] = parse ? parse(text) : text;
          }
        }
        cur.rows.push(row);
        return;
      }
      case 'C': {
        if (!cur) return;
        const tag = payload.subarray(0, payload.length - 1).toString('utf8');
        cur.command = tag.split(' ')[0];
        const last = Number(tag.split(' ').pop());
        cur.rowCount = Number.isFinite(last) ? last : null;
        return;
      }
      case 'Z': {
        if (!cur) return;
        this.current = null;
        if (cur.kind === 'startup') cur.resolve(this);
        else if (cur.error) cur.reject(cur.error);
        else cur.resolve({ rows: cur.rows, fields: cur.fields || [], command: cur.command, rowCount: cur.rowCount });
        this.#next();
        return;
      }
      default:
        // S (ParameterStatus), K (BackendKeyData), N (Notice), A (Notification),
        // 1/2/3 (Parse/Bind/Close complete), n (NoData), s, I : ignorés.
        return;
    }
  }

  #next() {
    if (this.current || this.queue.length === 0) return;
    this.current = this.queue.shift();
    this.socket.write(this.current.packet);
  }

  /** Exécute UNE instruction SQL avec des paramètres $1…$n (valeurs texte). */
  query(text, params = []) {
    if (this.closed) return Promise.reject(new Error('connexion PostgreSQL fermée'));
    const encoded = params.map((p) => {
      if (p === null || p === undefined) return null;
      if (Buffer.isBuffer(p)) return p;
      if (typeof p === 'object') return Buffer.from(JSON.stringify(p), 'utf8');
      return Buffer.from(String(p), 'utf8');
    });
    const bindParts = [cstr(''), cstr(''), int16(0), int16(encoded.length)];
    for (const value of encoded) {
      if (value === null) bindParts.push(int32(-1));
      else bindParts.push(int32(value.length), value);
    }
    bindParts.push(int16(0));
    const packet = Buffer.concat([
      message('P', Buffer.concat([cstr(''), cstr(text), int16(0)])),
      message('B', Buffer.concat(bindParts)),
      message('D', Buffer.concat([Buffer.from('P'), cstr('')])),
      message('E', Buffer.concat([cstr(''), int32(0)])),
      message('S', Buffer.alloc(0)),
    ]);
    return new Promise((resolve, reject) => {
      this.queue.push({ kind: 'query', packet, resolve, reject, rows: [] });
      this.#next();
    });
  }

  end() {
    if (this.closed) return;
    this.closed = true;
    try {
      this.socket.end(message('X', Buffer.alloc(0)));
    } catch {
      /* déjà fermé */
    }
  }
}

/** Réserve de connexions minimale : une connexion dédiée par transaction. */
export class Pool {
  constructor(options, max = 8) {
    this.options = options;
    this.max = max;
    this.idle = [];
    this.count = 0;
    this.waiters = [];
  }

  async #acquire() {
    while (this.idle.length > 0) {
      const c = this.idle.pop();
      if (!c.closed) return c;
      this.count--;
    }
    if (this.count < this.max) {
      this.count++;
      try {
        return await new Client(this.options).connect();
      } catch (err) {
        this.count--;
        throw err;
      }
    }
    return new Promise((resolve) => this.waiters.push(resolve));
  }

  #release(client, broken) {
    if (broken || client.closed) {
      client.end();
      this.count--;
      const waiter = this.waiters.shift();
      if (waiter) this.#acquire().then(waiter);
      return;
    }
    const waiter = this.waiters.shift();
    if (waiter) waiter(client);
    else this.idle.push(client);
  }

  /** Exécute fn(client) dans une transaction (BEGIN … COMMIT / ROLLBACK). */
  async transaction(fn) {
    const client = await this.#acquire();
    let broken = false;
    try {
      await client.query('begin');
      const result = await fn(client);
      await client.query('commit');
      return result;
    } catch (err) {
      try {
        await client.query('rollback');
      } catch {
        broken = true;
      }
      throw err;
    } finally {
      this.#release(client, broken);
    }
  }

  async end() {
    for (const c of this.idle) c.end();
    this.idle = [];
  }
}
