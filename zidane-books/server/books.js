// Business rules: document totals, numbering, stock effects, balances and statuses.
import { tx } from "./db.js";
import { packOf, packUnitCost, stockLines } from "./packs.js";
import { moneyAccount } from "./ledger.js";

export const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
export const today = () => new Date().toISOString().slice(0, 10);

export function getSetting(db, key) {
  const r = db.prepare("SELECT value FROM settings WHERE key = ?").get(key);
  return r ? JSON.parse(r.value) : undefined;
}
export function setSetting(db, key, value) {
  db.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, JSON.stringify(value));
}

export function log(db, userId, action, entity, entityId, summary) {
  db.prepare("INSERT INTO activity (user_id, action, entity, entity_id, summary) VALUES (?, ?, ?, ?, ?)").run(userId ?? null, action, entity, entityId ?? null, summary ?? null);
}

// line amount = qty × rate − discount; tax is on the discounted amount
export function computeLines(lines) {
  let subtotal = 0, discount = 0, tax = 0;
  const out = lines.map((l) => {
    const qty = Number(l.qty) || 0, rate = Number(l.rate) || 0, dp = Number(l.discount_pct) || 0, tr = Number(l.tax_rate) || 0;
    const gross = qty * rate;
    const disc = gross * (dp / 100);
    const amount = round2(gross - disc);
    subtotal += gross; discount += disc; tax += amount * (tr / 100);
    return { ...l, qty, rate, discount_pct: dp, tax_rate: tr, amount };
  });
  subtotal = round2(subtotal); discount = round2(discount); tax = round2(tax);
  return { lines: out, subtotal, discount_total: discount, tax_total: tax, total: round2(subtotal - discount + tax) };
}

// document-level extras on top of the lines: a flat discount (after tax), delivery/other charges, and a round-off adjustment
export function computeTotals(lines, extra = {}) {
  const c = computeLines(lines);
  const doc_discount = round2(Math.max(0, Number(extra.doc_discount) || 0));
  const charges = round2(Math.max(0, Number(extra.charges) || 0));
  const adjustment = round2(Number(extra.adjustment) || 0);
  return { ...c, doc_discount, charges, adjustment, total: round2(c.total - doc_discount + charges + adjustment) };
}

// ---- companies: Zidane Corporation (the default) and Pak Supplies share these books. A Job belongs to one; its
// quotes, DCs, invoices and credit notes carry its letterhead; numbers stay in the one series, Pak Supplies' with "PS" (INV-PS01043). Supplier paperwork stays Zidane's.
export const COMPANY_KEYS = ["zidane", "pak"];
export const COMPANY_KINDS = ["quote", "invoice", "dc", "credit_note"];
export const companyKey = (v) => (COMPANY_KEYS.includes(v) ? v : "zidane");
export function companyProfile(db, key) {
  const k = companyKey(key);
  if (k === "zidane") return { key: "zidane", ...(getSetting(db, "company") || {}) };
  const other = getSetting(db, "companies")?.[k] || {};
  return { key: k, ...other, name: other.name || "Pak Supplies" };
}
export const companyName = (db, key) => companyProfile(db, key).name;

// A Pak Supplies record keeps the one number series, with "PS" after the prefix: INV-01043 → INV-PS01043 (DC-PS…, JOB-PS…)
const PS = "PS";
export function companyNumber(db, kind, number, company) {
  const prefix = getSetting(db, "prefixes")?.[kind] || "";
  const n = String(number || "");
  if (!prefix || !n.startsWith(prefix)) return n; // a number typed by hand stays as typed
  const rest = n.slice(prefix.length), tagged = rest.toUpperCase().startsWith(PS);
  if (companyKey(company) === "pak") return tagged ? n : `${prefix}${PS}${rest}`;
  return tagged ? `${prefix}${rest.slice(PS.length)}` : n;
}

// kind is a document kind or "job"
export function nextNumber(db, kind, company = "zidane") {
  const prefixes = getSetting(db, "prefixes"), next = getSetting(db, "nextNumbers");
  const tag = companyKey(company) === "pak" && (kind === "job" || COMPANY_KINDS.includes(kind)) ? PS : "";
  let n = next[kind] || 1, number;
  do { number = `${prefixes[kind]}${tag}${String(n).padStart(5, "0")}`; n++; }
  while (kind === "job" ? db.prepare("SELECT 1 FROM jobs WHERE number = ?").get(number) : db.prepare("SELECT 1 FROM documents WHERE kind = ? AND number = ?").get(kind, number));
  setSetting(db, "nextNumbers", { ...next, [kind]: n });
  return number;
}

// Stock rules. A bill brings stock in. For Job orders the delivery challan takes it out (the invoice then
// doesn't, so nothing is counted twice); a direct sale invoice with no Job takes it out itself.
// Direct-delivery Jobs (supplier delivers straight to the customer) never touch the warehouse.
const STOCK_SIGN = { invoice: -1, bill: 1, dc: -1, credit_note: 1, vendor_credit: -1 }; // returns: goods come back / go back
function movesStock(db, doc) {
  if (!STOCK_SIGN[doc.kind]) return false;
  const job = doc.job_id ? db.prepare("SELECT fulfilment_type FROM jobs WHERE id = ?").get(doc.job_id) : null;
  if (job?.fulfilment_type === "direct") return false;
  if (doc.kind === "dc") return ["issued", "signed"].includes(doc.status);
  if (doc.kind === "credit_note" || doc.kind === "vendor_credit") return doc.status === "open" && Boolean(doc.return_stock);
  if (doc.kind === "invoice") return doc.status === "open" && !doc.job_id;
  return doc.status === "open";
}

function reverseStock(db, docId) {
  for (const m of db.prepare("SELECT item_id, qty FROM stock_moves WHERE document_id = ?").all(docId)) {
    db.prepare("UPDATE items SET stock_qty = stock_qty - ? WHERE id = ?").run(m.qty, m.item_id);
  }
  db.prepare("DELETE FROM stock_moves WHERE document_id = ?").run(docId);
}

function applyStock(db, doc, lines) {
  if (!movesStock(db, doc)) return;
  for (const l of lines) {
    if (!l.item_id) continue;
    const pack = packOf(db, l.item_id);
    // a pack moves its bulk item and its packing material, not itself
    for (const s of stockLines(db, l)) {
      const item = db.prepare("SELECT track_stock FROM items WHERE id = ?").get(s.item_id);
      if (!item?.track_stock) continue;
      const qty = round2(STOCK_SIGN[doc.kind] * s.qty * 1000) / 1000;
      db.prepare("INSERT INTO stock_moves (item_id, qty, reason, document_id, date) VALUES (?, ?, ?, ?, ?)").run(s.item_id, qty, `${doc.kind} ${doc.number}${pack ? " (packs)" : ""}`, doc.id, doc.date);
      db.prepare("UPDATE items SET stock_qty = stock_qty + ? WHERE id = ?").run(qty, s.item_id);
    }
    if (doc.kind === "bill" && !pack) db.prepare("UPDATE items SET purchase_rate = ? WHERE id = ?").run(l.rate * (1 - l.discount_pct / 100), l.item_id); // last purchase cost
  }
}

