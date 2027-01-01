// SQLite storage (Node's built-in node:sqlite, no native deps). One file: data/zidane-books.db
import { DatabaseSync } from "node:sqlite";
import { setupGuard } from "./guard.js";
import { setupWht } from "./wht.js";
import { setupPdc } from "./pdc.js";
import { setupLoans } from "./loans.js";
import { setupPacks } from "./packs.js";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { setupAccounts } from "./ledger.js";
import { setupRation } from "./ration.js";

// the users table's role list is a CHECK constraint: SQLite can't change one in place, so an older table is rebuilt
// (same rows and ids; foreign keys are off meanwhile so the tables pointing at users keep their rows)
function allowInternRole(db) {
  const sql = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'").get()?.sql || "";
  if (sql.includes("'intern'")) return;
  db.exec("PRAGMA foreign_keys = OFF");
  try {
    db.exec("BEGIN");
    db.exec(sql.replace(/CREATE TABLE (IF NOT EXISTS )?"?users"?/, "CREATE TABLE users_new").replace("'accounts')", "'accounts','intern')"));
    db.exec("INSERT INTO users_new SELECT * FROM users; DROP TABLE users; ALTER TABLE users_new RENAME TO users;");
    db.exec("COMMIT");
  } catch (e) { db.exec("ROLLBACK"); throw e; } finally { db.exec("PRAGMA foreign_keys = ON"); }
}

