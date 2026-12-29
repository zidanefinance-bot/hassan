// Internal Jobs: the bridge between Sales and Operations.
// Sales creates the Job from customer demand; Operations fulfils it (procurement, purchases, supplier bills,
// direct costs, fulfilment status); Sales then raises the customer DC and invoice from it.
import { tx } from "./db.js";
import { COMPANY_KINDS, companyKey, companyName, companyNumber, dcShortfall, displayStatus, getSetting, httpError, log, nextNumber, PAID_SQL, round2, saveDocument, today } from "./books.js";
import { DOC_READ } from "./collab.js";
import { packOf, packUnitCost } from "./packs.js";
import * as RA from "./ration.js";
import { jobWht, setLineWht, syncInvoiceWht } from "./wht.js";

export const OPS_STATUSES = ["new", "procurement_started", "partially_purchased", "purchase_complete", "material_ready", "dispatched", "delivered"];
// an ordered item is always supplied: there is no "not available" (the old value is turned back into to_buy at start-up)
export const PROCUREMENT_STATUSES = ["to_buy", "partial", "bought", "from_stock"];
const ACTIVE = "j.closed = 0";

// credit days for a Job: a whole number ≥ 0 (0 = Immediate), blank = the customer's usual terms
const termsInput = (v) => (v === undefined ? undefined : v === null || v === "" ? null : Math.max(0, Math.round(Number(v) || 0)));
// the customer's PO terms on the Job win over the customer's usual terms
export function jobTermsDays(db, job) {
  if (job.payment_terms_days != null) return job.payment_terms_days;
  return db.prepare("SELECT payment_terms_days FROM contacts WHERE id = ?").get(job.customer_id)?.payment_terms_days ?? getSetting(db, "paymentTermsDays") ?? 0;
}

// Bring every invoice of a Job in line with the payment terms on that Job's customer PO (read from the PO in the
// orders inbox, or set on the Job). Due date = invoice date (or the day it was submitted) + the PO's days. Invoices
// whose PO terms aren't known are left alone and listed. dry: only work it out.
export function applyPoTerms(db, userId, { dry = true } = {}) {
  const fromInbox = {};
  for (const m of db.prepare("SELECT result_id, extraction FROM inbox_messages WHERE result_kind = 'job' AND extraction IS NOT NULL").all()) {
    try { const x = JSON.parse(m.extraction); if (x.payment_terms_days != null) fromInbox[m.result_id] = { days: x.payment_terms_days, text: x.payment_terms }; } catch { /* unreadable draft */ }
  }
  const add = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
  const changed = [], unknown = [];
  let same = 0;
  for (const d of db.prepare(`SELECT d.id, d.number, d.date, d.submitted_date, d.due_date, d.credit_days, d.job_id, j.number AS job_number, j.customer_po_number AS po, j.payment_terms_days AS job_days, c.name AS customer
      FROM documents d JOIN jobs j ON j.id = d.job_id JOIN contacts c ON c.id = d.contact_id WHERE d.kind = 'invoice' AND d.status IN ('open','draft') ORDER BY d.id`).all()) {
    const t = d.job_days != null ? { days: d.job_days, text: `${d.job_days} days (Job)` } : fromInbox[d.job_id];
    if (!t) { unknown.push({ number: d.number, customer: d.customer, po: d.po, job: d.job_number, due_date: d.due_date }); continue; }
    const due = add(d.submitted_date || d.date, t.days);
    if (due === d.due_date && d.credit_days === t.days) { same++; continue; }
    changed.push({ id: d.id, number: d.number, customer: d.customer, po: d.po, terms: t.text, old_due: d.due_date, new_due: due });
    if (!dry) {
      db.prepare("UPDATE documents SET due_date = ?, credit_days = ? WHERE id = ?").run(due, t.days, d.id);
      if (d.job_days == null) db.prepare("UPDATE jobs SET payment_terms_days = ? WHERE id = ? AND payment_terms_days IS NULL").run(t.days, d.job_id);
      log(db, userId, "due date as per PO terms", "invoice", d.id, `${d.number}: ${d.due_date || "none"} → ${due} (${t.text})`);
    }
  }
  return { dry, changed, unchanged: same, unknown };
}