export const KIND_STATUSES = {
  quote: ["enquiry", "draft", "sent", "accepted", "declined", "converted"],
  dc: ["draft", "issued", "signed", "void"],
  credit_note: ["draft", "open", "void"],
  vendor_credit: ["draft", "open", "void"],
  invoice: ["draft", "open", "void"],
  po: ["draft", "issued", "billed", "cancelled"],
  bill: ["draft", "open", "void"],
};

// Which status may follow which. "signed" (DC), "converted" (quote → Job) and "billed" (PO → bill) are only set by
// their own actions. Going back from open/issued is allowed only while nothing is paid or applied against it.
const TRANSITIONS = {
  quote: { enquiry: ["draft", "sent", "declined"], draft: ["enquiry", "sent", "declined"], sent: ["draft", "accepted", "declined"], accepted: ["sent", "declined"], declined: ["draft"], converted: [] },
  dc: { draft: ["issued", "void"], issued: ["void"], signed: [], void: [] },
  invoice: { draft: ["open", "void"], open: ["draft", "void"], void: [] },
  bill: { draft: ["open", "void"], open: ["draft", "void"], void: [] },
  credit_note: { draft: ["open", "void"], open: ["draft", "void"], void: [] },
  vendor_credit: { draft: ["open", "void"], open: ["draft", "void"], void: [] },
  po: { draft: ["issued", "cancelled"], issued: ["draft", "cancelled"], billed: [], cancelled: ["draft"] },
};
export function checkTransition(db, doc, status, { admin = false } = {}) {
  if (status === doc.status) return;
  if (!KIND_STATUSES[doc.kind].includes(status)) throw httpError(400, `Invalid status for ${doc.kind}`);
  const ok = TRANSITIONS[doc.kind][doc.status]?.includes(status) || (admin && doc.status === "void" && status === "draft");
  if (!ok) throw httpError(400, `A ${doc.status} ${doc.kind.replace("_", " ")} can't be changed to ${status}`);
  if (doc.verified_at && !admin) throw httpError(403, "This document is verified by Accounts. Ask a director to change it.");
  if (["open", "issued"].includes(doc.status)) {
    if (paidAmount(db, doc.id) > 0) throw httpError(400, "Payments are applied to it. Unapply them first.");
    if (creditUsed(db, doc.id) > 0) throw httpError(400, "This credit has been applied or refunded. Undo that first.");
  }
}

// create or update a document with its lines (and stock effects) in one transaction
// a document's number can be set by hand (e.g. to match Zoho / a printed book): unique within its kind, and where other
// paperwork names it (a credit note's "against invoice #", an invoice's DC list) the new number follows
export function checkNumber(db, kind, number, id = 0) {
  const n = String(number || "").trim();
  if (!n) throw httpError(400, "The number can't be empty");
  if (n.length > 40) throw httpError(400, "That number is too long");
  const dup = db.prepare("SELECT 1 FROM documents WHERE kind = ? AND lower(number) = lower(?) AND id != ?").get(kind, n, id);
  if (dup) throw httpError(400, `${n} is already used by another ${kind.replace(/_/g, " ")}`);
  return n;
}
function renumber(db, userId, doc, number) {
  const n = checkNumber(db, doc.kind, number, doc.id);
  db.prepare("UPDATE documents SET number = ? WHERE id = ?").run(n, doc.id);
  db.prepare("UPDATE documents SET reference = ? WHERE reference = ? AND contact_id = ? AND id != ?").run(n, doc.number, doc.contact_id, doc.id);
  if (doc.kind === "dc") for (const inv of db.prepare("SELECT id, dc_numbers FROM documents WHERE kind = 'invoice' AND dc_numbers IS NOT NULL").all()) {
    const list = inv.dc_numbers.split(",").map((x) => x.trim());
    if (list.includes(doc.number)) db.prepare("UPDATE documents SET dc_numbers = ? WHERE id = ?").run(list.map((x) => (x === doc.number ? n : x)).join(", "), inv.id);
  }
  log(db, userId, "changed number", doc.kind, doc.id, `${doc.number} → ${n}`);
}

// A DC / invoice / quote made for a Job is for that Job's customer, and a DC carries only that Job's items, up to
// what is still to deliver. A DC that is invoiced (or a ration DC, counted in bags) keeps its customer and lines.
const lineKey = (l) => (l.item_id ? `i${Number(l.item_id)}` : `d${String(l.description || "").trim().toLowerCase()}`);
const sameLines = (a, b) => {
  const norm = (ls) => ls.filter((l) => l.item_id || l.description).map((l) => `${lineKey(l)}|${round2(Number(l.qty) || 0)}`).sort().join(";");
  return norm(a) === norm(b);
};
function dcInvoices(db, dc) {
  if (!dc.job_id) return [];
  return db.prepare("SELECT id, number, dc_numbers FROM documents WHERE job_id = ? AND kind = 'invoice' AND status IN ('open','draft')").all(dc.job_id)
    .filter((i) => (i.dc_numbers != null ? i.dc_numbers.split(",").map((x) => x.trim()).includes(dc.number) : i.id > dc.id)).map((i) => i.number);
}
// the first item a DC change / removal would leave invoiced but not delivered (null if none)
export function dcShortfall(db, dc, newLines = []) {
  const sum = (rows) => { const m = new Map(); for (const l of rows) m.set(lineKey(l), (m.get(lineKey(l)) || 0) + (Number(l.qty) || 0)); return m; };
  const other = sum(db.prepare("SELECT l.item_id, l.description, l.qty FROM document_lines l JOIN documents d ON d.id = l.document_id WHERE d.job_id = ? AND d.kind = 'dc' AND d.status IN ('issued','signed') AND d.id != ?").all(dc.job_id, dc.id));
  const billed = sum(db.prepare("SELECT l.item_id, l.description, l.qty FROM document_lines l JOIN documents d ON d.id = l.document_id WHERE d.job_id = ? AND d.kind = 'invoice' AND d.status IN ('open','draft')").all(dc.job_id));
  const before = sum(db.prepare("SELECT item_id, description, qty FROM document_lines WHERE document_id = ?").all(dc.id)), after = sum(newLines.filter((l) => l.item_id || l.description));
  for (const [k, b] of billed) {
    const was = (other.get(k) || 0) + (before.get(k) || 0), now = (other.get(k) || 0) + (after.get(k) || 0);
    if (b > now + 0.001 && b <= was + 0.001) {
      const l = [...db.prepare("SELECT l.item_id, l.description, COALESCE(i.name, l.description) AS name FROM document_lines l LEFT JOIN items i ON i.id = l.item_id WHERE l.document_id = ?").all(dc.id)].find((x) => lineKey(x) === k);
      return l?.name || "An item";
    }
  }
  return null;
}