export function openDb(file = process.env.DB_FILE || "data/zidane-books.db") {
  if (file !== ":memory:") mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
  const version = db.prepare("PRAGMA user_version").get().user_version;
  const hasTables = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'users'").get();
  // schema 4 is the first one with real data in it; later versions only add tables, so SCHEMA upgrades it in place
  if (hasTables && version < 4) {
    throw new Error(`${file} was made by an older version (schema ${version}, need ${SCHEMA_VERSION}). It only holds test data: delete it and start again.`);
  }
  if (hasTables && version > SCHEMA_VERSION) throw new Error(`${file} was made by a newer version of Zidane Books (schema ${version}). Update the app first.`);
  db.exec(SCHEMA);
  db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
  allowInternRole(db);
  // tax withheld at source on a payment (income tax / sales tax), added after schema 5
  const payCols = db.prepare("PRAGMA table_info(payments)").all().map((c) => c.name);
  // a supplier bill's lines can each belong to a different Job (one bill for two POs' goods)
  if (!db.prepare("PRAGMA table_info(document_lines)").all().some((c) => c.name === "job_id")) db.exec("ALTER TABLE document_lines ADD COLUMN job_id INTEGER REFERENCES jobs(id)");
  if (!payCols.includes("wht_income")) db.exec("ALTER TABLE payments ADD COLUMN wht_income REAL NOT NULL DEFAULT 0; ALTER TABLE payments ADD COLUMN wht_sales REAL NOT NULL DEFAULT 0;");
  const hadCategories = db.prepare("SELECT 1 FROM settings WHERE key = 'itemCategories'").get();
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
    db.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)").run(k, JSON.stringify(v));
  }
  // Pak Supplies' letterhead as it is on Zoho (address, phone, green logo); empty fields only, what was typed stays
  {
    const r = db.prepare("SELECT value FROM settings WHERE key = 'companies'").get();
    const cos = r ? JSON.parse(r.value) : {}, pak = cos.pak || {};
    // once only: "logo" is never set until then (Remove in Settings leaves it as "")
    // Zoho's own logo file (500×500, the logo in a thin strip) uploaded as it is: use the same logo with the border cut away
    const ZOHO_LOGO = "3446c7b59e68b7c83e4dc921a5c98236307e806f0c8b71eb9cf6e1b32143abe5";
    const logoFile = join(import.meta.dirname, "pak-logo.png");
    if (pak.logo && existsSync(logoFile) && createHash("sha256").update(pak.logo).digest("hex") === ZOHO_LOGO) {
      cos.pak = { ...pak, logo: `data:image/png;base64,${readFileSync(logoFile).toString("base64")}` };
      db.prepare("UPDATE settings SET value = ? WHERE key = 'companies'").run(JSON.stringify(cos));
    }
    if (pak.logo === undefined) {
      const logo = existsSync(logoFile) ? `data:image/png;base64,${readFileSync(logoFile).toString("base64")}` : "";
      cos.pak = { ...DEFAULT_SETTINGS.companies.pak, ...Object.fromEntries(Object.entries(pak).filter(([, v]) => v)), logo };
      db.prepare("INSERT INTO settings (key, value) VALUES ('companies', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(JSON.stringify(cos));
    }
  }
  if (!hadCategories) tidyItems(db);
  setupRation(db); // ration kits, bags on Jobs and documents, packing progress
  setupGuard(db); // delete requests waiting for a director
  setupWht(db); // withholding the customer deducts, per Job line
  setupPdc(db); // post-dated cheques given to suppliers
  setupLoans(db); // bank loans and their installments
  setupPacks(db); // pack items (Sugar 2kg pack = 2 kg Sugar + a shopper) and item merging
  // the email's HTML too: an RFQ typed as a table in the email is read from it when the plain text isn't enough
  // which DCs an invoice bills (so it prints "DC: DC-00012, DC-00013" and each DC is billed once)
  if (!db.prepare("SELECT 1 FROM pragma_table_info('documents') WHERE name = 'dc_numbers'").get()) db.exec("ALTER TABLE documents ADD COLUMN dc_numbers TEXT");
  if (!db.prepare("SELECT 1 FROM pragma_table_info('inbox_messages') WHERE name = 'body_html'").get()) db.exec("ALTER TABLE inbox_messages ADD COLUMN body_html TEXT");
  if (!db.prepare("SELECT 1 FROM pragma_table_info('items') WHERE name = 'notes'").get()) db.exec("ALTER TABLE items ADD COLUMN notes TEXT");
  // sales tax registration number of a customer / supplier (printed on invoices); it used to be typed into the notes
  if (!db.prepare("SELECT 1 FROM pragma_table_info('contacts') WHERE name = 'strn'").get()) {
    db.exec("ALTER TABLE contacts ADD COLUMN strn TEXT");
    for (const c of db.prepare("SELECT id, notes FROM contacts WHERE notes LIKE '%STRN%'").all()) {
      const m = c.notes.match(/STRN\s*[:#-]?\s*([0-9][0-9-]{5,})/i);
      if (m) db.prepare("UPDATE contacts SET strn = ?, notes = NULLIF(TRIM(TRIM(TRIM(REPLACE(notes, ?, '')), '|')), '') WHERE id = ?").run(m[1], m[0], c.id);
    }
  }
  // credit days on an invoice / bill: an invoice's due date counts from the day it's submitted to the customer
  if (!db.prepare("SELECT 1 FROM pragma_table_info('documents') WHERE name = 'credit_days'").get()) {
    db.exec("ALTER TABLE documents ADD COLUMN credit_days INTEGER");
    // once: existing due dates stay as they are; their days are read back from them (from the submission when there is one)
    db.exec(`UPDATE documents SET credit_days = MAX(0, CAST(julianday(due_date) - julianday(CASE WHEN kind = 'invoice' AND submitted_date IS NOT NULL THEN submitted_date ELSE date END) AS INTEGER))
      WHERE kind IN ('invoice','bill') AND due_date IS NOT NULL`);
  }
  // cost per unit of a Job line taken from our own stock, fixed when it is marked "from stock" (editable on the Job)
  // freight the customer pays us (on their PO): billed on the Job's invoice as its delivery charge
  // the payment terms written on the customer's PO (e.g. Immediate for grocery), used for that Job's invoices
  if (!db.prepare("SELECT 1 FROM pragma_table_info('jobs') WHERE name = 'payment_terms_days'").get()) db.exec("ALTER TABLE jobs ADD COLUMN payment_terms_days INTEGER");
  if (!db.prepare("SELECT 1 FROM pragma_table_info('jobs') WHERE name = 'freight_charge'").get()) db.exec("ALTER TABLE jobs ADD COLUMN freight_charge REAL NOT NULL DEFAULT 0");
  if (!db.prepare("SELECT 1 FROM pragma_table_info('job_items') WHERE name = 'stock_rate'").get()) db.exec("ALTER TABLE job_items ADD COLUMN stock_rate REAL");
  // two companies trade from these books: Zidane Corporation and Pak Supplies. A Job (and its customer paperwork) belongs to one
  if (!db.prepare("SELECT 1 FROM pragma_table_info('jobs') WHERE name = 'company'").get()) db.exec("ALTER TABLE jobs ADD COLUMN company TEXT NOT NULL DEFAULT 'zidane'");
  if (!db.prepare("SELECT 1 FROM pragma_table_info('documents') WHERE name = 'company'").get()) db.exec("ALTER TABLE documents ADD COLUMN company TEXT NOT NULL DEFAULT 'zidane'");
  setupAccounts(db); // Chart of Accounts, and "paid through" on money records made before it
  // "delivered" only comes from a signed DC: a Job whose signed DC was removed earlier steps back
  db.prepare(`UPDATE jobs SET ops_status = CASE WHEN EXISTS (SELECT 1 FROM documents d WHERE d.job_id = jobs.id AND d.kind = 'dc' AND d.status = 'issued') THEN 'dispatched' ELSE 'material_ready' END
    WHERE closed = 0 AND ops_status = 'delivered' AND NOT EXISTS (SELECT 1 FROM documents d WHERE d.job_id = jobs.id AND d.kind = 'dc' AND d.status = 'signed')`).run();
  // the company now trades as Zidane Corporation: every document, PDF and email takes the new name (only if it was never changed by hand)
  const co = db.prepare("SELECT value FROM settings WHERE key = 'company'").get();
  if (co) { const v = JSON.parse(co.value); if (v.name === "Zidane Wholesale Solutions") db.prepare("UPDATE settings SET value = ? WHERE key = 'company'").run(JSON.stringify({ ...v, name: "Zidane Corporation" })); }
  db.prepare(`UPDATE settings SET value = '"Thank you for your business."' WHERE key = 'invoiceFooter' AND value = '"Thank you for your business. Groceries for business."'`).run();
  // "not available" was dropped: whatever was marked so is still to buy
  db.prepare("UPDATE job_items SET procurement_status = 'to_buy' WHERE procurement_status = 'not_available'").run();
  return db;
}

// Once, when item categories arrive: every item gets a category (categories already typed on items are kept
// and added to the list), and customers' own item codes that an earlier version saved as our SKU are removed.
function tidyItems(db) {
  const list = JSON.parse(db.prepare("SELECT value FROM settings WHERE key = 'itemCategories'").get().value);
  const lower = new Map(list.map((c) => [c.toLowerCase(), c]));
  for (const { category } of db.prepare("SELECT DISTINCT TRIM(category) AS category FROM items WHERE TRIM(IFNULL(category, '')) <> ''").all()) {
    if (lower.has(category.toLowerCase())) db.prepare("UPDATE items SET category = ? WHERE TRIM(category) = ?").run(lower.get(category.toLowerCase()), category);
    else { list.push(category); lower.set(category.toLowerCase(), category); }
  }
  db.prepare("UPDATE settings SET value = ? WHERE key = 'itemCategories'").run(JSON.stringify(list));
  db.prepare("UPDATE items SET category = 'General' WHERE TRIM(IFNULL(category, '')) = ''").run();
  const codes = new Set(db.prepare("SELECT code FROM item_aliases WHERE code IS NOT NULL").all().map((r) => r.code));
  for (const { extraction } of db.prepare("SELECT extraction FROM inbox_messages WHERE extraction IS NOT NULL").all()) {
    try { for (const l of JSON.parse(extraction).lines || []) if (l.code) codes.add(l.code); } catch { /* not ours to fix */ }
  }
  for (const c of codes) db.prepare("UPDATE items SET sku = NULL WHERE sku = ?").run(c);
  db.prepare("UPDATE item_aliases SET code = NULL").run();
}

// run fn inside a transaction; rolls back on throw
// one transaction; a tx inside another becomes a savepoint, so a step that is itself a transaction
// (recording a payment) can be part of a bigger one (clearing a cheque) and still all-or-nothing
const depth = new WeakMap();
export function tx(db, fn) {
  const d = depth.get(db) || 0;
  const sp = `sp${d}`;
  db.exec(d ? `SAVEPOINT ${sp}` : "BEGIN");
  depth.set(db, d + 1);
  try {
    const r = fn();
    db.exec(d ? `RELEASE ${sp}` : "COMMIT");
    return r;
  } catch (e) {
    db.exec(d ? `ROLLBACK TO ${sp}; RELEASE ${sp}` : "ROLLBACK");
    throw e;
  } finally {
    depth.set(db, d);
  }
}

export const DEFAULT_SETTINGS = {
  company: {
    name: "Zidane Corporation",
    address: "B-55, Sector 31-D, PNT Society, Korangi, Karachi",
    phone: "021 111 ZIDANE (943263)",
    email: "sales@zidane.com.pk",
    website: "zidane.com.pk",
    ntn: "",
    strn: "",
  },
  // the other company: its letterhead on its quotes, DCs, invoices and credit notes (numbers stay in Zidane's one series;
  // Zidane's own details stay in "company")
  companies: {
    pak: {
      name: "Pak Supplies",
      address: "B-55, Sector 31-D Korangi, Karachi",
      phone: "0339-2639315",
      email: "",
      website: "",
      ntn: "067975-7",
      strn: "",
      color: "#007A3F",
    },
  },
  currency: "PKR",
  taxes: [{ name: "GST", rate: 18 }, { name: "Reduced GST", rate: 10 }, { name: "Exempt", rate: 0 }],
  prefixes: { quote: "QT-", invoice: "INV-", po: "PO-", bill: "BILL-", dc: "DC-", job: "JOB-", receipt: "RCPT-", payment: "PMT-", credit_note: "CN-", vendor_credit: "VC-", refund: "RF-", pdc: "PDC-" },
  nextNumbers: { quote: 1, invoice: 1, po: 1, bill: 1, dc: 1, job: 1, receipt: 1, payment: 1, credit_note: 1, vendor_credit: 1, refund: 1, pdc: 1 },
  paymentTermsDays: 15,
  // every item sits in one of these (Items page opens by category)
  // a PO we're sure about (known customer, PO #, every item matched) becomes a Job without anyone touching it
  autoJobFromPo: true,
  itemCategories: ["General", "Mechanical", "Electrical", "Furniture", "Furniture & Fittings", "Stationery", "House Keeping", "Grocery", "Service"],
  jobExpenseCategories: ["Freight", "Loading / Unloading", "Packing", "Labour", "Vehicle", "Market expense", "Other direct cost"],
  expenseCategories: ["Rent", "Salaries", "Fuel & Transport", "Utilities", "Packaging", "Loading & Labour", "Office", "Marketing", "Bank Charges", "Other"],
  invoiceFooter: "Thank you for your business.",
  // printed on every purchase order (old and new): where the supplier delivers, who receives, what to bring
  poDeliveryNote: "Deliver to: Zidane Corporation Store, Plot # C-95, Sector 31-D, Korangi P&T Society, Shan Circle, 1st Floor, Korangi, Karachi\nContact person: Sajid (Store office), +92 308 6317409\nPlease bring 3 copies of your bill / delivery challan with the goods.",
  salesTargetMonthly: 0,
  expenseBudgets: {},
  lowMarginPct: 8,
  dcSignDays: 3,
  apiKeysEnabled: false,
  apiKeyMoney: true, // director's switch: keys may also record and correct payments, transfers, journals and expenses (Hassan's choice)
  apiKeyCreate: false, // director's switch: keys may also create items, categories, customers and Jobs
};

export const SCHEMA_VERSION = 5;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL, role TEXT NOT NULL CHECK (role IN ('director','sales','operations','purchaser','accounts','intern')),
  active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS contacts (
  id INTEGER PRIMARY KEY, type TEXT NOT NULL CHECK (type IN ('customer','supplier')), name TEXT NOT NULL,
  company TEXT, phone TEXT, email TEXT, address TEXT, ntn TEXT, opening_balance REAL NOT NULL DEFAULT 0,
  payment_terms_days INTEGER, credit_limit REAL,
  notes TEXT, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS items (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, sku TEXT, unit TEXT NOT NULL DEFAULT 'pcs', category TEXT,
  purchase_rate REAL NOT NULL DEFAULT 0, sale_rate REAL NOT NULL DEFAULT 0, tax_rate REAL NOT NULL DEFAULT 0,
  stock_qty REAL NOT NULL DEFAULT 0, reorder_level REAL NOT NULL DEFAULT 0, track_stock INTEGER NOT NULL DEFAULT 1,
  notes TEXT, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS jobs (
  id INTEGER PRIMARY KEY, number TEXT NOT NULL UNIQUE, customer_id INTEGER NOT NULL REFERENCES contacts(id),
  quote_id INTEGER, customer_po_number TEXT, customer_po_date TEXT, order_source TEXT NOT NULL DEFAULT 'call',
  required_date TEXT, delivery_location TEXT, priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high','urgent')),
  fulfilment_type TEXT NOT NULL DEFAULT 'stock' CHECK (fulfilment_type IN ('stock','direct')), instructions TEXT,
  ops_status TEXT NOT NULL DEFAULT 'new', closed INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS job_items (
  id INTEGER PRIMARY KEY, job_id INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE, item_id INTEGER REFERENCES items(id),
  description TEXT, qty REAL NOT NULL, sale_rate REAL NOT NULL DEFAULT 0, tax_rate REAL NOT NULL DEFAULT 0,
  procurement_status TEXT NOT NULL DEFAULT 'to_buy' CHECK (procurement_status IN ('to_buy','partial','bought','not_available','from_stock'))
);
CREATE TABLE IF NOT EXISTS documents (
  id INTEGER PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('quote','invoice','po','bill','dc','credit_note','vendor_credit')), number TEXT NOT NULL,
  contact_id INTEGER NOT NULL REFERENCES contacts(id), date TEXT NOT NULL, due_date TEXT,
  status TEXT NOT NULL, notes TEXT, terms TEXT, reference TEXT,
  subtotal REAL NOT NULL DEFAULT 0, discount_total REAL NOT NULL DEFAULT 0, tax_total REAL NOT NULL DEFAULT 0, total REAL NOT NULL DEFAULT 0,
  doc_discount REAL NOT NULL DEFAULT 0, charges REAL NOT NULL DEFAULT 0, charges_label TEXT, adjustment REAL NOT NULL DEFAULT 0,
  return_stock INTEGER NOT NULL DEFAULT 1,
  source_id INTEGER REFERENCES documents(id), job_id INTEGER REFERENCES jobs(id),
  submitted_date TEXT, verified_by INTEGER REFERENCES users(id), verified_at TEXT,
  signed_at TEXT, signed_by_name TEXT, created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE (kind, number)
);
CREATE TABLE IF NOT EXISTS document_lines (
  id INTEGER PRIMARY KEY, document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  item_id INTEGER REFERENCES items(id), description TEXT, qty REAL NOT NULL, rate REAL NOT NULL,
  discount_pct REAL NOT NULL DEFAULT 0, tax_rate REAL NOT NULL DEFAULT 0, cost_rate REAL NOT NULL DEFAULT 0, amount REAL NOT NULL,
  job_id INTEGER REFERENCES jobs(id)
);
-- A payment (customer receipt or supplier payment) can be split across several invoices/bills through allocations.
-- Whatever isn't allocated is the contact's advance / unused credit, applied to documents later.
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY, number TEXT NOT NULL UNIQUE, direction TEXT NOT NULL CHECK (direction IN ('in','out')),
  contact_id INTEGER NOT NULL REFERENCES contacts(id),
  date TEXT NOT NULL, amount REAL NOT NULL CHECK (amount > 0), mode TEXT NOT NULL DEFAULT 'cash', reference TEXT, notes TEXT,
  created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL DEFAULT (datetime('now')),
  wht_income REAL NOT NULL DEFAULT 0, wht_sales REAL NOT NULL DEFAULT 0
);
-- Money applied to an invoice/bill comes from a payment or from a credit note / vendor credit (credit_id).
CREATE TABLE IF NOT EXISTS payment_allocations (
  id INTEGER PRIMARY KEY, payment_id INTEGER REFERENCES payments(id) ON DELETE CASCADE,
  credit_id INTEGER REFERENCES documents(id) ON DELETE CASCADE,
  document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE, amount REAL NOT NULL CHECK (amount > 0),
  date TEXT NOT NULL, created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK ((payment_id IS NULL) != (credit_id IS NULL))
);
-- Money given back: an unused advance (payment) or an unused credit note / vendor credit
CREATE TABLE IF NOT EXISTS refunds (
  id INTEGER PRIMARY KEY, number TEXT NOT NULL UNIQUE, contact_id INTEGER NOT NULL REFERENCES contacts(id),
  payment_id INTEGER REFERENCES payments(id) ON DELETE CASCADE, credit_id INTEGER REFERENCES documents(id) ON DELETE CASCADE,
  date TEXT NOT NULL, amount REAL NOT NULL CHECK (amount > 0), mode TEXT NOT NULL DEFAULT 'bank', reference TEXT, notes TEXT,
  created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK ((payment_id IS NULL) != (credit_id IS NULL))
);
-- Evidence files (signed DC, customer PO, supplier bill photo, payment proof) attached to any record
CREATE TABLE IF NOT EXISTS attachments (
  id INTEGER PRIMARY KEY, entity TEXT NOT NULL CHECK (entity IN ('document','job','payment','expense','contact')), entity_id INTEGER NOT NULL,
  filename TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL, path TEXT NOT NULL, label TEXT,
  uploaded_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS expenses (
  id INTEGER PRIMARY KEY, date TEXT NOT NULL, category TEXT NOT NULL, amount REAL NOT NULL CHECK (amount > 0),
  paid_through TEXT NOT NULL DEFAULT 'cash', contact_id INTEGER REFERENCES contacts(id), job_id INTEGER REFERENCES jobs(id), reference TEXT, notes TEXT,
  created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS stock_moves (
  id INTEGER PRIMARY KEY, item_id INTEGER NOT NULL REFERENCES items(id), qty REAL NOT NULL, reason TEXT NOT NULL,
  document_id INTEGER REFERENCES documents(id) ON DELETE CASCADE, date TEXT NOT NULL DEFAULT (date('now'))
);
CREATE TABLE IF NOT EXISTS activity (
  id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users(id), action TEXT NOT NULL, entity TEXT NOT NULL,
  entity_id INTEGER, summary TEXT, at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- v5: a conversation on any record (ask a question, @mention someone) and each user's notification inbox
CREATE TABLE IF NOT EXISTS comments (
  id INTEGER PRIMARY KEY, entity TEXT NOT NULL CHECK (entity IN ('document','job','payment','expense','contact','item')), entity_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users(id), body TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, kind TEXT NOT NULL,
  title TEXT NOT NULL, body TEXT, link TEXT, actor_id INTEGER REFERENCES users(id),
  read_at TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- v5: orders inbox. Emails (or a pasted message / uploaded photo) that AI reads into a draft quote, Job or supplier bill
CREATE TABLE IF NOT EXISTS inbox_messages (
  id INTEGER PRIMARY KEY, source TEXT NOT NULL CHECK (source IN ('email','upload','paste','telegram','api')), message_id TEXT UNIQUE,
  from_addr TEXT, subject TEXT, body_text TEXT, received_at TEXT NOT NULL DEFAULT (datetime('now')),
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','reading','ready','done','ignored','error')),
  doc_type TEXT, extraction TEXT, error TEXT, result_kind TEXT, result_id INTEGER,
  created_by INTEGER REFERENCES users(id), handled_by INTEGER REFERENCES users(id), handled_at TEXT
);
CREATE TABLE IF NOT EXISTS inbox_files (
  id INTEGER PRIMARY KEY, inbox_id INTEGER NOT NULL REFERENCES inbox_messages(id) ON DELETE CASCADE,
  filename TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL, path TEXT NOT NULL
);
-- v5: emails sent to customers/suppliers from the app
CREATE TABLE IF NOT EXISTS email_log (
  id INTEGER PRIMARY KEY, to_addr TEXT NOT NULL, subject TEXT NOT NULL, document_ids TEXT, status TEXT NOT NULL, error TEXT,
  sent_by INTEGER REFERENCES users(id), sent_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- v5: a user's Telegram chat for alerts, and personal API keys (for an assistant bot such as OpenClaw; off until a director enables it)
CREATE TABLE IF NOT EXISTS user_telegram (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, chat_id TEXT, link_code TEXT UNIQUE, linked_at TEXT
);
CREATE TABLE IF NOT EXISTS api_keys (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL,
  prefix TEXT NOT NULL, key_hash TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL DEFAULT (datetime('now')), last_used_at TEXT, revoked_at TEXT
);
-- v5: devices that get push alerts from the installed app
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL, auth TEXT NOT NULL, user_agent TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), last_ok_at TEXT
);
-- what a customer/supplier calls an item (their code or name) → our item; learned when a person confirms a draft
CREATE TABLE IF NOT EXISTS item_aliases (
  id INTEGER PRIMARY KEY, contact_id INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE, code TEXT, name_norm TEXT NOT NULL,
  item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE, created_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE (contact_id, name_norm)
);
CREATE INDEX IF NOT EXISTS idx_alias_code ON item_aliases(contact_id, code);
CREATE INDEX IF NOT EXISTS idx_inbox_status ON inbox_messages(status, received_at);
CREATE INDEX IF NOT EXISTS idx_comments ON comments(entity, entity_id);
CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, read_at);
CREATE INDEX IF NOT EXISTS idx_docs_kind ON documents(kind, date);
CREATE INDEX IF NOT EXISTS idx_lines_doc ON document_lines(document_id);
CREATE INDEX IF NOT EXISTS idx_alloc_doc ON payment_allocations(document_id);
CREATE INDEX IF NOT EXISTS idx_alloc_pay ON payment_allocations(payment_id);
CREATE INDEX IF NOT EXISTS idx_alloc_credit ON payment_allocations(credit_id);
CREATE INDEX IF NOT EXISTS idx_attach ON attachments(entity, entity_id);
CREATE INDEX IF NOT EXISTS idx_pay_contact ON payments(contact_id);
CREATE INDEX IF NOT EXISTS idx_docs_job ON documents(job_id);
CREATE INDEX IF NOT EXISTS idx_job_items ON job_items(job_id);
-- a record's own activity (Jobs list: when it closed; Recent activity on every page). Without it each Job read the whole log
CREATE INDEX IF NOT EXISTS idx_activity_entity ON activity(entity, entity_id);
-- lines a bill / PO / credit assigns to a Job other than its own
CREATE INDEX IF NOT EXISTS idx_lines_job ON document_lines(job_id);
`;
