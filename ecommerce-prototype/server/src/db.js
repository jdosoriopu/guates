import { DatabaseSync } from "node:sqlite";

// Append-only: later tasks add columns/tables by pushing new entries, never editing old ones.
const MIGRATIONS = [
  `CREATE TABLE orders (
    id TEXT PRIMARY KEY,
    status TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    customer_name TEXT,
    customer_phone TEXT,
    customer_email TEXT,
    dane_code TEXT,
    address TEXT,
    notes TEXT,
    subtotal INTEGER NOT NULL DEFAULT 0,
    shipping INTEGER NOT NULL DEFAULT 0,
    total INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id TEXT NOT NULL REFERENCES orders(id),
    variant_id TEXT NOT NULL,
    category_key TEXT,
    name TEXT,
    grind TEXT,
    quantity INTEGER NOT NULL,
    unit_price INTEGER NOT NULL
  );
  CREATE TABLE rates (
    dane_code TEXT PRIMARY KEY,
    price INTEGER,
    covered INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  CREATE TABLE aliases (
    catalog_key TEXT PRIMARY KEY,
    content_key TEXT NOT NULL
  );
  CREATE TABLE owner (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    email TEXT NOT NULL,
    password_hash TEXT NOT NULL
  );
  CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
  );
  CREATE TABLE push_subscriptions (
    endpoint TEXT PRIMARY KEY,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE order_seq (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    last INTEGER NOT NULL
  );`,
  // Tiered rates: one row per (destination or 'default', weight ceiling).
  `DROP TABLE rates;
  CREATE TABLE rates (
    dane_code TEXT NOT NULL,
    max_g INTEGER NOT NULL,
    price INTEGER NOT NULL,
    covered INTEGER NOT NULL DEFAULT 1,
    confirmed INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (dane_code, max_g)
  );`,
  // Orders/order_items were unused placeholders; rebuilt keyed by the public order number.
  `DROP TABLE order_items;
  DROP TABLE orders;
  CREATE TABLE orders (
    no TEXT PRIMARY KEY,
    token TEXT NOT NULL,
    status TEXT NOT NULL,
    customer_name TEXT NOT NULL,
    customer_phone TEXT NOT NULL,
    customer_email TEXT NOT NULL,
    dane_code TEXT NOT NULL,
    municipio TEXT NOT NULL,
    departamento TEXT NOT NULL,
    address TEXT NOT NULL,
    notes TEXT,
    subtotal INTEGER NOT NULL,
    shipping INTEGER NOT NULL,
    total INTEGER NOT NULL,
    utm_source TEXT,
    utm_medium TEXT,
    utm_campaign TEXT,
    utm_content TEXT,
    landing TEXT,
    wompi_tx TEXT,
    pulso_sale_id TEXT,
    tracking TEXT,
    attention_reason TEXT,
    privacy_accepted_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_no TEXT NOT NULL REFERENCES orders(no),
    variant_id TEXT NOT NULL,
    category_key TEXT NOT NULL,
    category_name TEXT NOT NULL,
    variant_name TEXT NOT NULL,
    grind TEXT NOT NULL,
    qty INTEGER NOT NULL,
    unit_price INTEGER NOT NULL
  );
  CREATE INDEX order_items_order ON order_items(order_no);`,
  // When the payment receipt reached the customer's inbox; null means not sent (yet).
  `ALTER TABLE orders ADD COLUMN receipt_sent_at TEXT;`,
  `ALTER TABLE orders ADD COLUMN customer_document TEXT;`,
  `CREATE TABLE cata_sessions (
    id INTEGER PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    room_key TEXT NOT NULL,
    name TEXT NOT NULL,
    date_text TEXT,
    place_text TEXT,
    status TEXT NOT NULL,
    words TEXT NOT NULL,
    version INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE cata_coffees (
    id INTEGER PRIMARY KEY,
    session_id INTEGER NOT NULL REFERENCES cata_sessions(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    source TEXT NOT NULL,
    category_key TEXT,
    content_key TEXT,
    variant_id TEXT,
    name TEXT NOT NULL,
    process TEXT,
    guates_notes TEXT,
    state TEXT NOT NULL,
    opened_at TEXT,
    revealed_at TEXT,
    UNIQUE (session_id, position)
  );
  CREATE TABLE cata_guests (
    id INTEGER PRIMARY KEY,
    session_id INTEGER NOT NULL REFERENCES cata_sessions(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    joined_at TEXT NOT NULL
  );
  CREATE TABLE cata_answers (
    guest_id INTEGER NOT NULL REFERENCES cata_guests(id) ON DELETE CASCADE,
    coffee_id INTEGER NOT NULL REFERENCES cata_coffees(id) ON DELETE CASCADE,
    words TEXT,
    sweetness INTEGER,
    acidity INTEGER,
    body INTEGER,
    liking INTEGER,
    text TEXT,
    done INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (guest_id, coffee_id)
  );
  CREATE INDEX cata_coffees_session ON cata_coffees(session_id);
  CREATE INDEX cata_guests_session ON cata_guests(session_id);`,
  // Group pictures and done counts read answers by coffee; the primary key starts with the guest.
  `CREATE INDEX cata_answers_coffee ON cata_answers(coffee_id);`,
  `ALTER TABLE cata_coffees ADD COLUMN counted_at TEXT;`,
  `ALTER TABLE cata_sessions ADD COLUMN vocabulary TEXT NOT NULL DEFAULT 'lista';`,
  `ALTER TABLE cata_sessions ADD COLUMN format TEXT NOT NULL DEFAULT 'cafes';
  ALTER TABLE cata_sessions ADD COLUMN stage TEXT;`,
  `CREATE TABLE cata_moment_answers (
    guest_id INTEGER NOT NULL REFERENCES cata_guests(id) ON DELETE CASCADE,
    coffee_id INTEGER NOT NULL REFERENCES cata_coffees(id) ON DELETE CASCADE,
    moment TEXT NOT NULL,
    words TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (guest_id, coffee_id, moment)
  );
  CREATE INDEX cata_moment_answers_coffee ON cata_moment_answers(coffee_id);
  CREATE TABLE cata_stage_done (
    guest_id INTEGER NOT NULL REFERENCES cata_guests(id) ON DELETE CASCADE,
    stage TEXT NOT NULL,
    PRIMARY KEY (guest_id, stage)
  );`,
  // Tibio left the night: its picks join frío as a union, and anything parked on it moves to frío.
  // Every touched session moves its version first, so polls holding the old one get the new state.
  `UPDATE cata_sessions SET version = version + 1 WHERE stage = 'tibio' OR id IN (
    SELECT g.session_id FROM cata_guests g JOIN cata_moment_answers m ON m.guest_id = g.id WHERE m.moment = 'tibio'
    UNION SELECT g.session_id FROM cata_guests g JOIN cata_stage_done d ON d.guest_id = g.id WHERE d.stage = 'tibio'
  );
  INSERT INTO cata_moment_answers (guest_id, coffee_id, moment, words, updated_at)
    SELECT guest_id, coffee_id, 'frio', words, updated_at FROM cata_moment_answers WHERE moment = 'tibio'
    ON CONFLICT (guest_id, coffee_id, moment) DO UPDATE SET words = (
      SELECT json_group_array(value) FROM (
        SELECT value FROM json_each(cata_moment_answers.words) UNION SELECT value FROM json_each(excluded.words)
      )
    );
  DELETE FROM cata_moment_answers WHERE moment = 'tibio';
  DELETE FROM cata_stage_done WHERE stage = 'tibio';
  UPDATE cata_sessions SET stage = 'frio' WHERE stage = 'tibio';`,
];

// Seeds run only on empty tables so owner edits are never overwritten.
function seed(db) {
  if (!db.prepare("SELECT 1 FROM settings WHERE key = 'free_shipping_from'").get()) {
    db.prepare("INSERT INTO settings (key, value) VALUES ('free_shipping_from', '90000')").run();
  }
  if (!db.prepare("SELECT 1 FROM rates").get()) {
    const ins = db.prepare("INSERT INTO rates (dane_code, max_g, price, covered, confirmed) VALUES ('default', ?, ?, 1, 0)");
    ins.run(1000, 15000);
    ins.run(2000, 22000);
  }
}

export function openDb(path) {
  const db = new DatabaseSync(path);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
  const current = db.prepare("PRAGMA user_version").get().user_version;
  for (let v = current; v < MIGRATIONS.length; v++) {
    db.exec("BEGIN");
    try {
      db.exec(MIGRATIONS[v]);
      db.exec(`PRAGMA user_version = ${v + 1}`);
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  }
  seed(db);
  return db;
}