function checkJobDocument(db, kind, input, existing, jobId) {
  const job = jobId ? db.prepare("SELECT id, number, customer_id, bags FROM jobs WHERE id = ?").get(jobId) : null;
  if (job && ["quote", "invoice", "dc", "credit_note"].includes(kind) && Number(input.contact_id) !== job.customer_id) {
    const name = db.prepare("SELECT name FROM contacts WHERE id = ?").get(job.customer_id)?.name;
    throw httpError(400, `This is for Job ${job.number}, so the customer must be ${name}. To deliver to someone else, make a new Job.`);
  }
  if (kind === "invoice") { if (job && (input.status || existing?.status) === "open") checkJobQty(db, kind, job, input.lines, existing?.id || 0); return; }
  if (kind !== "dc") return;
  if (existing) {
    if (existing.job_id && Number(jobId || 0) !== existing.job_id) throw httpError(400, "A delivery challan can't move to another Job");
    const before = db.prepare("SELECT item_id, description, qty FROM document_lines WHERE document_id = ?").all(existing.id);
    const changed = Number(input.contact_id) !== existing.contact_id || !sameLines(before, input.lines);
    // invoiced goods must stay delivered: a change may not take an item below what invoices bill, unless it already
    // was below (an invoice made before the deliveries: then this DC isn't what backs it)
    if (changed && existing.status !== "draft" && existing.job_id) {
      const short = dcShortfall(db, existing, input.lines);
      if (short) throw httpError(400, `${short} is already invoiced (${dcInvoices(db, existing).join(", ") || "on this Job"}) and would no longer be delivered. Change the invoice (or make a credit note) first.`);
    }
    if (changed && existing.bags > 0) throw httpError(400, `${existing.number} is counted in bags. To change it, delete it and make the DC again from the Job.`);
    if (!changed) return;
  }
  if (!job || job.bags > 0) return; // ration DCs are made from the Job in bags (checked there)
  checkJobQty(db, kind, job, input.lines, existing?.id || 0);
}

// A DC / invoice for a Job carries only the Job's items, and no more of each than the Job ordered, less what other
// issued DCs delivered / other issued invoices billed (an invoice gets back what a credit note took off).
export function checkJobQty(db, kind, job, lines, excludeId = 0) {
  if (!job || job.bags > 0 || !["dc", "invoice"].includes(kind)) return;
  const what = kind === "dc" ? "deliver" : "invoice";
  const items = db.prepare("SELECT ji.item_id, ji.description, ji.qty, COALESCE(i.name, ji.description) AS name, i.unit FROM job_items ji LEFT JOIN items i ON i.id = ji.item_id WHERE ji.job_id = ?").all(job.id);
  const onJob = new Map();
  for (const i of items) { const k = lineKey(i); const x = onJob.get(k) || { qty: 0, name: i.name, unit: i.unit || "" }; x.qty += i.qty; onJob.set(k, x); }
  const done = new Map();
  const add = (rows, sign) => { for (const l of rows) done.set(lineKey(l), (done.get(lineKey(l)) || 0) + sign * l.qty); };
  const q = (k, st) => db.prepare(`SELECT l.item_id, l.description, l.qty FROM document_lines l JOIN documents d ON d.id = l.document_id WHERE d.job_id = ? AND d.kind = '${k}' AND d.status IN (${st}) AND d.id != ?`).all(job.id, excludeId);
  if (kind === "dc") add(q("dc", "'issued','signed'"), 1);
  else { add(q("invoice", "'open'"), 1); add(q("credit_note", "'open'"), -1); }
  const want = new Map();
  for (const l of lines.filter((x) => x.item_id || x.description)) {
    const k = lineKey(l);
    if (!onJob.has(k)) {
      const name = l.item_id ? db.prepare("SELECT name FROM items WHERE id = ?").get(Number(l.item_id))?.name : l.description;
      throw httpError(400, `${name || "This item"} isn't on Job ${job.number}. ${kind === "dc" ? "A DC" : "An invoice"} for a Job carries only the Job's items. Add it to the Job first.`);
    }
    want.set(k, (want.get(k) || 0) + (Number(l.qty) || 0));
  }
  for (const [k, qty] of want) {
    const x = onJob.get(k), left = round2(x.qty - (done.get(k) || 0));
    if (qty > left + 0.001) throw httpError(400, `${x.name}: only ${Math.max(0, left)} ${x.unit} left to ${what} on Job ${job.number} (ordered ${round2(x.qty)}), not ${round2(qty)}.`);
  }
}