export function createJob(db, userId, input) {
  const items = (input.items || []).filter((i) => i.item_id || i.description);
  if (!input.customer_id) throw httpError(400, "Customer is required");
  if (items.length === 0) throw httpError(400, "Add at least one item");
  if (items.some((i) => !(Number(i.qty) > 0))) throw httpError(400, "Every line needs a quantity above 0");
  if (items.some((i) => Number(i.sale_rate ?? i.rate) < 0)) throw httpError(400, "A selling rate can't be negative");
  // one customer PO = one Job (a double tap, or the same PO entered twice, must not make another)
  const po = String(input.customer_po_number || "").trim();
  const twin = po && db.prepare("SELECT number FROM jobs WHERE customer_id = ? AND LOWER(TRIM(customer_po_number)) = LOWER(?)").get(input.customer_id, po);
  if (twin) throw httpError(400, `${twin.number} is already the Job for PO ${po}. Open it instead of making another.`);
  if (input.quote_id) {
    const q = db.prepare("SELECT * FROM documents WHERE id = ? AND kind = 'quote'").get(input.quote_id);
    if (!q) throw httpError(400, "That quote doesn't exist");
    if (q.status === "converted" || q.job_id) throw httpError(400, "A Job already exists for this quote");
    if (q.contact_id !== Number(input.customer_id)) throw httpError(400, "The quote is for a different customer");
  }
  const quoteCompany = input.quote_id ? db.prepare("SELECT company FROM documents WHERE id = ?").get(input.quote_id)?.company : null;
  const company = companyKey(input.company ?? quoteCompany);
  return tx(db, () => {
    const number = nextNumber(db, "job", company);
    const r = db.prepare(`INSERT INTO jobs (number, customer_id, quote_id, customer_po_number, customer_po_date, order_source, required_date, delivery_location, priority, fulfilment_type, instructions, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(number, input.customer_id, input.quote_id || null, input.customer_po_number || null, input.customer_po_date || null,
      input.order_source || "call", input.required_date || null, input.delivery_location || null, input.priority || "normal", input.fulfilment_type === "direct" ? "direct" : "stock", input.instructions || null, userId ?? null);
    const id = Number(r.lastInsertRowid);
    const terms = termsInput(input.payment_terms_days);
    if (terms !== undefined) db.prepare("UPDATE jobs SET payment_terms_days = ? WHERE id = ?").run(terms, id);
    for (const i of items) {
      const ji = db.prepare("INSERT INTO job_items (job_id, item_id, description, qty, sale_rate, tax_rate) VALUES (?, ?, ?, ?, ?, ?)").run(id, i.item_id || null, i.description || null, Number(i.qty) || 0, Number(i.sale_rate ?? i.rate) || 0, Number(i.tax_rate) || 0);
      setLineWht(db, Number(ji.lastInsertRowid), i, input.customer_id);
    }
    // whose order: chosen on the Job (or read off the customer's PO); a Job from a quote is the quote's company's
    db.prepare("UPDATE jobs SET company = ? WHERE id = ?").run(company, id);
    if (input.quote_id) db.prepare("UPDATE documents SET status = 'converted', job_id = ? WHERE id = ? AND kind = 'quote'").run(id, input.quote_id);
    if (Number(input.freight_charge) > 0) db.prepare("UPDATE jobs SET freight_charge = ? WHERE id = ?").run(round2(Number(input.freight_charge)), id);
    // a ration order: N bags, each holding the lines divided by N; kit_id lets Purchasing pull the kit's packing materials for this many bags
    if (Number(input.bags) > 0) db.prepare("UPDATE jobs SET bags = ?, kit_name = ?, kit_id = ? WHERE id = ?").run(round2(Number(input.bags)), input.kit_name || null, input.kit_id || null, id);
    log(db, userId, "created job", "job", id, `${number}${Number(input.bags) > 0 ? ` · ${input.bags} bags` : ""}`);
    return id;
  });
}

export function jobFromQuote(db, userId, quoteId, extra = {}) {
  const q = db.prepare("SELECT * FROM documents WHERE id = ? AND kind = 'quote'").get(quoteId);
  if (!q) throw httpError(404, "Quote not found");
  if (q.status === "converted") throw httpError(400, "A Job already exists for this quote");
  // a ration quote is usually priced for 1 bag; the Job is for the bags the customer confirmed, so every line grows
  // with it (1 bag of 2 kg daal → 313 bags = 626 kg). The Job's lines are always the whole order.
  const bags = Number(extra.bags) > 0 ? round2(Number(extra.bags)) : q.bags;
  const scale = q.bags > 0 && bags > 0 ? bags / q.bags : 1;
  const lines = db.prepare("SELECT item_id, description, qty, rate AS sale_rate, tax_rate, discount_pct FROM document_lines WHERE document_id = ?").all(q.id)
    .map((l) => ({ ...l, qty: Math.round(l.qty * scale * 1000) / 1000, sale_rate: round2(l.sale_rate * (1 - l.discount_pct / 100)) }));
  return createJob(db, userId, { customer_id: q.contact_id, quote_id: q.id, items: lines, instructions: q.notes, kit_name: q.kit_name, kit_id: q.kit_id, freight_charge: q.charges || 0, company: q.company, ...extra, bags });
}

const step = (s) => OPS_STATUSES.indexOf(s);
const issuedDcs = (db, jobId) => db.prepare("SELECT COUNT(*) AS n FROM documents WHERE job_id = ? AND kind = 'dc' AND status IN ('issued','signed')").get(jobId).n;

export function setOpsStatus(db, userId, id, status) {
  if (!OPS_STATUSES.includes(status)) throw httpError(400, "Unknown fulfilment status");
  const job = db.prepare("SELECT * FROM jobs WHERE id = ?").get(id);
  if (!job) throw httpError(404, "Job not found");
  if (job.closed) throw httpError(400, "This Job is closed. A director can reopen it.");
  if (status === job.ops_status) return;
  const items = db.prepare("SELECT procurement_status FROM job_items WHERE job_id = ?").all(id).map((r) => r.procurement_status);
  if (step(status) >= step("material_ready") && step(job.ops_status) < step("material_ready") && items.some((s) => s === "to_buy" || s === "partial")) {
    throw httpError(400, "Some items are still to buy. Mark each item bought or from stock first.");
  }
  if (step(status) >= step("material_ready") && items.length && items.every((s) => s === "not_available")) throw httpError(400, "Nothing on this Job is available to deliver");
  if (step(status) < step("dispatched") && issuedDcs(db, id)) throw httpError(400, "A delivery challan has already gone out for this Job, so it can't move back before dispatched");
  if (status === "delivered" && !db.prepare("SELECT 1 FROM documents WHERE job_id = ? AND kind = 'dc' AND status = 'signed'").get(id)) {
    throw httpError(400, "Delivered is set when Sales records the customer's signed DC");
  }
  db.prepare("UPDATE jobs SET ops_status = ? WHERE id = ?").run(status, id);
  log(db, userId, `marked ${status.replace(/_/g, " ")}`, "job", id, job.number);
}

export function setItemProcurement(db, userId, jobItemId, status) {
  if (status === "not_available") throw httpError(400, "An ordered item has to be supplied: mark it to buy, partly bought, bought or from stock");
  if (!PROCUREMENT_STATUSES.includes(status)) throw httpError(400, "Unknown procurement status");
  const it = db.prepare("SELECT ji.*, j.number, j.ops_status, j.closed FROM job_items ji JOIN jobs j ON j.id = ji.job_id WHERE ji.id = ?").get(jobItemId);
  if (!it) throw httpError(404, "Not found");
  if (status === it.procurement_status) return;
  // once goods are with the customer, or material has been declared ready, the buying side is settled
  if (it.closed) throw httpError(400, "This Job is closed");
  // delivered from our stock without saying so: "from stock" can still be set afterwards (nothing else can)
  if (status !== "from_stock" && lineTotals(db, it.job_id, "dc", ["issued", "signed"])(it).qty > 0) throw httpError(400, "This item has already been delivered to the customer, so its buying status can't change");
  if (step(it.ops_status) >= step("material_ready") && ["to_buy", "partial", "not_available"].includes(status)) {
    throw httpError(400, "Material is already marked ready. Move the Job back to 'procurement started' first if something is missing.");
  }
  const billed = lineTotals(db, it.job_id, "bill", ["open", "draft"])(it).qty;
  if (["not_available", "to_buy", "partial"].includes(status) && billed >= it.qty) throw httpError(400, `A supplier bill already covers ${billed} of this item, so it's bought. If it went back to the supplier, record a vendor credit first.`);
  if (status === "from_stock") {
    const stock = db.prepare("SELECT stock_qty, track_stock, unit FROM items WHERE id = ?").get(it.item_id);
    const need = round2(it.qty - lineTotals(db, it.job_id, "dc", ["issued", "signed"])(it).qty);
    if (!it.item_id) throw httpError(400, "This line isn't one of our items, so it can't come from stock");
    if (stock?.track_stock && stock.stock_qty < need) throw httpError(400, `Only ${stock.stock_qty} ${stock.unit} in stock, ${need} needed. Mark it to buy (or partly bought) instead.`);
  }
  tx(db, () => {
    db.prepare("UPDATE job_items SET procurement_status = ? WHERE id = ?").run(status, jobItemId);
    // fix the stock cost now, so a newer purchase price later doesn't change this Job's profit
    if (status === "from_stock" && !(it.stock_rate > 0)) {
      const rate = stockUnitCost(db, it.item_id);
      if (rate > 0) db.prepare("UPDATE job_items SET stock_rate = ? WHERE id = ?").run(rate, jobItemId);
    }
    rollupOps(db, it.job_id);
    log(db, userId, `item ${status.replace(/_/g, " ")}`, "job", it.job_id, it.number);
  });
}

// keep the Job's fulfilment status in step with its lines until material is ready
function rollupOps(db, jobId) {
  const job = db.prepare("SELECT ops_status FROM jobs WHERE id = ?").get(jobId);
  if (step(job.ops_status) >= step("material_ready")) return;
  const all = db.prepare("SELECT procurement_status FROM job_items WHERE job_id = ?").all(jobId).map((r) => r.procurement_status);
  const done = all.every((s) => s === "bought" || s === "from_stock");
  const some = all.some((s) => s !== "to_buy");
  db.prepare("UPDATE jobs SET ops_status = ? WHERE id = ?").run(done ? "purchase_complete" : some ? "partially_purchased" : job.ops_status, jobId);
}

// what supplier bills bought for a Job line, less what went back to the supplier on a vendor credit
export function netBought(db, jobId) {
  const billed = lineTotals(db, jobId, "bill", ["open", "draft"]);
  // only goods that really went back (a credit for a rate difference alone leaves the goods bought)
  const rows = db.prepare(`SELECT l.item_id, l.description, SUM(l.qty) AS qty FROM document_lines l JOIN documents d ON d.id = l.document_id
    WHERE ${LINE_JOB} = ? AND d.kind = 'vendor_credit' AND d.status = 'open' AND d.return_stock = 1 GROUP BY l.item_id, l.description`).all(jobId);
  const returned = (ji) => rows.find((r) => (ji.item_id ? r.item_id === ji.item_id : r.description === ji.description)) || { qty: 0 };
  return (ji) => ({ qty: round2(billed(ji).qty - returned(ji).qty), returned: returned(ji).qty });
}

// A supplier bill for a Job buys its lines: what a bill covers becomes partly bought / bought.
// Goods sent back on a vendor credit (bad quality, wrong item) are to buy again: the line steps back.
// Otherwise it only moves lines forward; Operations can still mark things by hand (cash buys without a bill).
export function syncJobBuying(db, userId, jobId) {
  const job = db.prepare("SELECT number, closed FROM jobs WHERE id = ?").get(jobId);
  if (!job || job.closed) return;
  const net = netBought(db, jobId);
  let changed = 0, back = 0;
  for (const it of db.prepare("SELECT * FROM job_items WHERE job_id = ? AND procurement_status IN ('to_buy','partial','bought')").all(jobId)) {
    const { qty: b, returned } = net(it);
    let next = it.procurement_status;
    if (it.procurement_status !== "bought" || returned > 0) next = b >= it.qty - 0.001 ? "bought" : b > 0 ? "partial" : returned > 0 ? "to_buy" : it.procurement_status;
    if (next === it.procurement_status) continue;
    db.prepare("UPDATE job_items SET procurement_status = ? WHERE id = ?").run(next, it.id);
    changed++;
    if (next !== "bought") back++;
  }
  if (!changed) return;
  rollupOps(db, jobId);
  if (back) {
    // something went back to the supplier: rollupOps only moves a Job forward, so step it back from "purchase complete"
    const j = db.prepare("SELECT ops_status FROM jobs WHERE id = ?").get(jobId);
    if (j.ops_status === "purchase_complete") db.prepare("UPDATE jobs SET ops_status = 'partially_purchased' WHERE id = ?").run(jobId);
  }
  log(db, userId, back ? `${back} item(s) to buy again (returned to supplier)` : `${changed} item(s) bought by supplier bill`, "job", jobId, job.number);
}

// a Job made by mistake (e.g. twice): only while nothing hangs on it yet
export function deleteJob(db, userId, id) {
  const job = db.prepare("SELECT * FROM jobs WHERE id = ?").get(id);
  if (!job) throw httpError(404, "Job not found");
  // the Job's own quote (the one that became this Job) doesn't count as "belongs to this Job" -- it's meant
  // to be freed up below so it can become a Job again, but the unqualified job_id match caught it too and
  // blocked every delete of a quote-sourced Job with its own quote number as the reason, before that code ever ran
  const doc = db.prepare("SELECT number FROM documents d WHERE (d.job_id = ? AND NOT (d.kind = 'quote' AND d.id = ?)) OR EXISTS (SELECT 1 FROM document_lines l WHERE l.document_id = d.id AND l.job_id = ?) LIMIT 1").get(id, job.quote_id || 0, id);
  if (doc) throw httpError(400, `${doc.number} belongs to this Job. Delete or move it first.`);
  if (db.prepare("SELECT 1 FROM expenses WHERE job_id = ?").get(id)) throw httpError(400, "This Job has costs recorded. Remove them first.");
  tx(db, () => {
    db.prepare("UPDATE documents SET status = 'accepted', job_id = NULL WHERE kind = 'quote' AND job_id = ?").run(id); // its quote can become a Job again
    // the PO it came from points at the twin Job if there is one, else waits in the inbox again
    const twin = job.customer_po_number && db.prepare("SELECT id FROM jobs WHERE customer_id = ? AND LOWER(TRIM(customer_po_number)) = LOWER(TRIM(?)) AND id != ?").get(job.customer_id, job.customer_po_number, id);
    if (twin) db.prepare("UPDATE inbox_messages SET result_id = ? WHERE result_kind = 'job' AND result_id = ?").run(twin.id, id);
    else db.prepare("UPDATE inbox_messages SET status = 'ready', result_kind = NULL, result_id = NULL WHERE result_kind = 'job' AND result_id = ?").run(id);
    db.prepare("DELETE FROM attachments WHERE entity = 'job' AND entity_id = ?").run(id);
    db.prepare("DELETE FROM comments WHERE entity = 'job' AND entity_id = ?").run(id);
    db.prepare("DELETE FROM job_items WHERE job_id = ?").run(id);
    db.prepare("DELETE FROM jobs WHERE id = ?").run(id);
    log(db, userId, "deleted job", "job", id, job.number);
  });
}

export function updateJob(db, userId, id, input) {
  const job = db.prepare("SELECT * FROM jobs WHERE id = ?").get(id);
  if (!job) throw httpError(404, "Job not found");
  if (job.closed) throw httpError(400, "This Job is closed. A director can reopen it.");
  const po = String(input.customer_po_number ?? job.customer_po_number ?? "").trim();
  const twin = po && db.prepare("SELECT number FROM jobs WHERE customer_id = ? AND LOWER(TRIM(customer_po_number)) = LOWER(?) AND id != ?").get(job.customer_id, po, id);
  if (twin) throw httpError(400, `${twin.number} already has PO ${po}`);
  const newNumber = input.number !== undefined && String(input.number).trim() !== job.number ? String(input.number).trim() : null;
  if (newNumber !== null) {
    if (!newNumber || newNumber.length > 40) throw httpError(400, "Give the Job a number");
    if (db.prepare("SELECT 1 FROM jobs WHERE lower(number) = lower(?) AND id != ?").get(newNumber, id)) throw httpError(400, `${newNumber} is already another Job`);
  }
  // the Job moves to the other company: only while its customer paperwork is still draft (an issued DC or invoice
  // already went out on one company's letterhead and number)
  const company = input.company === undefined ? job.company : companyKey(input.company);
  const kinds = COMPANY_KINDS.filter((k) => k !== "quote").map((k) => `'${k}'`).join(",");
  if (company !== job.company) {
    const out = db.prepare(`SELECT number FROM documents WHERE job_id = ? AND kind IN (${kinds}) AND status NOT IN ('draft','void')`).all(id).map((d) => d.number);
    if (out.length) throw httpError(400, `${out.join(", ")} already went out as ${companyName(db, job.company)}'s, so this Job can't move to ${companyName(db, company)}. Void ${out.length > 1 ? "them" : "it"} first.`);
  }
  tx(db, () => {
    if (company !== job.company) {
      db.prepare("UPDATE jobs SET company = ? WHERE id = ?").run(company, id);
      for (const d of db.prepare(`SELECT id, kind, number FROM documents WHERE job_id = ? AND kind IN (${kinds}) AND status = 'draft'`).all(id)) {
        const n = companyNumber(db, d.kind, d.number, company);
        const free = n === d.number || !db.prepare("SELECT 1 FROM documents WHERE kind = ? AND lower(number) = lower(?)").get(d.kind, n);
        db.prepare("UPDATE documents SET company = ?, number = ? WHERE id = ?").run(company, free ? n : d.number, d.id);
      }
      // the Job's own number gains / loses the "PS" too (unless a new number was typed)
      const jn = companyNumber(db, "job", job.number, company);
      if (!newNumber && jn !== job.number && !db.prepare("SELECT 1 FROM jobs WHERE lower(number) = lower(?) AND id != ?").get(jn, id)) {
        db.prepare("UPDATE jobs SET number = ? WHERE id = ?").run(jn, id);
        db.prepare("UPDATE documents SET reference = ? WHERE job_id = ? AND reference = ?").run(jn, id, job.number);
      }
      log(db, userId, "changed company", "job", id, `${job.number}: ${companyName(db, job.company)} → ${companyName(db, company)}`);
    }
    if (newNumber) {
      db.prepare("UPDATE jobs SET number = ? WHERE id = ?").run(newNumber, id);
      db.prepare("UPDATE documents SET reference = ? WHERE job_id = ? AND reference = ?").run(newNumber, id, job.number);
      log(db, userId, "changed number", "job", id, `${job.number} → ${newNumber}`);
    }
    db.prepare("UPDATE jobs SET customer_po_number=?, customer_po_date=?, required_date=?, delivery_location=?, priority=?, instructions=?, order_source=?, fulfilment_type=? WHERE id=?")
      .run(input.customer_po_number ?? job.customer_po_number, input.customer_po_date ?? job.customer_po_date, input.required_date ?? job.required_date,
        input.delivery_location ?? job.delivery_location, input.priority ?? job.priority, input.instructions ?? job.instructions,
        input.order_source ?? job.order_source, input.fulfilment_type === "direct" ? "direct" : input.fulfilment_type === "stock" ? "stock" : job.fulfilment_type, id);
    if (termsInput(input.payment_terms_days) !== undefined) db.prepare("UPDATE jobs SET payment_terms_days = ? WHERE id = ?").run(termsInput(input.payment_terms_days), id);
    if (input.freight_charge !== undefined) db.prepare("UPDATE jobs SET freight_charge = ? WHERE id = ?").run(Math.max(0, round2(Number(input.freight_charge) || 0)), id);
    if (Array.isArray(input.items)) updateJobItems(db, job, input.items);
    // withholding % corrected on the lines: the Job's invoices expect the new amounts too
    for (const { id: inv } of db.prepare("SELECT id FROM documents WHERE job_id = ? AND kind = 'invoice' AND status != 'void'").all(id)) syncInvoiceWht(db, inv);
    log(db, userId, "updated job", "job", id, job.number);
  });
}

// Correcting a Job's lines: change qty / rate, add lines, remove lines. Whatever is already on a supplier bill,
// a DC or an invoice stays: a line can't go below that, and such a line can't be removed or swapped for another item.
function updateJobItems(db, job, input) {
  const lines = input.filter((i) => i.item_id || i.description);
  if (!lines.length) throw httpError(400, "Add at least one item");
  if (lines.some((i) => !(Number(i.qty) > 0))) throw httpError(400, "Every line needs a quantity above 0");
  if (lines.some((i) => Number(i.sale_rate ?? i.rate) < 0)) throw httpError(400, "A selling rate can't be negative");
  const existing = db.prepare("SELECT ji.*, COALESCE(i.name, ji.description) AS name FROM job_items ji LEFT JOIN items i ON i.id = ji.item_id WHERE ji.job_id = ?").all(job.id);
  const used = { bill: lineTotals(db, job.id, "bill", ["open", "draft"]), dc: lineTotals(db, job.id, "dc", ["issued", "signed", "draft"]), invoice: lineTotals(db, job.id, "invoice", ["open", "draft"]) };
  const taken = (it) => Math.max(used.bill(it).qty, used.dc(it).qty, used.invoice(it).qty);
  const keep = new Set(lines.filter((l) => l.id).map((l) => Number(l.id)));
  for (const it of existing) {
    if (!keep.has(it.id) && taken(it) > 0) throw httpError(400, `${it.name} is already on a bill, DC or invoice, so it can't be removed. Lower its quantity instead.`);
  }
  for (const it of existing) if (!keep.has(it.id)) db.prepare("DELETE FROM job_items WHERE id = ?").run(it.id);
  let addsBuying = false;
  for (const l of lines) {
    const qty = Number(l.qty), rate = Number(l.sale_rate ?? l.rate) || 0, tax = Number(l.tax_rate) || 0;
    const it = l.id && existing.find((x) => x.id === Number(l.id));
    if (it) {
      const t = taken(it);
      const sameItem = (Number(l.item_id) || null) === (it.item_id || null) && (it.item_id || (l.description || null) === (it.description || null));
      if (!sameItem && t > 0) throw httpError(400, `${it.name} is already on a bill, DC or invoice, so it can't be changed to another item`);
      // buying more than the customer ordered is normal (spare / damage): only what was delivered or invoiced is a floor
      const sold = Math.max(used.dc(it).qty, used.invoice(it).qty);
      if (qty < sold - 0.001) throw httpError(400, `${it.name}: ${sold} is already on a DC or invoice to the customer, so the quantity can't go below that`);
      // more than was bought before: back to buying
      const status = qty > it.qty + 0.001 && ["bought", "partial"].includes(it.procurement_status) ? (used.bill(it).qty > 0 ? "partial" : "to_buy") : it.procurement_status;
      if (status !== it.procurement_status) addsBuying = true;
      db.prepare("UPDATE job_items SET item_id = ?, description = ?, qty = ?, sale_rate = ?, tax_rate = ?, procurement_status = ? WHERE id = ?")
        .run(Number(l.item_id) || null, Number(l.item_id) ? null : l.description || null, qty, rate, tax, status, it.id);
      if ("wht_income_pct" in l || "wht_sales_pct" in l) setLineWht(db, it.id, l, job.customer_id);
    } else {
      const ji = db.prepare("INSERT INTO job_items (job_id, item_id, description, qty, sale_rate, tax_rate) VALUES (?, ?, ?, ?, ?, ?)").run(job.id, Number(l.item_id) || null, Number(l.item_id) ? null : l.description || null, qty, rate, tax);
      setLineWht(db, Number(ji.lastInsertRowid), l, job.customer_id);
      addsBuying = true;
    }
  }
  // a new or bigger line after the material was ready sends the Job back to buying (unless goods are already out)
  if (addsBuying && step(job.ops_status) >= step("material_ready") && step(job.ops_status) < step("dispatched")) db.prepare("UPDATE jobs SET ops_status = 'partially_purchased' WHERE id = ?").run(job.id);
  rollupOps(db, job.id);
  syncJobBuying(db, null, job.id);
}

// qty per job_item already on issued DCs / invoices / supplier bills
// the Job a document line belongs to: its own (a bill split across Jobs) or its document's
export const LINE_JOB = "COALESCE(l.job_id, d.job_id)";
// a bill line's cost for its Job: the line before tax, plus its share of the bill's charges less discount
export const LINE_COST = "l.amount * (1 + (d.charges - d.doc_discount) / NULLIF(d.subtotal - d.discount_total, 0))";
export function lineTotals(db, jobId, kind, statuses, excludeDocId = 0) {
  const ph = statuses.map(() => "?").join(",");
  const rows = db.prepare(`SELECT l.item_id, l.description, SUM(l.qty) AS qty, SUM(l.amount) AS amount FROM document_lines l JOIN documents d ON d.id = l.document_id
    WHERE ${LINE_JOB} = ? AND d.kind = ? AND d.status IN (${ph}) AND d.id != ? GROUP BY l.item_id, l.description`).all(jobId, kind, ...statuses, excludeDocId);
  const direct = (ji) => rows.find((r) => (ji.item_id ? r.item_id === ji.item_id : r.description === ji.description)) || { qty: 0, amount: 0 };
  if (kind !== "bill" && kind !== "po") return direct;
  // bought in bulk (Sugar, kg) for a pack line (Sugar 2kg pack): the kg count as packs. Other packs of the same goods
  // count too: Atta 15kg on the customer's PO, bought as a 10kg bag + a 5kg bag → 274 + 274 bags = 274 × 15kg
  // A Job line in the bulk unit itself (Fine Atta, kg) counts the packs bought for it the same way (10kg bags → kg).
  return (ji) => {
    const d = direct(ji);
    if (!ji.item_id) return d;
    const p = packOf(db, ji.item_id), baseId = p ? p.base_id : ji.item_id, size = p ? p.size : 1;
    let kg = 0, amount = 0;
    for (const r of rows) {
      if (!r.item_id || r.item_id === ji.item_id) continue;
      if (r.item_id === baseId) { kg += r.qty; amount += r.amount; continue; }
      const o = packOf(db, r.item_id);
      if (o && o.base_id === baseId) { kg += r.qty * o.size; amount += r.amount; }
    }
    return kg || amount ? { qty: round2(d.qty + kg / size), amount: round2(d.amount + amount) } : d;
  };
}

// lineTotals() pools qty by item across a whole Job, so two job_items of the same item (e.g. a PO that lists
// "Tap Handle" as two separate lines) both resolve to the same pooled figure. Used directly, that double-counts
// when generating new lines per job_item. This hands out the pool once each, in job_item order.
function claimPooled(pooledFn) {
  const claimed = new Map();
  return (ji, cap) => {
    const key = ji.item_id ?? `d:${ji.description}`;
    const already = claimed.get(key) || 0;
    const take = Math.min(cap, Math.max(0, round2(pooledFn(ji).qty - already)));
    claimed.set(key, already + take);
    return take;
  };
}

function purchaseCost(db, jobId, items) {
  const key = (x) => (x.item_id ? `i${x.item_id}` : `d${String(x.description || "").toLowerCase()}`);
  const bills = db.prepare(`SELECT l.item_id, l.description, l.qty, ${LINE_COST} AS cost FROM document_lines l JOIN documents d ON d.id = l.document_id
    WHERE ${LINE_JOB} = ? AND d.kind = 'bill' AND d.status = 'open'`).all(jobId);
  const credits = db.prepare(`SELECT l.item_id, l.description, l.qty, ${LINE_COST} AS cost, d.return_stock FROM document_lines l JOIN documents d ON d.id = l.document_id
    WHERE ${LINE_JOB} = ? AND d.kind = 'vendor_credit' AND d.status = 'open'`).all(jobId);
  const need = new Map();
  for (const i of items) {
    const p = packOf(db, i.item_id);
    const k = p ? `i${p.base_id}` : key(i), q = p ? i.qty * p.size : i.qty;
    need.set(k, (need.get(k) || 0) + q);
  }
  const g = new Map();
  const at = (k) => g.get(k) || g.set(k, { qty: 0, cost: 0, back: 0, less: 0 }).get(k);
  for (const l of bills) { const x = at(key(l)); x.qty += l.qty; x.cost += l.cost || 0; }
  for (const l of credits) { const x = at(key(l)); if (l.return_stock) x.back += l.qty; else x.less += l.cost || 0; }
  let total = 0, stock = 0, other = 0;
  const usedQty = new Map();
  for (const [k, x] of g) {
    const unit = x.qty > 0 ? x.cost / x.qty : 0;
    const kept = Math.max(0, x.qty - x.back);
    // a bill line that is no Job item (sacks, packing material on credit, transport, a one-off) counts in full
    const used = need.has(k) ? Math.min(kept, need.get(k)) : kept;
    usedQty.set(k, used);
    total += used * unit - x.less;
    stock += (kept - used) * unit;
    if (!need.has(k)) other += used * unit - x.less;
  }
  return { purchases: round2(Math.max(0, total)), to_stock: round2(stock), not_items: round2(Math.max(0, other)), billed_qty: (i) => { const p = packOf(db, i.item_id); return p ? (usedQty.get(`i${p.base_id}`) || 0) / p.size : usedQty.get(key(i)) || 0; } };
}

// What one unit of an item in our stock cost us: the last purchase price on the item, else its last supplier bill.
export function stockUnitCost(db, itemId) {
  if (!itemId) return 0;
  const pc = packUnitCost(db, itemId);
  if (pc) return pc.goods; // a pack from stock: its bulk goods (material and labour are counted as packing)
  const rate = db.prepare("SELECT purchase_rate FROM items WHERE id = ?").get(itemId)?.purchase_rate || 0;
  if (rate > 0) return round2(rate);
  const last = db.prepare(`SELECT ${LINE_COST} AS cost, l.qty FROM document_lines l JOIN documents d ON d.id = l.document_id
    WHERE l.item_id = ? AND d.kind = 'bill' AND d.status = 'open' AND l.qty > 0 ORDER BY d.date DESC, d.id DESC LIMIT 1`).get(itemId);
  return last ? round2((last.cost || 0) / last.qty) : 0;
}

// Items a Job takes from our own stock, at cost. The whole qty the Job needs counts from the day it's marked
// "from stock" (not only once delivered), less anything a supplier bill on this Job already covers.
function stockLines(db, items, billedQty) {
  return items.filter((i) => i.procurement_status === "from_stock").map((i) => {
    const qty = round2(Math.max(0, i.qty - billedQty(i)));
    const rate = i.stock_rate > 0 ? i.stock_rate : stockUnitCost(db, i.item_id);
    return { job_item_id: i.id, item_id: i.item_id, name: i.item_name || i.description, unit: i.unit || "", qty, unit_cost: rate, amount: round2(qty * rate), no_cost: qty > 0 && !(rate > 0) };
  }).filter((l) => l.qty > 0);
}

// Director / Accounts correct what a stock item cost for this Job
export function setStockRate(db, userId, jobItemId, rate) {
  const it = db.prepare("SELECT ji.*, j.number FROM job_items ji JOIN jobs j ON j.id = ji.job_id WHERE ji.id = ?").get(jobItemId);
  if (!it) throw httpError(404, "Not found");
  if (it.procurement_status !== "from_stock") throw httpError(400, "Only an item taken from stock has a stock cost");
  const r = Number(rate);
  if (!(r >= 0)) throw httpError(400, "Enter the cost per unit");
  db.prepare("UPDATE job_items SET stock_rate = ? WHERE id = ?").run(round2(r), jobItemId);
  log(db, userId, `set stock cost ${round2(r)}`, "job", it.job_id, `${it.number}: ${it.description || ""}`.trim());
}

// Delivery/loading/carriage charges typed on a supplier bill (its "charges" field) aren't their own line —
// they're spread over the bill's lines by value (see LINE_COST). This breaks that back out per bill, per Job,
// just for visibility: it's already inside purchaseCost()'s total above, not an extra cost to add again.
export function billCharges(db, jobId) {
  const rows = db.prepare(`SELECT d.id, d.number, d.charges, d.charges_label, d.subtotal, d.discount_total, d.doc_discount, c.name AS supplier,
      SUM(l.amount) AS job_amount
    FROM document_lines l JOIN documents d ON d.id = l.document_id JOIN contacts c ON c.id = d.contact_id
    WHERE ${LINE_JOB} = ? AND d.kind = 'bill' AND d.status = 'open' AND d.charges > 0
    GROUP BY d.id`).all(jobId);
  return rows.map((r) => {
    const base = r.subtotal - r.discount_total;
    const factor = base > 0 ? (r.charges - (r.doc_discount || 0)) / base : 0;
    return { document_id: r.id, number: r.number, supplier: r.supplier, label: r.charges_label || "Charges",
      bill_charges: round2(r.charges), job_share: round2(r.job_amount * factor) };
  });
}

export function jobEconomics(db, jobId) {
  const items = db.prepare("SELECT ji.*, i.purchase_rate, i.name AS item_name, i.unit FROM job_items ji LEFT JOIN items i ON i.id = ji.item_id WHERE job_id = ?").all(jobId);
  const freight = db.prepare("SELECT freight_charge FROM jobs WHERE id = ?").get(jobId)?.freight_charge || 0;
  const expected = round2(items.reduce((a, i) => a + i.qty * i.sale_rate, 0) + freight);
  const invoiced = round2(db.prepare("SELECT COALESCE(SUM(subtotal - discount_total - doc_discount + charges), 0) AS v FROM documents WHERE job_id = ? AND kind = 'invoice' AND status = 'open'").get(jobId).v);
  // supplier bills before tax, with their freight / charges and less their discount. Only what the Job needs counts:
  // bought more than ordered (a whole carton for 150 of 180), the rest went into stock and is costed to the Job that uses it.
  // Goods sent back on a vendor credit don't count either; a credit for a rate difference lowers the cost.
  const { purchases, to_stock: toStock, not_items: billedExtras, billed_qty: billedQty } = purchaseCost(db, jobId, items);
  const stock = stockLines(db, items, billedQty);
  const fromStock = round2(stock.reduce((a, l) => a + l.amount, 0));
  const noCost = stock.filter((l) => l.no_cost).map((l) => l.name);
  // marked "bought" but no supplier bill on this Job covers it: its cost is missing, so the profit is too high
  const claimBill = claimPooled(lineTotals(db, jobId, "bill", ["open"]));
  const unbilled = items.filter((i) => i.procurement_status === "bought" && claimBill(i, i.qty) + 0.001 < i.qty).map((i) => i.item_name || i.description);
  const direct = round2(db.prepare("SELECT COALESCE(SUM(amount), 0) AS v FROM expenses WHERE job_id = ?").get(jobId).v);
  // packs: the shopper / pouch and the packing labour, per pack
  const packing = items.map((i) => { const pc = packUnitCost(db, i.item_id); return pc ? { name: i.item_name || i.description, qty: i.qty, material: round2(i.qty * pc.material), labour: round2(i.qty * pc.labour) } : null; }).filter(Boolean);
  // ration bags: the packing material each store issue slip took (shoppers, sacks, stickers)
  const slips = db.prepare("SELECT COALESCE(SUM(material_cost), 0) AS v, COALESCE(SUM(bags), 0) AS b FROM job_packing WHERE job_id = ?").get(jobId);
  if (slips.v > 0) packing.push({ name: "Ration bags: packing material (store issue slips)", qty: round2(slips.b), material: round2(slips.v), labour: 0 });
  const packingCost = round2(packing.reduce((a, p) => a + p.material + p.labour, 0));
  const revenue = invoiced || expected;
  const cost = round2(purchases + fromStock + direct + packingCost);
  return { expected_revenue: expected, invoiced_revenue: invoiced, revenue_basis: invoiced ? "invoiced" : "expected", purchases, bought_for_stock: toStock, billed_extras: billedExtras, stock_cost: fromStock, stock_lines: stock, stock_no_cost: noCost, direct_costs: direct, packing_cost: packingCost, packing, total_cost: cost,
    gross_profit: round2(revenue - cost), margin_pct: revenue ? round2(((revenue - cost) / revenue) * 100) : 0,
    // profit isn't final while anything is still to buy, or nothing bought has a supplier bill yet
    cost_pending: purchases + fromStock === 0 || noCost.length > 0 || unbilled.length > 0 || items.some((i) => ["to_buy", "partial"].includes(i.procurement_status)),
    cost_pending_reason: purchases + fromStock === 0 && !noCost.length ? "no_bill" : items.some((i) => ["to_buy", "partial"].includes(i.procurement_status)) ? "still_buying" : unbilled.length ? "bought_no_bill" : noCost.length ? "no_stock_cost" : null,
    bought_no_bill: unbilled };
}

// One Job, shaped for the viewer's role (see auth.js caps)
export function jobDetail(db, id, can) {
  const job = db.prepare("SELECT j.*, c.name AS customer_name, c.phone AS customer_phone, u.name AS created_by_name FROM jobs j JOIN contacts c ON c.id = j.customer_id LEFT JOIN users u ON u.id = j.created_by WHERE j.id = ?").get(id);
  if (!job) throw httpError(404, "Job not found");
  const items = db.prepare("SELECT ji.*, i.name AS item_name, i.unit, i.stock_qty, i.purchase_rate FROM job_items ji LEFT JOIN items i ON i.id = ji.item_id WHERE job_id = ? ORDER BY ji.id").all(id);
  const delivered = lineTotals(db, id, "dc", ["issued", "signed"]);
  const invoiced = lineTotals(db, id, "invoice", ["open"]);
  const bought = lineTotals(db, id, "bill", ["open", "draft"]);
  const ready = readyQty(db, id);
  const docs = db.prepare(`SELECT d.id, d.kind, d.number, d.date, d.status, d.total, d.submitted_date, d.verified_at, d.signed_at, d.signed_by_name, c.name AS contact_name, ${PAID_SQL} AS paid FROM documents d JOIN contacts c ON c.id = d.contact_id
    WHERE d.job_id = ? OR EXISTS (SELECT 1 FROM document_lines l WHERE l.document_id = d.id AND l.job_id = ?) ORDER BY d.id`).all(id, id)
    .map((d) => ({ ...d, display_status: displayStatus(d, d.paid) })); // a paid bill / invoice shows "paid", not "open"
  // the same item twice on a Job (two "Tap Handle" lines): share its delivered / invoiced / billed total between
  // the lines instead of showing the whole total on each; the last line gets whatever is over
  const lastOf = new Map(items.map((i) => [i.item_id ?? `d:${i.description}`, i.id]));
  const share = (fn) => { const claim = claimPooled(fn); return (i) => round2(claim(i, lastOf.get(i.item_id ?? `d:${i.description}`) === i.id ? Infinity : i.qty)); };
  const dQty = share(delivered), iQty = share(invoiced), bQty = share(bought);
  const out = {
    ...job,
    items: items.map((i) => ({
      id: i.id, item_id: i.item_id, name: i.item_name || i.description, unit: i.unit || "", qty: i.qty, procurement_status: i.procurement_status, stock_qty: i.stock_qty,
      ...(can("sales.read") ? { delivered_qty: dQty(i), invoiced_qty: iQty(i), ready_qty: ready(i) } : { delivered_qty: dQty(i) }),
      ...(can("ops.read") ? { purchased_qty: bQty(i) } : {}),
      ...(can("price.view") ? { sale_rate: i.sale_rate, tax_rate: i.tax_rate, wht_income_pct: i.wht_income_pct, wht_sales_pct: i.wht_sales_pct } : {}),
      ...(can("cost.view") ? { purchase_rate: i.purchase_rate } : {}),
      // a pack is bought as its bulk item (Sugar 2kg pack → Sugar, 2 kg each)
      ...((pk) => (pk ? { pack: { base_id: pk.base_id, size: pk.size, base_rate: can("cost.view") ? db.prepare("SELECT purchase_rate FROM items WHERE id = ?").get(pk.base_id)?.purchase_rate || 0 : undefined } } : {}))(packOf(db, i.item_id)),
    })),
    // each side only sees its own paperwork on the Job (credit notes are Sales', vendor credits Operations')
    documents: docs.filter((d) => DOC_READ[d.kind].some(can)).map((d) => (can("money") ? d : { ...d, paid: undefined })),
    expenses: can("ops.read") ? db.prepare("SELECT e.*, a.name AS account_name FROM expenses e LEFT JOIN accounts a ON a.id = e.account_id WHERE e.job_id = ? ORDER BY e.date").all(id) : [],
    bill_charges: can("ops.read") ? billCharges(db, id) : [],
    economics: can("profit.view") ? jobEconomics(db, id) : null,
    wht: can("price.view") ? jobWht(db, id) : null, // what the customer will withhold, per line
    ration: rationFor(db, job, can),
  };
  if (!can("price.view")) delete out.payment_terms_days; // money terms stay with Sales / Accounts
  if (!can("sales.read")) delete out.customer_phone; // operations only needs who and where
  if (!can("price.view")) delete out.freight_charge; // what the customer pays is a selling price
  return out;
}

function rationFor(db, job, can) {
  const st = RA.rationStatus(db, job);
  if (!st) return null;
  if (!can("price.view")) { delete st.price_per_bag; st.contents = st.contents.map(({ sale_rate, tax_rate, ...c }) => c); }
  if (can("profit.view")) {
    const e = jobEconomics(db, job.id);
    // one bag: its goods at today's purchase rates, plus this order's labour, packing, loading and delivery shared per bag
    const goods = round2(db.prepare("SELECT COALESCE(SUM(ji.qty * COALESCE(i.purchase_rate, 0)), 0) AS v FROM job_items ji LEFT JOIN items i ON i.id = ji.item_id WHERE ji.job_id = ?").get(job.id).v / job.bags);
    // labour, packing etc: paid as direct costs, or billed by a supplier as lines that are no item of the order
    st.direct_costs = round2((e?.direct_costs || 0) + (e?.billed_extras || 0));
    st.goods_cost_per_bag = goods;
    st.other_cost_per_bag = round2(st.direct_costs / job.bags);
    st.cost_per_bag = round2(goods + st.other_cost_per_bag);
  }
  return st;
}

export function jobList(db, { q = "", status = "", scope = "" } = {}) {
  const like = `%${q}%`;
  const rows = db.prepare(`SELECT j.*, c.name AS customer_name,
      (SELECT COUNT(*) FROM job_items WHERE job_id = j.id) AS item_count,
      (SELECT COUNT(*) FROM job_items WHERE job_id = j.id AND procurement_status IN ('to_buy','partial','not_available')) AS to_buy_count,
      (SELECT COUNT(*) FROM documents WHERE job_id = j.id AND kind = 'dc' AND status IN ('issued','signed')) AS dc_count,
      (SELECT COUNT(*) FROM documents WHERE job_id = j.id AND kind = 'dc' AND status = 'signed') AS signed_dc_count,
      (SELECT COUNT(*) FROM documents WHERE job_id = j.id AND kind = 'invoice' AND status = 'open') AS invoice_count,
      (SELECT COUNT(DISTINCT d.id) FROM documents d JOIN document_lines l ON l.document_id = d.id WHERE ${LINE_JOB} = j.id AND d.kind = 'bill') AS bill_count,
      (SELECT COALESCE(SUM(qty), 0) FROM job_items WHERE job_id = j.id) AS ordered_qty,
      (SELECT COALESCE(SUM(l.qty), 0) FROM document_lines l JOIN documents d ON d.id = l.document_id WHERE d.job_id = j.id AND d.kind = 'dc' AND d.status IN ('issued','signed')) AS out_qty,
      (SELECT COALESCE(SUM(l.qty), 0) FROM document_lines l JOIN documents d ON d.id = l.document_id WHERE d.job_id = j.id AND d.kind = 'dc' AND d.status = 'signed') AS signed_qty,
      (SELECT COALESCE(SUM(l.qty), 0) FROM document_lines l JOIN documents d ON d.id = l.document_id WHERE d.job_id = j.id AND d.kind = 'invoice' AND d.status IN ('open','draft')) AS invoiced_qty,
      (SELECT COUNT(*) FROM documents WHERE job_id = j.id AND kind = 'dc' AND status = 'draft') AS draft_dc_count,
      (SELECT MAX(date) FROM documents WHERE job_id = j.id AND kind = 'dc' AND status = 'signed') AS delivered_on,
      (SELECT MAX(date(at)) FROM activity WHERE entity = 'job' AND entity_id = j.id AND action = 'closed job') AS closed_on
    FROM jobs j JOIN contacts c ON c.id = j.customer_id WHERE (j.number LIKE ? OR c.name LIKE ? OR IFNULL(j.customer_po_number, '') LIKE ?
      OR EXISTS (SELECT 1 FROM job_items ji LEFT JOIN items i ON i.id = ji.item_id WHERE ji.job_id = j.id AND (COALESCE(i.name, ji.description) LIKE ? OR IFNULL(i.sku, '') LIKE ?)))
    ORDER BY j.closed, COALESCE(j.required_date, '9999'), j.id DESC LIMIT 500`).all(like, like, like, like, like);
  // searching an item: say which line matched and how much of it the Job has
  const q2 = String(q || "").trim();
  if (q2) {
    const hit = db.prepare(`SELECT ji.job_id, COALESCE(i.name, ji.description) AS name, ji.qty, i.unit FROM job_items ji LEFT JOIN items i ON i.id = ji.item_id
      WHERE COALESCE(i.name, ji.description) LIKE ? OR IFNULL(i.sku, '') LIKE ?`).all(like, like);
    for (const j of rows) { const m = hit.filter((h) => h.job_id === j.id); if (m.length) j.matched_items = m.map((h) => ({ name: h.name, qty: h.qty, unit: h.unit || "" })); }
  }
  return rows.filter((j) => (!status || j.ops_status === status) && (scope !== "active" || !j.closed));
}

// For splitting a supplier bill: which open Jobs still need each item, and how much (not counting the bill being
// edited, so its own lines can be re-matched). Oldest need first.
// What open Jobs still need bought, per line. base_id / left_base: the same need in the bulk unit (Atta 15kg × 10 left →
// 150 kg of Fine Atta), so a bill of 10kg bags or 50kg sacks can be split over the Jobs that need that atta.
export function jobNeeds(db, excludeDocId = 0) {
  const rows = db.prepare(`SELECT ji.id, ji.job_id, ji.item_id, ji.description, ji.qty, j.number, j.customer_po_number, c.name AS customer_name
    FROM job_items ji JOIN jobs j ON j.id = ji.job_id JOIN contacts c ON c.id = j.customer_id
    WHERE ${ACTIVE} AND ji.item_id IS NOT NULL AND ji.procurement_status != 'from_stock' ORDER BY COALESCE(j.required_date, '9999'), j.id, ji.id`).all();
  const billed = new Map();
  const out = [];
  for (const r of rows) {
    if (!billed.has(r.job_id)) billed.set(r.job_id, lineTotals(db, r.job_id, "bill", ["open", "draft"], excludeDocId));
    const left = round2(r.qty - billed.get(r.job_id)(r).qty);
    if (left <= 0.001) continue;
    const p = packOf(db, r.item_id);
    out.push({ job_id: r.job_id, item_id: r.item_id, number: r.number, customer_po_number: r.customer_po_number, customer_name: r.customer_name, left,
      base_id: p ? p.base_id : r.item_id, left_base: round2(left * (p ? p.size : 1)) });
  }
  return out;
}

// What Operations must buy: open lines of active Jobs, grouped by item across Jobs (master procurement list).
// withSale adds each line's selling rate: only for a director's download, never for Operations' screen.
export function procurementList(db, { withSale = false } = {}) {
  const rows = db.prepare(`SELECT ji.id, ji.job_id, ji.item_id, ji.description, ji.qty, ji.procurement_status, ji.sale_rate, j.number AS job_number, j.required_date, j.priority, j.fulfilment_type,
      c.name AS customer_name, i.name AS item_name, i.unit, i.category, i.stock_qty, i.purchase_rate
    FROM job_items ji JOIN jobs j ON j.id = ji.job_id JOIN contacts c ON c.id = j.customer_id LEFT JOIN items i ON i.id = ji.item_id
    WHERE ${ACTIVE} AND ji.procurement_status IN ('to_buy','partial') ORDER BY COALESCE(j.required_date, '9999'), j.id`).all();
  const groups = new Map();
  const billedFor = new Map();
  // purchase orders still open (draft or sent to the supplier, not billed or cancelled), per Job line
  const openPo = db.prepare(`SELECT ${LINE_JOB} AS job_id, l.item_id, l.description, l.qty, d.id, d.number, d.status, c.name AS supplier
    FROM document_lines l JOIN documents d ON d.id = l.document_id JOIN contacts c ON c.id = d.contact_id
    WHERE d.kind = 'po' AND d.status IN ('draft','issued')`).all();
  const sameItem = (p, r) => (r.item_id ? p.item_id === r.item_id : !p.item_id && (p.description || "").toLowerCase() === (r.description || "").toLowerCase());
  for (const r of rows) {
    // what supplier bills for this Job already cover is bought: only the rest is still to buy
    if (!billedFor.has(r.job_id)) billedFor.set(r.job_id, netBought(db, r.job_id));
    r.bought = round2(Math.max(0, Math.min(r.qty, billedFor.get(r.job_id)({ item_id: r.item_id, description: r.description }).qty)));
    r.ordered = r.qty;
    r.qty = round2(r.qty - r.bought);
    if (r.qty <= 0.001) continue;
    // a pack line is bought as its bulk item: "100 × Sugar 2kg pack" is 200 kg of Sugar to buy
    const pk = packOf(db, r.item_id);
    if (pk) {
      const b = db.prepare("SELECT name, unit, category, stock_qty, purchase_rate FROM items WHERE id = ?").get(pk.base_id);
      r.pack = `${round2(r.qty)} × ${r.item_name}`;
      for (const k of ["qty", "ordered", "bought"]) r[k] = round2(r[k] * pk.size);
      Object.assign(r, { item_id: pk.base_id, item_name: b.name, unit: b.unit, category: b.category, stock_qty: b.stock_qty, purchase_rate: b.purchase_rate });
    }
    const key = r.item_id ? `i${r.item_id}` : `d${(r.description || "").toLowerCase()}`;
    const g = groups.get(key) || { key, item_id: r.item_id, name: r.item_name || r.description, unit: r.unit || "", category: r.category || "", stock_qty: r.stock_qty, purchase_rate: r.purchase_rate, total_qty: 0, po_qty: 0, not_ordered_qty: 0,
      // on an open PO for no Job in particular (bought for stock, or not split to Jobs)
      po_unassigned: round2(openPo.filter((p) => !p.job_id && sameItem(p, r)).reduce((t, p) => t + p.qty, 0)), earliest: null, urgent: false, jobs: [] };
    const pos = openPo.filter((p) => p.job_id === r.job_id && sameItem(p, r));
    const poQty = round2(Math.min(r.qty, pos.reduce((t, p) => t + p.qty, 0)));
    r.pos = pos.map((p) => ({ id: p.id, number: p.number, status: p.status, supplier: p.supplier, qty: p.qty }));
    r.po_qty = poQty;
    r.not_ordered = round2(r.qty - poQty);
    g.total_qty = round2(g.total_qty + r.qty);
    g.po_qty = round2(g.po_qty + poQty);
    g.not_ordered_qty = round2(g.not_ordered_qty + r.not_ordered);
    if (r.required_date && (!g.earliest || r.required_date < g.earliest)) g.earliest = r.required_date;
    g.urgent ||= r.priority === "urgent" || (r.required_date && r.required_date <= today());
    g.jobs.push({ job_item_id: r.id, job_id: r.job_id, job_number: r.job_number, customer_name: r.customer_name, qty: r.qty, pack: r.pack || null, ordered: r.ordered, bought: r.bought, required_date: r.required_date, priority: r.priority, status: r.procurement_status, fulfilment_type: r.fulfilment_type, pos: r.pos, po_qty: r.po_qty, not_ordered: r.not_ordered, ...(withSale ? { sale_rate: r.sale_rate } : {}) });
    groups.set(key, g);
  }
  return [...groups.values()].sort((a, b) => (a.earliest || "9999").localeCompare(b.earliest || "9999"));
}

// How much of each Job line can go to the customer now: everything once material is ready; before that, what is
// bought or from stock, and on a partly bought line what supplier bills cover. So the part in hand can go out first.
export function readyQty(db, jobId) {
  const job = db.prepare("SELECT ops_status FROM jobs WHERE id = ?").get(jobId);
  const billed = lineTotals(db, jobId, "bill", ["open", "draft"]);
  const allReady = step(job.ops_status) >= step("material_ready");
  return (it) => (allReady || ["bought", "from_stock"].includes(it.procurement_status) ? it.qty : it.procurement_status === "partial" ? Math.min(it.qty, billed(it).qty) : 0);
}

// Sales: draft customer DC for whatever hasn't been delivered yet
// Quantity rules for a Job's customer paperwork: a DC can't deliver more than was ordered (less what already went out),
// and an invoice can't bill more than was delivered (or ordered, when the Job has no DC).
function jobLineLimits(db, doc, lines) {
  const key = (x) => (x.item_id ? `i${x.item_id}` : `d${(x.description || "").toLowerCase()}`);
  // the same item on two lines of a Job (e.g. 240 bought + 16 from stock) counts as one: their quantities add up
  const byKey = new Map();
  for (const ji of db.prepare("SELECT ji.*, COALESCE(i.name, ji.description) AS name FROM job_items ji LEFT JOIN items i ON i.id = ji.item_id WHERE ji.job_id = ?").all(doc.job_id)) {
    const g = byKey.get(key(ji));
    if (g) { g.qty = round2(g.qty + ji.qty); g.members.push(ji); } else byKey.set(key(ji), { ...ji, members: [ji] });
  }
  const items = [...byKey.values()];
  const sumOther = (kind, statuses) => {
    const rows = db.prepare(`SELECT l.item_id, l.description, SUM(l.qty) AS qty FROM document_lines l JOIN documents d ON d.id = l.document_id
      WHERE d.job_id = ? AND d.kind = ? AND d.status IN (${statuses.map(() => "?").join(",")}) AND d.id != ? GROUP BY l.item_id, l.description`).all(doc.job_id, kind, ...statuses, doc.id || 0);
    return Object.fromEntries(rows.map((r) => [key(r), r.qty]));
  };
  const want = {};
  for (const l of lines) want[key(l)] = round2((want[key(l)] || 0) + Number(l.qty || 0));
  return { items, key, sumOther, want };
}
export function checkDcIssue(db, doc, lines = null, { admin = false } = {}) {
  if (!doc.job_id) return;
  const job = db.prepare("SELECT * FROM jobs WHERE id = ?").get(doc.job_id);
  if (job.closed) throw httpError(400, "This Job is closed");
  const { items, key, sumOther, want } = jobLineLimits(db, doc, lines || db.prepare("SELECT * FROM document_lines WHERE document_id = ?").all(doc.id));
  const out = sumOther("dc", ["issued", "signed"]);
  const ready = readyQty(db, doc.job_id);
  for (const it of items) {
    const left = round2(it.qty - (out[key(it)] || 0));
    if ((want[key(it)] || 0) > left + 0.001) throw httpError(400, `Only ${left} of ${it.name} is left to deliver on this Job`);
    // a director can send goods Operations hasn't marked yet
    const inHand = round2(Math.min(it.qty, it.members.reduce((t, m) => t + ready(m), 0)) - (out[key(it)] || 0));
    if (!admin && (want[key(it)] || 0) > inHand + 0.001) throw httpError(400, inHand > 0 ? `Only ${inHand} of ${it.name} is bought / in hand so far` : `${it.name} isn't bought yet. Operations marks it bought (or the material ready) first.`);
  }
}
// an invoice may come before or after the DC; either way it can't bill more than was ordered / delivered
export function checkInvoiceQty(db, doc, lines) {
  if (!doc.job_id) return;
  const { items, key, sumOther, want } = jobLineLimits(db, doc, lines);
  const delivered = sumOther("dc", ["issued", "signed"]);
  const anyDc = Object.keys(delivered).length > 0;
  const billed = sumOther("invoice", ["open", "draft"]);
  for (const it of items) {
    const cap = round2((anyDc ? delivered[key(it)] || 0 : it.qty) - (billed[key(it)] || 0));
    if ((want[key(it)] || 0) > cap + 0.001) throw httpError(400, `Only ${Math.max(0, cap)} of ${it.name} is left to invoice (${anyDc ? "delivered" : "ordered"} on this Job)`);
  }
}
// a DC that went out can't be voided or deleted if the Job has already invoiced those goods
export function checkDcRemoval(db, doc) {
  if (!doc.job_id || !["issued", "signed"].includes(doc.status)) return;
  // removing it may not leave invoiced goods undelivered (an invoice made ahead of the deliveries is fine)
  const short = dcShortfall(db, doc, []);
  if (short) throw httpError(400, `${short} on this delivery challan is already invoiced. Void the invoice (or make a credit note) first.`);
}

// "Material arrived" does DC + invoice together: make sure both will work before the DC goes out
export function deliverPrecheck(db, jobId) {
  const job = db.prepare("SELECT * FROM jobs WHERE id = ?").get(jobId);
  if (!job) throw httpError(404, "Job not found");
  if (job.closed) throw httpError(400, "This Job is closed");
  const draft = db.prepare("SELECT number, kind FROM documents WHERE job_id = ? AND kind IN ('dc','invoice') AND status = 'draft'").get(jobId);
  if (draft) throw httpError(400, `${draft.number} is already a draft ${draft.kind === "dc" ? "delivery challan" : "invoice"} for this Job. Issue or delete it first.`);
  if (RA.isRation(job)) {
    if (RA.bagsAllowed(db, job, "dc") <= 0) throw httpError(400, "No packed bags are waiting to go out. Record the packing first.");
    if (RA.bagsAllowed(db, job, "invoice") <= 0 && RA.rationStatus(db, job).invoiced >= job.bags - 0.001) throw httpError(400, "This order is already fully invoiced. Use 'Create DC' to send the bags.");
    return;
  }
  const items = db.prepare("SELECT * FROM job_items WHERE job_id = ?").all(jobId);
  const delivered = lineTotals(db, jobId, "dc", ["issued", "signed"]);
  const invoiced = lineTotals(db, jobId, "invoice", ["open"]);
  const ready = readyQty(db, jobId);
  if (!items.some((i) => i.qty - delivered(i).qty > 0.001)) throw httpError(400, "Everything on this Job has already been delivered");
  if (!items.some((i) => ready(i) - delivered(i).qty > 0.001)) throw httpError(400, "Nothing more is bought / in hand yet. Operations marks items bought (or the material ready) first.");
  if (items.every((i) => invoiced(i).qty >= i.qty - 0.001)) throw httpError(400, "This Job is already fully invoiced. Use 'Create DC' to send the goods.");
}

export function dcFromJob(db, userId, jobId, { admin = false, bags, point_id, show_as } = {}) {
  const job = db.prepare("SELECT * FROM jobs WHERE id = ?").get(jobId);
  if (!job) throw httpError(404, "Job not found");
  if (RA.isRation(job)) {
    if (job.closed) throw httpError(400, "This Job is closed");
    const points = RA.deliveryPoints(db, jobId);
    const point = point_id ? points.find((p) => p.id === Number(point_id)) : points.length === 1 ? points[0] : null;
    if (point_id && !point) throw httpError(400, "That delivery point isn't on this Job");
    if (!point && points.length > 1) throw httpError(400, "This order has several delivery points. Pick which one this DC is for.");
    // several points can each have a draft DC at the same time; one point (or an order without points) one at a time
    const draft = db.prepare(`SELECT number FROM documents WHERE job_id = ? AND kind = 'dc' AND status = 'draft' AND ${point ? "delivery_point_id = ?" : "delivery_point_id IS NULL"}`).get(...(point ? [jobId, point.id] : [jobId]));
    if (draft) throw httpError(400, `${draft.number} is already a draft delivery challan${point ? ` for ${point.name}` : ""}. Issue or delete it first.`);
    let allowed = RA.bagsAllowed(db, job, "dc", { admin });
    if (allowed <= 0) throw httpError(400, "No packed bags are waiting to go out. Record the packing first.");
    if (point?.left !== null && point?.left !== undefined) {
      if (point.left <= 0) throw httpError(400, `${point.name} already has all its ${point.bags} bags`);
      allowed = Math.min(allowed, point.left);
    }
    const n = round2(Number(bags) || allowed);
    if (n > allowed + 0.001) throw httpError(400, point?.left !== null && point?.left !== undefined && point.left < RA.bagsAllowed(db, job, "dc", { admin }) ? `${point.name} needs only ${point.left} more bags` : `Only ${allowed} packed bags are left to send`);
    const id = saveDocument(db, userId, { kind: "dc", contact_id: job.customer_id, job_id: jobId, status: "draft", reference: job.customer_po_number || job.number, lines: RA.bagLines(db, job, n).map((l) => ({ ...l, rate: 0 })) });
    RA.markBags(db, id, n, job.kit_name, show_as);
    if (point) db.prepare("UPDATE documents SET delivery_point_id = ?, deliver_to = ? WHERE id = ?").run(point.id, RA.pointLabel(point), id);
    return id;
  }
  const draft = db.prepare("SELECT number FROM documents WHERE job_id = ? AND kind = 'dc' AND status = 'draft'").get(jobId);
  if (draft) throw httpError(400, `${draft.number} is already a draft delivery challan for this Job. Issue or delete it first.`);
  const items = db.prepare("SELECT * FROM job_items WHERE job_id = ?").all(jobId);
  const delivered = lineTotals(db, jobId, "dc", ["issued", "signed"]);
  if (job.closed) throw httpError(400, "This Job is closed");
  if (!items.some((i) => i.qty - delivered(i).qty > 0.001)) throw httpError(400, "Everything on this Job has already been delivered");
  // what's in hand and not yet delivered (a director may draft the whole rest)
  const ready = readyQty(db, jobId);
  const claimDelivered = claimPooled(delivered);
  const lines = items.map((i) => {
    const own = admin ? i.qty : ready(i);
    return { item_id: i.item_id, description: i.description, qty: round2(own - claimDelivered(i, own)), rate: 0 };
  }).filter((l) => l.qty > 0);
  if (lines.length === 0) throw httpError(400, "Nothing more is bought / in hand yet. Operations marks items bought (or the material ready) first.");
  return saveDocument(db, userId, { kind: "dc", contact_id: job.customer_id, job_id: jobId, status: "draft", reference: job.customer_po_number || job.number, lines });
}

// Sales: draft invoice for delivered-but-not-invoiced quantities (or the whole Job when nothing has a DC yet)
// the DCs an invoice bills: the Job's sent DCs that no other invoice has billed yet
const splitNumbers = (s) => String(s || "").split(",").map((x) => x.trim()).filter(Boolean);
function unbilledDcs(db, jobId) {
  const billed = new Set(db.prepare("SELECT dc_numbers FROM documents WHERE job_id = ? AND kind = 'invoice' AND status != 'void' AND dc_numbers IS NOT NULL").all(jobId).flatMap((r) => splitNumbers(r.dc_numbers)));
  return db.prepare("SELECT number FROM documents WHERE job_id = ? AND kind = 'dc' AND status IN ('issued','signed') ORDER BY id").all(jobId).map((x) => x.number).filter((n) => !billed.has(n));
}
const noteDcs = (db, invoiceId, jobId) => { const dcs = unbilledDcs(db, jobId); if (dcs.length) db.prepare("UPDATE documents SET dc_numbers = ? WHERE id = ?").run(dcs.join(", "), invoiceId); return invoiceId; };

// The Job's sent DCs that no invoice covers yet. A DC is covered once an invoice names it (even if the invoice's qty was
// corrected a little, e.g. 3 delivered, 2.7 billed); an invoice from before DC numbers were kept covers the DCs made before it.
export function uninvoicedDcs(db, jobId, statuses = ["issued", "signed"]) {
  const invoices = db.prepare("SELECT id, dc_numbers FROM documents WHERE job_id = ? AND kind = 'invoice' AND status IN ('open','draft')").all(jobId);
  const named = new Set(invoices.flatMap((i) => splitNumbers(i.dc_numbers)));
  const legacy = Math.max(0, ...invoices.filter((i) => i.dc_numbers == null).map((i) => i.id));
  return db.prepare(`SELECT id, number, date, status FROM documents WHERE job_id = ? AND kind = 'dc' AND status IN (${statuses.map(() => "?").join(",")}) ORDER BY date, id`).all(jobId, ...statuses)
    .filter((d) => !named.has(d.number) && d.id > legacy);
}

// "DC: …" on an invoice and "Invoice: …" on a DC. Invoices made before this was kept show all the Job's sent DCs.
export function linkedNumbers(db, d) {
  if (!d.job_id || !["invoice", "dc"].includes(d.kind)) return [];
  if (d.kind === "invoice") return d.dc_numbers != null ? splitNumbers(d.dc_numbers)
    : db.prepare("SELECT number FROM documents WHERE job_id = ? AND kind = 'dc' AND status IN ('issued','signed') ORDER BY id").all(d.job_id).map((x) => x.number);
  const invoices = db.prepare("SELECT number, dc_numbers FROM documents WHERE job_id = ? AND kind = 'invoice' AND status = 'open' ORDER BY id").all(d.job_id);
  const mine = invoices.filter((i) => splitNumbers(i.dc_numbers).includes(d.number));
  return (mine.length ? mine : invoices.filter((i) => i.dc_numbers == null)).map((i) => i.number);
}

// the freight the customer pays (on the Job) goes on the Job's first invoice as its delivery charge
function freightFor(db, job) {
  if (!(job.freight_charge > 0)) return {};
  const done = db.prepare("SELECT 1 FROM documents WHERE job_id = ? AND kind = 'invoice' AND status != 'void' AND charges > 0").get(job.id);
  return done ? {} : { charges: job.freight_charge, charges_label: "Freight" };
}

export function invoiceFromJob(db, userId, jobId, { bags, show_as } = {}) {
  const job = db.prepare("SELECT * FROM jobs WHERE id = ?").get(jobId);
  if (!job) throw httpError(404, "Job not found");
  const draft = db.prepare("SELECT number FROM documents WHERE job_id = ? AND kind = 'invoice' AND status = 'draft'").get(jobId);
  if (draft) throw httpError(400, `${draft.number} is already a draft invoice for this Job. Issue or delete it first.`);
  if (RA.isRation(job)) {
    if (job.closed) throw httpError(400, "This Job is closed");
    const allowed = RA.bagsAllowed(db, job, "invoice");
    const n = round2(Number(bags) || allowed);
    if (allowed <= 0) throw httpError(400, "Every bag sent is already invoiced");
    if (n > allowed + 0.001) throw httpError(400, `Only ${allowed} bags are left to invoice`);
    const days = jobTermsDays(db, job);
    const id = saveDocument(db, userId, { kind: "invoice", contact_id: job.customer_id, job_id: jobId, status: "draft", credit_days: days, due_date: new Date(Date.now() + days * 864e5).toISOString().slice(0, 10), reference: job.customer_po_number || job.number, lines: RA.bagLines(db, job, n), ...freightFor(db, job) });
    RA.markBags(db, id, n, job.kit_name, show_as);
    syncInvoiceWht(db, id);
    return noteDcs(db, id, jobId);
  }
  const items = db.prepare("SELECT * FROM job_items WHERE job_id = ?").all(jobId);
  const delivered = lineTotals(db, jobId, "dc", ["issued", "signed"]);
  const invoiced = lineTotals(db, jobId, "invoice", ["open", "draft"]);
  const anyDc = items.some((i) => delivered(i).qty > 0);
  if (job.closed) throw httpError(400, "This Job is closed");
  // the eligible-to-invoice pool per item, less what's already invoiced, split fairly across duplicate job_items
  const eligible = (ji) => ({ qty: round2((anyDc ? delivered(ji).qty : ji.qty) - invoiced(ji).qty) });
  const claimEligible = claimPooled(eligible);
  const lines = items
    .map((i) => ({ item_id: i.item_id, description: i.description, qty: claimEligible(i, i.qty), rate: i.sale_rate, tax_rate: i.tax_rate }))
    .filter((l) => l.qty > 0);
  if (lines.length === 0) throw httpError(400, anyDc ? "Everything delivered is already invoiced" : "Nothing left to invoice");
  const days = jobTermsDays(db, job);
  const due = new Date(Date.now() + days * 864e5).toISOString().slice(0, 10);
  const invId = saveDocument(db, userId, { kind: "invoice", contact_id: job.customer_id, job_id: jobId, status: "draft", credit_days: days, due_date: due, reference: job.customer_po_number || job.number, lines, ...freightFor(db, job) });
  syncInvoiceWht(db, invId);
  return noteDcs(db, invId, jobId);
}

// The Job's delivery status follows its DCs: a signed DC = delivered, an issued one = dispatched.
// When a DC is deleted, voided or taken back to draft (removed), the Job steps back too (to material ready if no DC is out).
// Operations may also mark a Job dispatched by hand before any DC exists; that is left alone unless a DC was removed.
export function syncJobDelivery(db, jobId, { removed = false } = {}) {
  const job = db.prepare("SELECT ops_status, closed FROM jobs WHERE id = ?").get(jobId);
  if (!job || job.closed) return;
  const n = (status) => db.prepare("SELECT COUNT(*) AS n FROM documents WHERE job_id = ? AND kind = 'dc' AND status = ?").get(jobId, status).n;
  const signed = n("signed"), issued = n("issued");
  const signedFor = lineTotals(db, jobId, "dc", ["signed"]);
  const allSigned = signed > 0 && db.prepare("SELECT * FROM job_items WHERE job_id = ?").all(jobId).every((i) => signedFor(i).qty >= i.qty - 0.001);
  let next = job.ops_status;
  // a part delivery leaves the Job at dispatched, so the rest still shows up as to deliver
  if (allSigned) next = "delivered";
  else if (signed) next = job.ops_status === "delivered" || step(job.ops_status) < step("dispatched") ? "dispatched" : job.ops_status;
  else if (issued) next = step(job.ops_status) < step("dispatched") || job.ops_status === "delivered" ? "dispatched" : job.ops_status;
  else if (job.ops_status === "delivered" || (removed && job.ops_status === "dispatched")) next = "material_ready";
  if (next !== job.ops_status) db.prepare("UPDATE jobs SET ops_status = ? WHERE id = ?").run(next, jobId);
}

export function signDc(db, userId, id, { name, date }) {
  const d = db.prepare("SELECT * FROM documents WHERE id = ? AND kind = 'dc'").get(id);
  if (!d) throw httpError(404, "DC not found");
  if (d.status !== "issued") throw httpError(400, "Issue the DC before marking it signed");
  db.prepare("UPDATE documents SET status = 'signed', signed_at = ?, signed_by_name = ? WHERE id = ?").run(date || today(), name || null, id);
  if (d.job_id) syncJobDelivery(db, d.job_id);
  log(db, userId, "received signed DC", "dc", id, d.number);
}

export function closeJob(db, userId, id, closed = true) {
  const job = db.prepare("SELECT * FROM jobs WHERE id = ?").get(id);
  if (!job) throw httpError(404, "Job not found");
  if (closed) {
    const drafts = db.prepare("SELECT number FROM documents WHERE job_id = ? AND status = 'draft' AND kind IN ('dc','invoice','bill','po')").all(id).map((d) => d.number);
    if (drafts.length) throw httpError(400, `Finish or delete the drafts first: ${drafts.join(", ")}`);
  }
  db.prepare("UPDATE jobs SET closed = ? WHERE id = ?").run(closed ? 1 : 0, id);
  log(db, userId, closed ? "closed job" : "reopened job", "job", id, job.number);
}