// Due date from credit days: a bill from its date; an invoice from the day it was submitted (until then, from its date)
const plusDays = (d, n) => new Date(Date.parse(String(d).slice(0, 10) + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
export function defaultCreditDays(db, contactId) {
  const c = db.prepare("SELECT payment_terms_days FROM contacts WHERE id = ?").get(Number(contactId));
  return c?.payment_terms_days ?? getSetting(db, "paymentTermsDays") ?? 0;
}
// the invoice went to the customer: its credit days start today (or the date given)
export function markSubmitted(db, id, date = today()) {
  const d = db.prepare("SELECT * FROM documents WHERE id = ?").get(id);
  if (!d || d.kind !== "invoice") return;
  const days = d.credit_days ?? (d.due_date ? Math.max(0, daysBetween(d.date, d.due_date)) : defaultCreditDays(db, d.contact_id));
  db.prepare("UPDATE documents SET submitted_date = ?, credit_days = ?, due_date = ? WHERE id = ?").run(date, days, plusDays(date, days), id);
}

// An invoice made before (or bigger than) its deliveries: each DC issued later for the same Job joins the invoice
// that still has quantity no DC covers, so the invoice lists every DC ("DC: DC-00069, DC-00070") and the DC
// isn't flagged as "delivered, not invoiced". A voided / deleted DC leaves the list.
const splitNums = (s) => String(s || "").split(",").map((x) => x.trim()).filter(Boolean);
export function linkDcToInvoices(db, dcId) {
  const dc = db.prepare("SELECT * FROM documents WHERE id = ?").get(dcId);
  if (!dc || dc.kind !== "dc" || !dc.job_id || !["issued", "signed"].includes(dc.status)) return null;
  const invoices = db.prepare("SELECT id, number, dc_numbers FROM documents WHERE job_id = ? AND kind = 'invoice' AND status = 'open' ORDER BY date, id").all(dc.job_id);
  if (invoices.some((i) => splitNums(i.dc_numbers).includes(dc.number))) return null; // already named
  const dcLines = db.prepare("SELECT item_id, description, qty FROM document_lines WHERE document_id = ?").all(dcId);
  const sumBy = (rows) => { const m = new Map(); for (const l of rows) m.set(lineKey(l), (m.get(lineKey(l)) || 0) + l.qty); return m; };
  const want = sumBy(dcLines);
  for (const inv of invoices) {
    if (inv.dc_numbers == null) continue; // an old invoice that names no DC already stands for all of them
    const billed = sumBy(db.prepare("SELECT item_id, description, qty FROM document_lines WHERE document_id = ?").all(inv.id));
    const named = splitNums(inv.dc_numbers);
    const covered = sumBy(named.length ? db.prepare(`SELECT l.item_id, l.description, l.qty FROM document_lines l JOIN documents d ON d.id = l.document_id
      WHERE d.job_id = ? AND d.kind = 'dc' AND d.status IN ('issued','signed') AND d.number IN (${named.map(() => "?").join(",")})`).all(dc.job_id, ...named) : []);
    if ([...want.keys()].some((k) => (billed.get(k) || 0) - (covered.get(k) || 0) > 0.001)) {
      db.prepare("UPDATE documents SET dc_numbers = ? WHERE id = ?").run([...named, dc.number].join(", "), inv.id);
      return inv.number;
    }
  }
  return null;
}
function unlinkDc(db, dc) {
  if (dc?.kind !== "dc" || !dc.job_id) return;
  for (const inv of db.prepare("SELECT id, dc_numbers FROM documents WHERE job_id = ? AND kind = 'invoice' AND dc_numbers IS NOT NULL").all(dc.job_id)) {
    const named = splitNums(inv.dc_numbers);
    if (named.includes(dc.number)) db.prepare("UPDATE documents SET dc_numbers = ? WHERE id = ?").run(named.filter((n) => n !== dc.number).join(", "), inv.id); // "" = names no DC (null = an old invoice, all of them)
  }
}

export function saveDocument(db, userId, input, id = null) {
  const kind = input.kind;
  if (!KIND_STATUSES[kind]) throw httpError(400, "Unknown document kind");
  if (!input.contact_id) throw httpError(400, "Contact is required");
  if (!Array.isArray(input.lines) || input.lines.length === 0) throw httpError(400, "Add at least one line");
  const existing = id ? db.prepare("SELECT * FROM documents WHERE id = ?").get(id) : null;
  // an update without a status keeps the current one (it must never quietly turn an issued document into a draft)
  const status = input.status || existing?.status || "draft";
  if (!KIND_STATUSES[kind].includes(status)) throw httpError(400, `Invalid status for ${kind}`);
  if (!existing && ["signed", "converted", "billed"].includes(status)) throw httpError(400, `A new ${kind} can't start as ${status}`);
  if (existing) {
    if (existing.kind === "quote" && existing.status === "converted") throw httpError(400, "This quote is already a Job. Change the Job instead.");
    if (existing.kind === "dc" && existing.status === "signed") throw httpError(400, "The customer has signed this delivery challan. It can't be changed.");
    if (existing.kind === "po" && existing.status === "billed") throw httpError(400, "This purchase order is already billed. Change the bill instead.");
    if (status !== existing.status) checkTransition(db, existing, status, { admin: input._admin });
    if (Number(input.contact_id) !== existing.contact_id && (paidAmount(db, id) > 0 || creditUsed(db, id) > 0)) throw httpError(400, "Payments or credits are applied to it, so the customer/supplier can't change");
  }
  const jobId = input.job_id === undefined ? existing?.job_id : input.job_id || null;
  if (jobId && jobId !== existing?.job_id && db.prepare("SELECT closed FROM jobs WHERE id = ?").get(jobId)?.closed) throw httpError(400, "That Job is closed");
  checkJobDocument(db, kind, input, existing, jobId ? Number(jobId) : null);
  // whose paperwork: a Job's customer documents are its company's; otherwise what was chosen (supplier paperwork is Zidane's)
  const jobCompany = jobId ? db.prepare("SELECT company FROM jobs WHERE id = ?").get(jobId)?.company : null;
  const company = !COMPANY_KINDS.includes(kind) ? "zidane" : jobCompany ? companyKey(jobCompany) : companyKey(input.company ?? existing?.company);
  if (existing && company !== existing.company && !["draft", "enquiry"].includes(existing.status)) throw httpError(400, `${existing.number} is already issued as ${companyName(db, existing.company)}'s. Void it and make a new one for ${companyName(db, company)}.`);
  if (kind === "bill" && input.reference?.trim()) {
    const dup = db.prepare("SELECT number FROM documents WHERE kind = 'bill' AND contact_id = ? AND lower(trim(reference)) = lower(trim(?)) AND status != 'void' AND id != ?").get(input.contact_id, input.reference, id || 0);
    if (dup) throw httpError(400, `This supplier's bill # ${input.reference.trim()} is already recorded as ${dup.number}`);
  }
  // credit days → due date (an invoice counts from its submission once it has one)
  let creditDays = input.credit_days === "" || input.credit_days == null ? null : Math.max(0, Math.round(Number(input.credit_days) || 0));
  if (["invoice", "bill"].includes(kind)) {
    if (creditDays === null && !input.due_date && !existing) creditDays = defaultCreditDays(db, input.contact_id);
    if (creditDays !== null) input = { ...input, due_date: plusDays((kind === "invoice" && existing?.submitted_date) || input.date || today(), creditDays) };
    else if (existing?.credit_days != null && input.due_date) creditDays = Math.max(0, daysBetween((kind === "invoice" && existing.submitted_date) || input.date || existing.date, input.due_date));
  } else creditDays = null;
  const calc = computeTotals(input.lines, input);
  const isUpdate = Boolean(id);
  const returnStock = input.return_stock === false || input.return_stock === 0 ? 0 : 1;
  return tx(db, () => {
    let doc;
    if (id) {
      doc = db.prepare("SELECT * FROM documents WHERE id = ?").get(id);
      if (!doc) throw httpError(404, "Not found");
      if (doc.kind !== kind) throw httpError(400, "Kind cannot change");
      reverseStock(db, id);
      if (["credit_note", "vendor_credit"].includes(kind) && creditUsed(db, id) > calc.total + 0.001) throw httpError(400, "This credit is already applied or refunded for more than the new total");
      db.prepare(`UPDATE documents SET contact_id=?, date=?, due_date=?, status=?, notes=?, terms=?, reference=?, subtotal=?, discount_total=?, tax_total=?, total=?, job_id=?,
        doc_discount=?, charges=?, charges_label=?, adjustment=?, return_stock=? WHERE id=?`)
        .run(input.contact_id, input.date || today(), input.due_date || null, status, input.notes || null, input.terms || null, input.reference || null,
          calc.subtotal, calc.discount_total, calc.tax_total, calc.total, input.job_id === undefined ? doc.job_id : input.job_id || null,
          calc.doc_discount, calc.charges, input.charges_label || null, calc.adjustment, returnStock, id);
      db.prepare("DELETE FROM document_lines WHERE document_id = ?").run(id);
      if (input.number && String(input.number).trim() !== doc.number) renumber(db, userId, doc, input.number);
      // a draft moved to the other company: its number gains / loses the "PS"
      else if (company !== doc.company && companyNumber(db, kind, doc.number, company) !== doc.number) renumber(db, userId, doc, companyNumber(db, kind, doc.number, company));
    } else {
      const number = input.number?.trim() ? checkNumber(db, kind, input.number) : nextNumber(db, kind, company);
      const r = db.prepare(`INSERT INTO documents (kind, number, contact_id, date, due_date, status, notes, terms, reference, subtotal, discount_total, tax_total, total, source_id, job_id,
        doc_discount, charges, charges_label, adjustment, return_stock, created_by)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(kind, number, input.contact_id, input.date || today(), input.due_date || null, status, input.notes || null, input.terms || null, input.reference || null,
          calc.subtotal, calc.discount_total, calc.tax_total, calc.total, input.source_id || null, input.job_id || null,
          calc.doc_discount, calc.charges, input.charges_label || null, calc.adjustment, returnStock, userId ?? null);
      id = Number(r.lastInsertRowid);
    }
    for (const l of calc.lines) {
      // cost of what's sold (and of what a credit note brings back), for profit
      const cost = (kind === "invoice" || kind === "credit_note") && l.item_id ? packUnitCost(db, l.item_id)?.total ?? db.prepare("SELECT purchase_rate FROM items WHERE id = ?").get(l.item_id)?.purchase_rate ?? 0 : 0;
      // purchases: a line may be for its own Job (else the bill's Job, else stock)
      const lineJob = ["bill", "po", "vendor_credit"].includes(kind) && Number(l.job_id) && Number(l.job_id) !== Number(input.job_id) ? Number(l.job_id) : null;
      db.prepare("INSERT INTO document_lines (document_id, item_id, description, qty, rate, discount_pct, tax_rate, cost_rate, amount, job_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .run(id, l.item_id || null, l.description || null, l.qty, l.rate, l.discount_pct, l.tax_rate, cost, l.amount, lineJob);
    }
    db.prepare("UPDATE documents SET company = ? WHERE id = ?").run(company, id);
    doc = db.prepare("SELECT * FROM documents WHERE id = ?").get(id);
    applyStock(db, doc, calc.lines);
    if (kind === "dc") linkDcToInvoices(db, id);
    db.prepare("UPDATE documents SET credit_days = ? WHERE id = ?").run(creditDays, id);
    log(db, userId, isUpdate ? "updated" : "created", kind, id, `${doc.number} · ${calc.total}`);
    // the DCs an invoice bills, as typed on the invoice (several are fine: "DC-00012, DC-00013")
    if (kind === "invoice" && input.dc_numbers !== undefined) db.prepare("UPDATE documents SET dc_numbers = ? WHERE id = ?").run(String(input.dc_numbers || "").split(/[,\n]+/).map((x) => x.trim()).filter(Boolean).join(", ") || (existing?.dc_numbers != null ? "" : null), id);
    return id;
  });
}

export function setStatus(db, userId, id, status, { admin = false } = {}) {
  const doc = db.prepare("SELECT * FROM documents WHERE id = ?").get(id);
  if (!doc) throw httpError(404, "Not found");
  if (status === doc.status) return;
  checkTransition(db, doc, status, { admin });
  if (doc.job_id && ((doc.kind === "dc" && ["issued", "signed"].includes(status) && doc.status === "draft") || (doc.kind === "invoice" && status === "open")))
    checkJobQty(db, doc.kind, db.prepare("SELECT id, number, bags FROM jobs WHERE id = ?").get(doc.job_id), db.prepare("SELECT item_id, description, qty FROM document_lines WHERE document_id = ?").all(id), id);
  return tx(db, () => {
    reverseStock(db, id);
    db.prepare("UPDATE documents SET status = ? WHERE id = ?").run(status, id);
    if (status === "draft" || status === "void") db.prepare("UPDATE documents SET verified_at = NULL, verified_by = NULL WHERE id = ?").run(id);
    const lines = db.prepare("SELECT * FROM document_lines WHERE document_id = ?").all(id);
    applyStock(db, { ...doc, status }, lines);
    if (doc.kind === "dc") { if (status === "void") unlinkDc(db, doc); else linkDcToInvoices(db, id); }
    log(db, userId, `marked ${status}`, doc.kind, id, doc.number);
  });
}

export function deleteDocument(db, userId, id) {
  const doc = db.prepare("SELECT * FROM documents WHERE id = ?").get(id);
  if (!doc) throw httpError(404, "Not found");
  if (paidAmount(db, id) > 0) throw httpError(400, "This document has payments applied. Unapply them first.");
  if (creditUsed(db, id) > 0) throw httpError(400, "This credit has been applied or refunded. Undo that first.");
  tx(db, () => {
    reverseStock(db, id);
    db.prepare("UPDATE documents SET source_id = NULL WHERE source_id = ?").run(id);
    unlinkDc(db, doc);
    db.prepare("DELETE FROM documents WHERE id = ?").run(id);
    log(db, userId, "deleted", doc.kind, id, doc.number);
  });
}

// purchase order → supplier bill (quotes become Jobs, see jobs.js)
export function convertDocument(db, userId, id) {
  const doc = db.prepare("SELECT * FROM documents WHERE id = ?").get(id);
  if (!doc || doc.kind !== "po") throw httpError(400, "Only purchase orders can be converted to bills");
  if (doc.status !== "issued") throw httpError(400, doc.status === "billed" ? "This purchase order is already billed" : "Issue the purchase order before turning it into a bill");
  const child = db.prepare("SELECT number FROM documents WHERE source_id = ? AND kind = 'bill' AND status != 'void'").get(id);
  if (child) throw httpError(400, `Already billed as ${child.number}`);
  const target = "bill";
  // each line keeps the Job it was ordered for (a PO for two Jobs makes a bill for the same two Jobs)
  const lines = db.prepare("SELECT item_id, description, qty, rate, discount_pct, tax_rate, job_id FROM document_lines WHERE document_id = ? ORDER BY id").all(id);
  const days = getSetting(db, "paymentTermsDays") || 0;
  const due = new Date(Date.now() + days * 864e5).toISOString().slice(0, 10);
  const newId = saveDocument(db, userId, { kind: target, contact_id: doc.contact_id, date: today(), due_date: due, status: "draft", notes: doc.notes, terms: doc.terms, reference: doc.number, source_id: doc.id, job_id: doc.job_id, lines,
    doc_discount: doc.doc_discount, charges: doc.charges, charges_label: doc.charges_label, adjustment: doc.adjustment });
  db.prepare("UPDATE documents SET status = 'billed' WHERE id = ?").run(id);
  return newId;
}

// Bills made from a PO before lines kept their Job: give each line back the Job its PO line was for. Only lines
// with no Job of their own are touched, matched to the PO's lines by item and quantity (in order).
export function repairConvertedBills(db) {
  let fixed = 0;
  for (const b of db.prepare("SELECT b.id, b.job_id, b.source_id FROM documents b JOIN documents p ON p.id = b.source_id AND p.kind = 'po' WHERE b.kind = 'bill'").all()) {
    const po = db.prepare("SELECT item_id, description, qty, job_id FROM document_lines WHERE document_id = ? ORDER BY id").all(b.source_id).filter((l) => l.job_id);
    if (!po.length) continue;
    const lines = db.prepare("SELECT id, item_id, description, qty FROM document_lines WHERE document_id = ? AND job_id IS NULL ORDER BY id").all(b.id);
    for (const l of lines) {
      const i = po.findIndex((p) => (l.item_id ? p.item_id === l.item_id : p.description === l.description) && Math.abs(p.qty - l.qty) < 0.001);
      if (i < 0) continue;
      const [p] = po.splice(i, 1);
      if (p.job_id === b.job_id) continue; // the bill's own Job already covers it
      db.prepare("UPDATE document_lines SET job_id = ? WHERE id = ?").run(p.job_id, l.id);
      fixed++;
    }
  }
  return fixed;
}

// SQL for "how much has been applied to document d" (use with a documents alias d)
export const PAID_SQL = "COALESCE((SELECT SUM(a.amount) FROM payment_allocations a WHERE a.document_id = d.id), 0)";
// SQL for "how much of payment p is still unused" (alias p): not applied and not refunded
// a payment settles its cash plus any tax the customer (or we) withheld at source
export const UNUSED_SQL = "(p.amount + p.wht_income + p.wht_sales - COALESCE((SELECT SUM(a.amount) FROM payment_allocations a WHERE a.payment_id = p.id), 0) - COALESCE((SELECT SUM(r.amount) FROM refunds r WHERE r.payment_id = p.id), 0))";
// SQL for "how much of credit note / vendor credit d is still unused" (alias d)
export const CREDIT_UNUSED_SQL = "(d.total - COALESCE((SELECT SUM(a.amount) FROM payment_allocations a WHERE a.credit_id = d.id), 0) - COALESCE((SELECT SUM(r.amount) FROM refunds r WHERE r.credit_id = d.id), 0))";
export const CREDIT_KINDS = { credit_note: "in", vendor_credit: "out" }; // which side of the business each credit belongs to

export function paidAmount(db, docId) {
  return round2(db.prepare("SELECT COALESCE(SUM(amount), 0) AS s FROM payment_allocations WHERE document_id = ?").get(docId).s);
}
export function unusedAmount(db, paymentId) {
  return round2(db.prepare(`SELECT ${UNUSED_SQL} AS v FROM payments p WHERE p.id = ?`).get(paymentId)?.v ?? 0);
}
export function creditUsed(db, creditId) {
  return round2(db.prepare("SELECT COALESCE((SELECT SUM(amount) FROM payment_allocations WHERE credit_id = ?), 0) + COALESCE((SELECT SUM(amount) FROM refunds WHERE credit_id = ?), 0) AS v").get(creditId, creditId).v);
}
export function creditUnused(db, creditId) {
  return round2(db.prepare(`SELECT ${CREDIT_UNUSED_SQL} AS v FROM documents d WHERE d.id = ?`).get(creditId)?.v ?? 0);
}

// a credit source is a payment (advance) or an issued credit note / vendor credit
function loadSource(db, src) {
  if (src.payment_id) {
    const p = db.prepare("SELECT * FROM payments WHERE id = ?").get(src.payment_id);
    if (!p) throw httpError(404, "Payment not found");
    return { type: "payment", id: p.id, number: p.number, contact_id: p.contact_id, direction: p.direction, unused: () => unusedAmount(db, p.id), col: "payment_id" };
  }
  const d = db.prepare("SELECT * FROM documents WHERE id = ?").get(src.credit_id);
  if (!d || !CREDIT_KINDS[d.kind]) throw httpError(404, "Credit not found");
  if (d.status !== "open") throw httpError(400, `${d.number} isn't issued`);
  return { type: "credit", id: d.id, number: d.number, contact_id: d.contact_id, direction: CREDIT_KINDS[d.kind], unused: () => creditUnused(db, d.id), col: "credit_id" };
}

// checks one allocation and writes it; caller holds the transaction
function allocate(db, userId, source, documentId, amount, date) {
  amount = round2(amount);
  if (!(amount > 0)) return;
  const doc = db.prepare("SELECT * FROM documents WHERE id = ?").get(documentId);
  if (!doc || !["invoice", "bill"].includes(doc.kind)) throw httpError(400, "Payments and credits go against invoices or bills");
  if (doc.status !== "open") throw httpError(400, `${doc.number} isn't issued yet`);
  if (doc.contact_id !== source.contact_id) throw httpError(400, `${doc.number} belongs to a different contact`);
  if ((doc.kind === "invoice") !== (source.direction === "in")) throw httpError(400, "Customer receipts and credit notes go against invoices; supplier payments and vendor credits against bills");
  const balance = round2(doc.total - paidAmount(db, doc.id));
  if (amount > balance + 0.001) throw httpError(400, `${doc.number} only has ${balance} due`);
  if (amount > source.unused() + 0.001) throw httpError(400, `${source.number} doesn't have that much left`);
  db.prepare(`INSERT INTO payment_allocations (${source.col}, document_id, amount, date, created_by) VALUES (?, ?, ?, ?, ?)`).run(source.id, doc.id, amount, date || today(), userId ?? null);
  log(db, userId, source.type === "credit" ? "applied credit" : "applied payment", doc.kind, doc.id, `${source.number} → ${doc.number} · ${amount}`);
}

// Record a receipt/payment. Allocate it with `allocations` [{document_id, amount}], or `document_id` (applies up to that
// document's balance). Anything left over stays on the contact as an advance / unused credit.
export function recordPayment(db, userId, p) {
  const amount = round2(Number(p.amount) || 0);
  const whtIncome = round2(Number(p.wht_income) || 0), whtSales = round2(Number(p.wht_sales) || 0);
  if (amount < 0 || whtIncome < 0 || whtSales < 0) throw httpError(400, "Amounts can't be negative");
  const settled = round2(amount + whtIncome + whtSales);
  // tax only (amount 0) is fine: the cash came earlier, the withholding certificate now
  if (!(settled > 0)) throw httpError(400, "Amount must be more than zero");
  if (!["in", "out"].includes(p.direction)) throw httpError(400, "Direction must be in or out");
  return tx(db, () => {
    let contactId = p.contact_id;
    let allocations = p.allocations || [];
    if (p.document_id && !allocations.length) {
      const doc = db.prepare("SELECT * FROM documents WHERE id = ?").get(p.document_id);
      if (!doc) throw httpError(404, "Document not found");
      contactId = doc.contact_id;
      allocations = [{ document_id: doc.id, amount: Math.min(settled, round2(doc.total - paidAmount(db, doc.id))) }];
    }
    if (!contactId) throw httpError(400, "Contact is required");
    const totalAlloc = round2(allocations.reduce((a, x) => a + (Number(x.amount) || 0), 0));
    if (totalAlloc > settled + 0.001) throw httpError(400, "You've applied more than the payment amount (plus tax withheld)");
    const number = nextNumber(db, p.direction === "in" ? "receipt" : "payment");
    const r = db.prepare("INSERT INTO payments (number, direction, contact_id, date, amount, mode, reference, notes, created_by, wht_income, wht_sales, account_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(number, p.direction, contactId, p.date || today(), amount, p.mode || "cash", p.reference || null, p.notes || null, userId ?? null, whtIncome, whtSales, moneyAccount(db, p.account_id, p.mode || "cash"));
    const id = Number(r.lastInsertRowid);
    const source = loadSource(db, { payment_id: id });
    for (const a of allocations) allocate(db, userId, source, a.document_id, a.amount, p.date || today());
    const left = round2(settled - totalAlloc);
    log(db, userId, p.direction === "in" ? "received payment" : "paid supplier", "payment", id, `${number} · ${amount}${settled > amount ? ` + ${round2(settled - amount)} tax withheld` : ""}${left > 0 ? ` (${left} kept as advance)` : ""}`);
    return id;
  });
}

// apply unused advances and credit notes to one invoice/bill: credits = [{payment_id | credit_id, amount}]
export function applyCredits(db, userId, documentId, credits) {
  if (!Array.isArray(credits) || credits.length === 0) throw httpError(400, "Choose at least one credit to apply");
  tx(db, () => { for (const c of credits) allocate(db, userId, loadSource(db, c), documentId, c.amount, today()); });
}

// spread one payment's or credit's unused amount across documents: allocations = [{document_id, amount}]
export function allocatePayment(db, userId, paymentId, allocations) {
  const source = loadSource(db, { payment_id: paymentId });
  tx(db, () => { for (const a of allocations || []) allocate(db, userId, source, a.document_id, a.amount, today()); });
}
export function allocateCredit(db, userId, creditId, allocations) {
  const source = loadSource(db, { credit_id: creditId });
  tx(db, () => { for (const a of allocations || []) allocate(db, userId, source, a.document_id, a.amount, today()); });
}

export function removeAllocation(db, userId, allocationId) {
  const a = db.prepare(`SELECT a.*, COALESCE(p.number, c.number) AS source_number, d.number AS document_number, d.kind FROM payment_allocations a
    LEFT JOIN payments p ON p.id = a.payment_id LEFT JOIN documents c ON c.id = a.credit_id JOIN documents d ON d.id = a.document_id WHERE a.id = ?`).get(allocationId);
  if (!a) throw httpError(404, "Not found");
  db.prepare("DELETE FROM payment_allocations WHERE id = ?").run(allocationId);
  log(db, userId, "unapplied", a.kind, a.document_id, `${a.source_number} ✕ ${a.document_number} · ${a.amount} back to credit`);
}

// give back an unused advance or credit: {payment_id | credit_id, amount, date, mode, reference}
export function recordRefund(db, userId, input) {
  const amount = round2(input.amount);
  if (!(amount > 0)) throw httpError(400, "Amount must be more than zero");
  return tx(db, () => {
    const source = loadSource(db, input);
    if (amount > source.unused() + 0.001) throw httpError(400, `${source.number} only has ${source.unused()} unused`);
    const number = nextNumber(db, "refund");
    const r = db.prepare(`INSERT INTO refunds (number, contact_id, ${source.col}, date, amount, mode, reference, notes, created_by, account_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(number, source.contact_id, source.id, input.date || today(), amount, input.mode || "bank", input.reference || null, input.notes || null, userId ?? null, moneyAccount(db, input.account_id, input.mode || "bank"));
    log(db, userId, "refunded", "refund", Number(r.lastInsertRowid), `${number} · ${amount} from ${source.number}`);
    return Number(r.lastInsertRowid);
  });
}
export function deleteRefund(db, userId, id) {
  const r = db.prepare("SELECT * FROM refunds WHERE id = ?").get(id);
  if (!r) throw httpError(404, "Not found");
  db.prepare("DELETE FROM refunds WHERE id = ?").run(id);
  log(db, userId, "deleted refund", "refund", id, `${r.number} · ${r.amount}`);
}

// a contact's unused advances and credit notes, as one list
export function contactCredits(db, contactId) {
  const pays = db.prepare(`SELECT p.id, p.number, p.date, p.direction, p.mode, p.reference, ${UNUSED_SQL} AS unused FROM payments p WHERE p.contact_id = ?`).all(contactId)
    .map((p) => ({ ...p, source: "payment", label: "Advance" }));
  const credits = db.prepare(`SELECT d.id, d.number, d.date, d.kind, d.reference, ${CREDIT_UNUSED_SQL} AS unused FROM documents d WHERE d.contact_id = ? AND d.kind IN ('credit_note','vendor_credit') AND d.status = 'open'`).all(contactId)
    .map((d) => ({ ...d, source: "credit", direction: CREDIT_KINDS[d.kind], label: d.kind === "credit_note" ? "Credit note" : "Vendor credit" }));
  return [...pays, ...credits].map((c) => ({ ...c, unused: round2(c.unused) })).filter((c) => c.unused > 0.001).sort((a, b) => a.date.localeCompare(b.date));
}

// Statement of account: running balance of what the customer owes us (or what we owe the supplier)
// What a customer still owes, invoice by invoice (or what we owe a supplier, bill by bill): their PO, when it was
// submitted, when it falls due, how many days late, and the balance. Oldest first. Plus how late, in buckets.
export function openItems(db, contactId, on = today()) {
  const c = db.prepare("SELECT type FROM contacts WHERE id = ?").get(contactId);
  if (!c) return { items: [], aging: {} };
  const kind = c.type === "customer" ? "invoice" : "bill";
  const items = db.prepare(`SELECT d.id, d.number, d.date, d.due_date, d.submitted_date, d.total, d.reference, j.number AS job_number, j.customer_po_number, ${PAID_SQL} AS paid
      FROM documents d LEFT JOIN jobs j ON j.id = d.job_id WHERE d.contact_id = ? AND d.kind = ? AND d.status = 'open' ORDER BY COALESCE(d.due_date, d.date), d.id`).all(contactId, kind)
    .map((d) => {
      const balance = round2(d.total - d.paid);
      const late = d.due_date ? Math.floor((Date.parse(on) - Date.parse(d.due_date)) / 864e5) : 0;
      return { id: d.id, number: d.number, date: d.date, due_date: d.due_date, submitted_date: d.submitted_date, po: kind === "invoice" ? d.customer_po_number || d.reference : d.reference,
        job_number: d.job_number, total: round2(d.total), paid: round2(d.paid), balance, days_overdue: Math.max(0, late), due_in: late < 0 ? -late : 0 };
    }).filter((d) => d.balance >= 1);
  const aging = { not_due: 0, "1-30": 0, "31-60": 0, "61-90": 0, "90+": 0 };
  for (const i of items) { const k = i.days_overdue <= 0 ? "not_due" : i.days_overdue <= 30 ? "1-30" : i.days_overdue <= 60 ? "31-60" : i.days_overdue <= 90 ? "61-90" : "90+"; aging[k] = round2(aging[k] + i.balance); }
  return { items, aging, total: round2(items.reduce((s, i) => s + i.balance, 0)), overdue: round2(items.filter((i) => i.days_overdue > 0).reduce((s, i) => s + i.balance, 0)) };
}

export function statement(db, contactId, from = "0000-01-01", to = "9999-12-31") {
  const c = db.prepare("SELECT * FROM contacts WHERE id = ?").get(contactId);
  if (!c) throw httpError(404, "Not found");
  const cust = c.type === "customer";
  const docKind = cust ? "invoice" : "bill", creditKind = cust ? "credit_note" : "vendor_credit", dir = cust ? "in" : "out";
  const docs = db.prepare("SELECT id, kind, number, date, due_date, total, reference FROM documents WHERE contact_id = ? AND kind IN (?, ?) AND status = 'open'").all(contactId, docKind, creditKind);
  const pays = db.prepare("SELECT id, number, date, amount, wht_income, wht_sales, mode, reference FROM payments WHERE contact_id = ? AND direction = ?").all(contactId, dir);
  const refunds = db.prepare("SELECT id, number, date, amount, mode, reference, payment_id, credit_id FROM refunds WHERE contact_id = ?").all(contactId);
  const entries = [
    ...docs.map((d) => d.kind === creditKind
      ? { date: d.date, type: d.kind, id: d.id, number: d.number, details: cust ? "Credit note" : "Vendor credit", charge: 0, payment: round2(d.total) }
      : { date: d.date, type: d.kind, id: d.id, number: d.number, details: d.reference ? `Ref ${d.reference}` : d.due_date ? `Due ${d.due_date}` : "", charge: round2(d.total), payment: 0 }),
    ...pays.map((p) => ({ date: p.date, type: "payment", id: p.id, number: p.number, details: [p.mode, p.reference, p.wht_income + p.wht_sales > 0 && `incl. tax withheld Rs ${round2(p.wht_income + p.wht_sales)}`].filter(Boolean).join(" · "), charge: 0, payment: round2(p.amount + p.wht_income + p.wht_sales) })),
    ...refunds.map((r) => ({ date: r.date, type: "refund", id: r.payment_id || r.credit_id, source: r.payment_id ? "payment" : "credit", number: r.number, details: `Refund · ${r.mode}${r.reference ? ` · ${r.reference}` : ""}`, charge: round2(r.amount), payment: 0 })),
  ].sort((a, b) => a.date.localeCompare(b.date) || (a.payment > 0) - (b.payment > 0));
  let opening = round2(c.opening_balance || 0);
  for (const e of entries) if (e.date < from) opening = round2(opening + e.charge - e.payment);
  let bal = opening;
  const rows = entries.filter((e) => e.date >= from && e.date <= to).map((e) => ({ ...e, balance: (bal = round2(bal + e.charge - e.payment)) }));
  return { contact: { id: c.id, name: c.name, type: c.type, phone: c.phone, address: c.address }, from, to, opening, rows,
    charges: round2(rows.reduce((a, r) => a + r.charge, 0)), payments: round2(rows.reduce((a, r) => a + r.payment, 0)),
    // returns / credit notes are not money paid: shown on their own
    credits: round2(rows.filter((r) => r.type === creditKind).reduce((a, r) => a + r.payment, 0)), closing: bal, open: openItems(db, contactId) };
}

// copy a document as a new draft (same contact, lines, notes and extras), dated today
export function cloneDocument(db, userId, id) {
  const d = db.prepare("SELECT * FROM documents WHERE id = ?").get(id);
  if (!d) throw httpError(404, "Not found");
  const lines = db.prepare("SELECT item_id, description, qty, rate, discount_pct, tax_rate FROM document_lines WHERE document_id = ?").all(id);
  const c = db.prepare("SELECT payment_terms_days FROM contacts WHERE id = ?").get(d.contact_id);
  const days = c?.payment_terms_days ?? getSetting(db, "paymentTermsDays") ?? 0;
  const newId = saveDocument(db, userId, { kind: d.kind, contact_id: d.contact_id, status: d.kind === "quote" ? "draft" : "draft", date: today(),
    due_date: ["invoice", "bill"].includes(d.kind) ? new Date(Date.now() + days * 864e5).toISOString().slice(0, 10) : null,
    notes: d.notes, terms: d.terms, doc_discount: d.doc_discount, charges: d.charges, charges_label: d.charges_label, adjustment: d.adjustment, return_stock: d.return_stock, lines, company: d.company,
  });
  if (d.bags > 0) db.prepare("UPDATE documents SET bags = ?, kit_name = ?, show_as = ? WHERE id = ?").run(d.bags, d.kit_name, d.show_as, newId);
  return newId;
}

// credit limit check for a customer: what they owe now against their limit
export function creditStatus(db, contactId, extra = 0) {
  const c = db.prepare("SELECT credit_limit, opening_balance FROM contacts WHERE id = ?").get(contactId);
  if (!c || !c.credit_limit) return null;
  const owed = round2((c.opening_balance || 0) + db.prepare(`SELECT COALESCE(SUM(d.total - ${PAID_SQL}), 0) AS v FROM documents d WHERE d.contact_id = ? AND d.kind = 'invoice' AND d.status = 'open'`).get(contactId).v);
  return { limit: c.credit_limit, owed, after: round2(owed + extra), over: round2(owed + extra) > c.credit_limit };
}

// what the user sees: invoices/bills get paid / partial / overdue derived from payments and due date
export function displayStatus(doc, paid, on = today(), creditLeft = null) {
  if (CREDIT_KINDS[doc.kind] && doc.status === "open" && creditLeft !== null) return creditLeft <= 0.001 ? "closed" : creditLeft < doc.total ? "partial" : "open";
  if (!["invoice", "bill"].includes(doc.kind) || doc.status !== "open") return doc.status;
  const balance = round2(doc.total - paid);
  if (balance < 1) return "paid"; // paisa left over from rounding (21,295.01 paid as 21,295) isn't "overdue"
  if (doc.due_date && doc.due_date < on) return "overdue";
  return paid > 0 ? "partial" : "open";
}

// own = false when the caller already holds a transaction (e.g. CSV import)
export function adjustStock(db, userId, itemId, qty, reason, own = true) {
  qty = Number(qty);
  if (!qty) throw httpError(400, "Quantity cannot be zero");
  (own ? (fn) => tx(db, fn) : (fn) => fn())(() => {
    db.prepare("INSERT INTO stock_moves (item_id, qty, reason) VALUES (?, ?, ?)").run(itemId, qty, reason || "manual adjustment");
    db.prepare("UPDATE items SET stock_qty = stock_qty + ? WHERE id = ?").run(qty, itemId);
    log(db, userId, "adjusted stock", "item", itemId, `${qty > 0 ? "+" : ""}${qty} · ${reason || "manual"}`);
  });
}

export function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}
