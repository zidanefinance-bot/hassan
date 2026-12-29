import { test } from "node:test";
import assert from "node:assert/strict";
import { openDb } from "./db.js";
import * as B from "./books.js";
import * as R from "./reports.js";
import { createApp } from "./app.js";
import { ensureAdmin, seedDemo } from "./seed.js";
import * as J from "./jobs.js";
import * as I from "./items.js";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

function fresh() {
  const db = openDb(":memory:");
  db.prepare("INSERT INTO users (id, name, email, role, password_hash) VALUES (1, 'T', 't@x.pk', 'director', 'x:y')").run();
  const c = Number(db.prepare("INSERT INTO contacts (type, name) VALUES ('customer', 'Cust')").run().lastInsertRowid);
  const s = Number(db.prepare("INSERT INTO contacts (type, name) VALUES ('supplier', 'Sup')").run().lastInsertRowid);
  const i = Number(db.prepare("INSERT INTO items (name, purchase_rate, sale_rate) VALUES ('Atta', 100, 120)").run().lastInsertRowid);
  return { db, c, s, i };
}

test("line totals: discount before tax", () => {
  const r = B.computeLines([{ qty: 10, rate: 100, discount_pct: 10, tax_rate: 18 }, { qty: 1, rate: 50 }]);
  assert.equal(r.subtotal, 1050);
  assert.equal(r.discount_total, 100);
  assert.equal(r.tax_total, 162);
  assert.equal(r.total, 1112);
});

test("bills add stock and update cost, invoices remove stock, void restores it", () => {
  const { db, c, s, i } = fresh();
  B.saveDocument(db, 1, { kind: "bill", contact_id: s, status: "open", lines: [{ item_id: i, qty: 50, rate: 90 }] });
  let item = db.prepare("SELECT * FROM items WHERE id = ?").get(i);
  assert.equal(item.stock_qty, 50);
  assert.equal(item.purchase_rate, 90);
  const inv = B.saveDocument(db, 1, { kind: "invoice", contact_id: c, status: "draft", lines: [{ item_id: i, qty: 20, rate: 120 }] });
  assert.equal(db.prepare("SELECT stock_qty FROM items WHERE id = ?").get(i).stock_qty, 50, "drafts don't move stock");
  B.setStatus(db, 1, inv, "open");
  assert.equal(db.prepare("SELECT stock_qty FROM items WHERE id = ?").get(i).stock_qty, 30);
  assert.equal(db.prepare("SELECT cost_rate FROM document_lines WHERE document_id = ?").get(inv).cost_rate, 90, "COGS uses cost at time of sale");
  B.saveDocument(db, 1, { kind: "invoice", contact_id: c, status: "open", lines: [{ item_id: i, qty: 5, rate: 120 }] }, inv);
  assert.equal(db.prepare("SELECT stock_qty FROM items WHERE id = ?").get(i).stock_qty, 45, "editing re-applies stock");
  B.setStatus(db, 1, inv, "void");
  assert.equal(db.prepare("SELECT stock_qty FROM items WHERE id = ?").get(i).stock_qty, 50);
});

test("payments drive paid/partial/overdue and can't exceed balance", () => {
  const { db, c, i } = fresh();
  const inv = B.saveDocument(db, 1, { kind: "invoice", contact_id: c, status: "open", due_date: "2000-01-01", lines: [{ item_id: i, qty: 10, rate: 100 }] });
  const doc = () => db.prepare("SELECT * FROM documents WHERE id = ?").get(inv);
  assert.equal(B.displayStatus(doc(), 0), "overdue");
  B.recordPayment(db, 1, { direction: "in", document_id: inv, amount: 400 });
  assert.equal(B.displayStatus(doc(), B.paidAmount(db, inv), "1999-12-01"), "partial");
  const extra = B.recordPayment(db, 1, { direction: "in", document_id: inv, amount: 700 });
  assert.equal(B.displayStatus(doc(), B.paidAmount(db, inv)), "paid");
  assert.equal(B.unusedAmount(db, extra), 100, "overpayment stays as customer advance");
  assert.throws(() => B.setStatus(db, 1, inv, "void"), /Payments are applied/);
});

test("Job flow: quote → Job → DC moves stock → invoice doesn't move it again → economics", () => {
  const { db, c, s: sup, i } = fresh();
  db.prepare("UPDATE items SET stock_qty = 100 WHERE id = ?").run(i);
  const q = B.saveDocument(db, 1, { kind: "quote", contact_id: c, status: "accepted", lines: [{ item_id: i, qty: 10, rate: 120 }] });
  const job = J.jobFromQuote(db, 1, q, { required_date: "2030-01-01" });
  assert.equal(db.prepare("SELECT status FROM documents WHERE id = ?").get(q).status, "converted");
  assert.equal(db.prepare("SELECT number FROM jobs WHERE id = ?").get(job).number, "JOB-00001");
  assert.throws(() => J.jobFromQuote(db, 1, q), /already exists/);
  B.saveDocument(db, 1, { kind: "bill", contact_id: sup, job_id: job, status: "open", lines: [{ item_id: i, qty: 10, rate: 95 }] });
  assert.equal(db.prepare("SELECT stock_qty FROM items WHERE id = ?").get(i).stock_qty, 110);
  const ji = db.prepare("SELECT id FROM job_items WHERE job_id = ?").get(job).id;
  assert.throws(() => J.dcFromJob(db, 1, job), /Nothing more is bought/, "no DC for goods Operations hasn't marked bought / ready");
  J.setItemProcurement(db, 1, ji, "bought");
  assert.equal(db.prepare("SELECT ops_status FROM jobs WHERE id = ?").get(job).ops_status, "purchase_complete");
  J.setOpsStatus(db, 1, job, "material_ready");
  const dc = J.dcFromJob(db, 1, job);
  B.setStatus(db, 1, dc, "issued");
  assert.equal(db.prepare("SELECT stock_qty FROM items WHERE id = ?").get(i).stock_qty, 100, "DC takes stock out");
  assert.throws(() => J.dcFromJob(db, 1, job), /already been delivered/);
  J.signDc(db, 1, dc, { name: "Store" });
  assert.equal(db.prepare("SELECT ops_status FROM jobs WHERE id = ?").get(job).ops_status, "delivered");
  const inv = J.invoiceFromJob(db, 1, job);
  B.setStatus(db, 1, inv, "open");
  assert.equal(db.prepare("SELECT stock_qty FROM items WHERE id = ?").get(i).stock_qty, 100, "Job invoice doesn't move stock again");
  assert.equal(db.prepare("SELECT total FROM documents WHERE id = ?").get(inv).total, 1200);
  db.prepare("INSERT INTO expenses (date, category, amount, job_id) VALUES ('2030-01-01', 'Freight', 50, ?)").run(job);
  const e = J.jobEconomics(db, job);
  assert.equal(e.total_cost, 1000);
  assert.equal(e.gross_profit, 200);
});

test("direct-delivery Jobs never touch warehouse stock", () => {
  const { db, c, s: sup, i } = fresh();
  const job = J.createJob(db, 1, { customer_id: c, fulfilment_type: "direct", items: [{ item_id: i, qty: 5, sale_rate: 120 }] });
  B.saveDocument(db, 1, { kind: "bill", contact_id: sup, job_id: job, status: "open", lines: [{ item_id: i, qty: 5, rate: 90 }] });
  J.setItemProcurement(db, 1, db.prepare("SELECT id FROM job_items WHERE job_id = ?").get(job).id, "bought");
  J.setOpsStatus(db, 1, job, "material_ready");
  const dc = J.dcFromJob(db, 1, job);
  B.setStatus(db, 1, dc, "issued");
  assert.equal(db.prepare("SELECT stock_qty FROM items WHERE id = ?").get(i).stock_qty, 0);
});

test("procurement list groups the same item across Jobs", () => {
  const { db, c, i } = fresh();
  J.createJob(db, 1, { customer_id: c, items: [{ item_id: i, qty: 500 }] });
  J.createJob(db, 1, { customer_id: c, items: [{ item_id: i, qty: 250 }, { description: "Harpic 500ml", qty: 300 }] });
  const list = J.procurementList(db);
  const atta = list.find((g) => g.item_id === i);
  assert.equal(atta.total_qty, 750);
  assert.equal(atta.jobs.length, 2);
  assert.ok(list.find((g) => g.name === "Harpic 500ml"));
});

test("P&L, receivables and demo seed hang together", () => {
  const db = openDb(":memory:");
  ensureAdmin(db);
  seedDemo(db);
  const pnl = R.profitAndLoss(db, "2000-01-01", "2999-12-31");
  assert.ok(pnl.revenue > 0 && pnl.cogs > 0 && pnl.cogs < pnl.revenue);
  assert.equal(pnl.net_profit, B.round2(pnl.revenue - pnl.cogs - pnl.expenses));
  const rec = R.receivables(db);
  assert.equal(rec.total, B.round2(rec.documents.reduce((a, d) => a + d.balance, 0)));
});

test("API: role boundaries are enforced on the server", async () => {
  const db = openDb(":memory:");
  const director = ensureAdmin(db);
  seedDemo(db);
  const server = createApp(db).listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const login = async (email, password) => {
    const r = await fetch(`${base}/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }) });
    assert.equal(r.status, 200, email);
    const cookie = r.headers.get("set-cookie").split(";")[0];
    return (path, opts = {}) => fetch(`${base}${path}`, { ...opts, headers: { "content-type": "application/json", "x-reason": "test", cookie } });
  };
  try {
    assert.equal((await fetch(`${base}/items`)).status, 401);
    const [dir, sales, ops, buyer, acc] = await Promise.all([login(director.email, director.password), ...["sales", "operations", "purchaser", "accounts"].map((r) => login(`${r}@zidane.com.pk`, "demo1234"))]);
    // Sales: customer side only, no costs
    assert.equal((await sales("/documents?kind=invoice")).status, 200);
    assert.equal((await sales("/documents?kind=bill")).status, 403);
    assert.equal((await sales("/payments", { method: "POST", body: JSON.stringify({ direction: "in", contact_id: 1, amount: 5 }) })).status, 403, "sales can't post receipts");
    assert.equal((await (await sales("/items")).json())[0].purchase_rate, undefined, "sales doesn't see purchase cost");
    assert.equal((await (await sales("/jobs/1")).json()).economics, null, "sales doesn't see job profit");
    // Operations: fulfilment and cost side, never the customer invoice or selling rates
    assert.equal((await ops("/documents?kind=invoice")).status, 403);
    assert.equal((await ops("/jobs/1/invoice", { method: "POST" })).status, 403);
    assert.equal((await (await ops("/items")).json())[0].sale_rate, undefined, "ops doesn't see selling rate");
    const opJob = await (await ops("/jobs/1")).json();
    assert.equal(opJob.items[0].sale_rate, undefined);
    assert.ok(opJob.documents.every((d) => ["po", "bill"].includes(d.kind)), "ops sees only purchase documents on a Job");
    // Purchaser: can buy, can't change fulfilment status or see money
    assert.equal((await buyer("/procurement")).status, 200);
    assert.equal((await buyer("/jobs/2/ops-status", { method: "POST", body: JSON.stringify({ status: "material_ready" }) })).status, 403);
    // Accounts: money and verification, can't edit sales documents
    assert.equal((await acc("/payments?direction=in")).status, 200);
    assert.equal((await acc("/documents", { method: "POST", body: JSON.stringify({ kind: "invoice", contact_id: 1, lines: [{ qty: 1, rate: 1 }] }) })).status, 403);
    assert.ok((await (await acc("/jobs/1")).json()).economics, "accounts sees job economics");
    // Director: everything
    assert.equal((await dir("/reports/job-profit")).status, 200);
    assert.equal((await sales("/reports/job-profit")).status, 403);
  } finally {
    server.close();
  }
});

test("item 360: transactions, rate history, last rate, change log and CSV import", async () => {
  const I = await import("./items.js");
  const { db, c, s: sup, i } = fresh();
  const all = () => true;
  B.saveDocument(db, 1, { kind: "bill", contact_id: sup, status: "open", lines: [{ item_id: i, qty: 10, rate: 90 }] });
  B.saveDocument(db, 1, { kind: "bill", contact_id: sup, status: "open", lines: [{ item_id: i, qty: 10, rate: 100 }] });
  B.saveDocument(db, 1, { kind: "invoice", contact_id: c, status: "open", lines: [{ item_id: i, qty: 5, rate: 130, discount_pct: 10 }] });
  assert.equal(I.itemTransactions(db, i, all).length, 3);
  const salesOnly = (p) => ["sales.read", "price.view"].includes(p);
  const tSales = I.itemTransactions(db, i, salesOnly);
  assert.ok(tSales.every((t) => t.kind === "invoice"), "sales sees only customer-side documents");
  const r = I.itemRates(db, i, all);
  assert.equal(r.purchase.last.rate, 100);
  assert.equal(r.purchase.avg_90, 95);
  assert.equal(r.sales.last.rate, 117);
  assert.equal(I.itemRates(db, i, salesOnly).purchase, undefined, "no purchase rates for sales");
  assert.equal(I.lastRate(db, i, c, "sale", all).rate, 117);
  const before = db.prepare("SELECT * FROM items WHERE id = ?").get(i);
  I.logItemChanges(db, 1, before, { ...before, sale_rate: 125 }, all);
  assert.match(I.itemHistory(db, i)[0].summary, /selling rate: 120 → 125/);
  I.logItemChanges(db, 1, before, { ...before, purchase_rate: 99 }, all);
  assert.equal(I.itemHistory(db, i, salesOnly).filter((a) => /purchase rate/.test(a.summary)).length, 0, "sales never sees cost changes");
  const moves = I.shapeMoves([{ reason: "bill BILL-00001", document_kind: "bill", document_id: 1 }], salesOnly);
  assert.equal(moves[0].reason, "purchase received");
  const res = I.importItems(db, 1, [{ "Item Name": "Atta", Rate: "125", "Purchase Rate": "101" }, { "Item Name": "Sugar 1kg", SKU: "SUG-1", Rate: "Rs 155", "Opening Stock": "40", Unit: "kg" }, { Rate: "1" }], all);
  assert.deepEqual(res, { created: 1, updated: 1, skipped: 1 });
  const sugar = db.prepare("SELECT * FROM items WHERE sku = 'SUG-1'").get();
  assert.equal(sugar.sale_rate, 155);
  assert.equal(sugar.stock_qty, 40);
});

test("advances: receive ahead, apply later; split one payment across invoices; unapply; statement", () => {
  const { db, c, s: sup, i } = fresh();
  const inv1 = B.saveDocument(db, 1, { kind: "invoice", contact_id: c, status: "open", date: "2030-01-05", lines: [{ item_id: i, qty: 10, rate: 100 }] });
  const inv2 = B.saveDocument(db, 1, { kind: "invoice", contact_id: c, status: "open", date: "2030-01-10", lines: [{ item_id: i, qty: 5, rate: 100 }] });
  // advance with nothing applied
  const adv = B.recordPayment(db, 1, { direction: "in", contact_id: c, amount: 800, date: "2030-01-01" });
  assert.equal(db.prepare("SELECT number FROM payments WHERE id = ?").get(adv).number, "RCPT-00001");
  assert.equal(B.contactCredits(db, c)[0].unused, 800);
  B.applyCredits(db, 1, inv1, [{ payment_id: adv, amount: 800 }]);
  assert.equal(B.paidAmount(db, inv1), 800);
  assert.equal(B.contactCredits(db, c).length, 0);
  assert.throws(() => B.applyCredits(db, 1, inv2, [{ payment_id: adv, amount: 1 }]), /doesn't have that much left/);
  // one payment split across both invoices, with the rest as advance
  const p2 = B.recordPayment(db, 1, { direction: "in", contact_id: c, amount: 1000, date: "2030-01-12", allocations: [{ document_id: inv1, amount: 200 }, { document_id: inv2, amount: 500 }] });
  assert.equal(B.unusedAmount(db, p2), 300);
  assert.throws(() => B.recordPayment(db, 1, { direction: "in", contact_id: c, amount: 10, allocations: [{ document_id: inv1, amount: 20 }] }), /more than the payment/);
  // a supplier payment can't touch a customer invoice
  const sp = B.recordPayment(db, 1, { direction: "out", contact_id: sup, amount: 50 });
  assert.throws(() => B.applyCredits(db, 1, inv1, [{ payment_id: sp, amount: 10 }]), /different contact|Customer receipts/);
  // unapply puts money back on credit
  const alloc = db.prepare("SELECT id FROM payment_allocations WHERE payment_id = ? AND document_id = ?").get(p2, inv2).id;
  B.removeAllocation(db, 1, alloc);
  assert.equal(B.unusedAmount(db, p2), 800);
  // statement: 1000 + 500 charged, 800 + 1000 received → customer is 300 in credit
  const st = B.statement(db, c);
  assert.equal(st.closing, -300);
  assert.equal(st.rows.length, 4);
  const jan = B.statement(db, c, "2030-01-06");
  assert.equal(jan.opening, 200, "opening balance carries entries before the period");
});

test("credit notes and vendor credits: return stock, apply, refund, void rules; clone; extras; credit limit", () => {
  const { db, c, s: sup, i } = fresh();
  db.prepare("UPDATE items SET stock_qty = 50 WHERE id = ?").run(i);
  // invoice with delivery charges, flat discount and round-off
  const inv = B.saveDocument(db, 1, { kind: "invoice", contact_id: c, status: "open", charges: 500, charges_label: "Delivery", doc_discount: 100, adjustment: -0.5, lines: [{ item_id: i, qty: 10, rate: 100 }] });
  assert.equal(db.prepare("SELECT total FROM documents WHERE id = ?").get(inv).total, 1399.5);
  assert.equal(db.prepare("SELECT stock_qty FROM items WHERE id = ?").get(i).stock_qty, 40);
  // customer returns 2 → credit note brings stock back and can be applied to the invoice
  const cn = B.saveDocument(db, 1, { kind: "credit_note", contact_id: c, status: "open", lines: [{ item_id: i, qty: 2, rate: 100 }] });
  assert.equal(db.prepare("SELECT number FROM documents WHERE id = ?").get(cn).number, "CN-00001");
  assert.equal(db.prepare("SELECT stock_qty FROM items WHERE id = ?").get(i).stock_qty, 42);
  assert.equal(B.contactCredits(db, c).find((x) => x.source === "credit").unused, 200);
  B.applyCredits(db, 1, inv, [{ credit_id: cn, amount: 150 }]);
  assert.equal(B.paidAmount(db, inv), 150);
  assert.equal(B.creditUnused(db, cn), 50);
  assert.throws(() => B.setStatus(db, 1, cn, "void"), /applied or refunded/);
  // refund the rest of the credit note to the customer
  B.recordRefund(db, 1, { credit_id: cn, amount: 50, mode: "cash" });
  assert.equal(B.creditUnused(db, cn), 0);
  assert.throws(() => B.recordRefund(db, 1, { credit_id: cn, amount: 1 }), /only has 0 unused/);
  // refund an advance
  const adv = B.recordPayment(db, 1, { direction: "in", contact_id: c, amount: 300 });
  B.recordRefund(db, 1, { payment_id: adv, amount: 100 });
  assert.equal(B.unusedAmount(db, adv), 200);
  // statement: invoice 1399.5 − credit note 200 + refund 50 − advance 300 + refund 100 = 1049.5
  assert.equal(B.statement(db, c).closing, 1049.5);
  // vendor credit takes stock back out and applies to a bill
  const bill = B.saveDocument(db, 1, { kind: "bill", contact_id: sup, status: "open", lines: [{ item_id: i, qty: 10, rate: 90 }] });
  const vc = B.saveDocument(db, 1, { kind: "vendor_credit", contact_id: sup, status: "open", lines: [{ item_id: i, qty: 1, rate: 90 }] });
  assert.equal(db.prepare("SELECT stock_qty FROM items WHERE id = ?").get(i).stock_qty, 51);
  assert.throws(() => B.applyCredits(db, 1, inv, [{ credit_id: vc, amount: 10 }]), /different contact|Customer receipts/);
  B.applyCredits(db, 1, bill, [{ credit_id: vc, amount: 90 }]);
  assert.equal(B.paidAmount(db, bill), 90);
  // a credit note for a discount only (no goods back) doesn't touch stock
  B.saveDocument(db, 1, { kind: "credit_note", contact_id: c, status: "open", return_stock: false, lines: [{ description: "Rate difference", qty: 1, rate: 75 }] });
  assert.equal(db.prepare("SELECT stock_qty FROM items WHERE id = ?").get(i).stock_qty, 51);
  // clone keeps lines and extras as a new draft
  const copy = B.cloneDocument(db, 1, inv);
  const cd = db.prepare("SELECT * FROM documents WHERE id = ?").get(copy);
  assert.equal(cd.status, "draft");
  assert.equal(cd.total, 1399.5);
  assert.notEqual(cd.number, db.prepare("SELECT number FROM documents WHERE id = ?").get(inv).number);
  // credit limit
  db.prepare("UPDATE contacts SET credit_limit = 1500 WHERE id = ?").run(c);
  const st = B.creditStatus(db, c, 1000);
  assert.equal(st.owed, 1249.5);
  assert.equal(st.over, true);
});

test("API: attachments, credit-limit approval, backup and health", async () => {
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const db = openDb(":memory:");
  const director = ensureAdmin(db);
  seedDemo(db);
  const server = createApp(db, { uploadDir: join(mkdtempSync(join(tmpdir(), "zb-")), "uploads") }).listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const login = async (email, password) => {
    const r = await fetch(`${base}/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }) });
    const cookie = r.headers.get("set-cookie").split(";")[0];
    return (path, opts = {}) => fetch(`${base}${path}`, { ...opts, headers: { "content-type": "application/json", "x-reason": "test", cookie } });
  };
  try {
    assert.equal((await fetch(`${base}/health`)).status, 200, "health needs no login");
    const [dir, sales, ops] = [await login(director.email, director.password), await login("sales@zidane.com.pk", "demo1234"), await login("operations@zidane.com.pk", "demo1234")];
    // attachment on an invoice: sales can, operations can't even see it
    const png = Buffer.from("89504e470d0a1a0a", "hex").toString("base64");
    const up = await sales("/attachments", { method: "POST", body: JSON.stringify({ entity: "document", entity_id: 6, filename: "signed.png", mime: "image/png", data: png, label: "Signed DC" }) });
    assert.equal(up.status, 200);
    const { id: att } = await up.json();
    assert.equal((await (await sales("/attachments?entity=document&entity_id=6")).json()).length, 1);
    assert.equal((await ops("/attachments?entity=document&entity_id=6")).status, 403);
    assert.equal((await sales(`/attachments/${att}/file`)).headers.get("content-type"), "image/png");
    assert.equal((await sales("/attachments", { method: "POST", body: JSON.stringify({ entity: "document", entity_id: 6, filename: "x.exe", mime: "application/x-msdownload", data: png }) })).status, 400);
    // credit limit: sales can't issue over the limit, a director can
    await dir("/contacts/1", { method: "PUT", body: JSON.stringify({ credit_limit: 1000 }) });
    const body = { kind: "invoice", contact_id: 1, status: "open", lines: [{ qty: 1, rate: 5000 }] };
    const blocked = await sales("/documents", { method: "POST", body: JSON.stringify(body) });
    assert.equal(blocked.status, 403);
    assert.match((await blocked.json()).error, /credit limit/);
    assert.equal((await dir("/documents", { method: "POST", body: JSON.stringify(body) })).status, 200);
    // backup: director only, returns a SQLite file
    const bk = await dir("/admin/backup");
    assert.equal(bk.status, 200);
    assert.equal(Buffer.from(await bk.arrayBuffer()).subarray(0, 15).toString(), "SQLite format 3");
    assert.equal((await sales("/admin/backup")).status, 403);
  } finally {
    server.close();
  }
});

test("v4 databases upgrade in place to v5 and keep their data", async () => {
  const { DatabaseSync } = await import("node:sqlite");
  const { mkdtempSync } = await import("node:fs");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  const file = join(mkdtempSync(join(tmpdir(), "zb-")), "old.db");
  const first = openDb(file);
  first.prepare("INSERT INTO contacts (type, name) VALUES ('customer', 'Kept')").run();
  first.exec("DROP TABLE comments; DROP TABLE notifications; PRAGMA user_version = 4");
  first.close();
  const db = openDb(file);
  assert.equal(db.prepare("PRAGMA user_version").get().user_version, 5);
  assert.equal(db.prepare("SELECT name FROM contacts").get().name, "Kept");
  assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'comments'").get());
  db.close();
  const raw = new DatabaseSync(file); raw.exec("PRAGMA user_version = 3"); raw.close();
  assert.throws(() => openDb(file), /older version/);
});

test("API: comments, @mentions and notifications respect who can see a record", async () => {
  const db = openDb(":memory:");
  const director = ensureAdmin(db);
  seedDemo(db);
  const server = createApp(db).listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const login = async (email, password = "demo1234") => (await fetch(`${base}/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }) })).headers.get("set-cookie").split(";")[0];
  const call = async (ck, path, body) => {
    const r = await fetch(base + path, { method: body ? "POST" : "GET", headers: { cookie: ck, "content-type": "application/json", "x-reason": "test" }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json() };
  };
  try {
    const [dir, sales, ops, acc] = [await login(director.email, director.password), await login("sales@zidane.com.pk"), await login("operations@zidane.com.pk"), await login("accounts@zidane.com.pk")];
    const uid = (role) => db.prepare("SELECT id FROM users WHERE role = ?").get(role).id;
    const inv = db.prepare("SELECT id FROM documents WHERE kind = 'invoice'").get().id;
    const bill = db.prepare("SELECT id FROM documents WHERE kind = 'bill'").get().id;

    // only people who can open the invoice can be tagged on it
    const people = (await call(dir, `/comments/people?entity=document&entity_id=${inv}`)).body.map((p) => p.role).sort();
    assert.deepEqual(people, ["accounts", "sales"]);
    assert.equal((await call(sales, `/comments?entity=document&entity_id=${bill}`)).status, 403, "Sales can't read comments on a supplier bill");

    // a director asks Sales (and tries to tag Operations, who can't see invoices)
    await call(dir, "/comments", { entity: "document", entity_id: inv, body: "@Sana why this discount?", mentions: [uid("sales"), uid("operations")] });
    const sN = (await call(sales, "/notifications")).body;
    assert.ok(sN.items.some((n) => n.kind === "mention" && n.link === `/invoices/${inv}`));
    assert.equal((await call(ops, "/notifications")).body.items.filter((n) => n.kind === "mention").length, 0);
    assert.equal((await call(sales, "/reports/home")).body.queues.find((q) => q.key === "asks").count, 1);

    // Sales answers: the question leaves her queue and the director hears back
    await call(sales, "/comments", { entity: "document", entity_id: inv, body: "Old customer" });
    assert.equal((await call(sales, "/reports/home")).body.queues.find((q) => q.key === "asks").count, 0);
    assert.ok((await call(dir, "/notifications")).body.items.some((n) => n.kind === "comment"));
    assert.equal((await call(dir, `/comments?entity=document&entity_id=${inv}`)).body.length, 2);

    // business events: a new Job reaches Operations, an issued bill reaches Accounts
    const cust = db.prepare("SELECT id FROM contacts WHERE type = 'customer'").get().id;
    await call(sales, "/jobs", { customer_id: cust, items: [{ item_id: 1, qty: 2, sale_rate: 100 }] });
    assert.ok((await call(ops, "/notifications")).body.items.some((n) => n.kind === "job"));
    const sup = db.prepare("SELECT id FROM contacts WHERE type = 'supplier'").get().id;
    const nb = (await call(ops, "/documents", { kind: "bill", contact_id: sup, status: "open", lines: [{ item_id: 1, qty: 1, rate: 10 }] })).body.id;
    assert.ok((await call(acc, "/notifications")).body.items.some((n) => n.kind === "verify" && n.link === `/bills/${nb}`));

    // over the credit limit: Sales is blocked and the director gets an approval request
    db.prepare("UPDATE contacts SET credit_limit = 1 WHERE id = ?").run(cust);
    const draft = (await call(sales, "/documents", { kind: "invoice", contact_id: cust, status: "draft", lines: [{ item_id: 1, qty: 1, rate: 500 }] })).body.id;
    assert.equal((await call(sales, `/documents/${draft}/status`, { status: "open" })).status, 403);
    assert.ok((await call(dir, "/notifications")).body.items.some((n) => n.kind === "approval" && n.link === `/invoices/${draft}`));
    const dh = (await call(dir, "/reports/home")).body;
    assert.ok(dh.queues.find((q) => q.key === "approve").count >= 1);
    assert.ok(dh.queues.find((q) => q.key === "overlimit").count >= 1);
    assert.ok(dh.kpis.period && dh.kpis.previous && dh.kpis.sales_trend.length === 6);
    // orders in hand: open Jobs at selling rates with tax, less what's already invoiced
    const want = db.prepare(`SELECT COALESCE(SUM(ji.qty * ji.sale_rate * (1 + ji.tax_rate / 100.0)), 0) v FROM job_items ji JOIN jobs j ON j.id = ji.job_id
      WHERE j.closed = 0 AND ji.procurement_status <> 'not_available'`).get().v;
    assert.ok(want > 0);
    assert.equal(dh.kpis.orders_in_hand.value, Math.round(want * 100) / 100);
    assert.equal(dh.kpis.orders_in_hand.jobs, db.prepare("SELECT COUNT(*) n FROM jobs WHERE closed = 0").get().n);
    assert.ok(dh.kpis.orders_in_hand.to_invoice <= dh.kpis.orders_in_hand.value);
    // payments expected by due date add up to what's outstanding, both ways
    const sum = (o) => Math.round(Object.values(o).reduce((a, b) => a + b, 0) * 100) / 100;
    assert.equal(sum(dh.kpis.expected_in), dh.kpis.receivables);
    assert.equal(sum(dh.kpis.expected_out), dh.kpis.payables);
    assert.deepEqual(Object.keys(dh.kpis.expected_in), ["late", "today", "1-10", "11-20", "21-30", "30+"]);

    // Operations' home never carries money figures
    const oh = (await call(ops, "/reports/home")).body;
    assert.equal(oh.kpis.receivables, undefined);
    assert.equal(oh.kpis.period, undefined);
    assert.equal(oh.kpis.orders_in_hand, undefined);

    // mark all read
    await call(sales, "/notifications/read", { ids: "all" });
    assert.equal((await call(sales, "/notifications")).body.unread, 0);
  } finally {
    server.close();
  }
});

test("API: orders inbox → AI draft → Job; material arrived → DC + invoice emailed as PDFs", async () => {
  const IN = await import("./inbox.js");
  const M = await import("./mailer.js");
  const { mkdtempSync } = await import("node:fs");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  const db = openDb(":memory:");
  const director = ensureAdmin(db);
  seedDemo(db);
  const atta = db.prepare("SELECT id FROM items WHERE sku = 'ATTA-10'").get().id;
  const cust = db.prepare("SELECT id FROM contacts WHERE name = 'Crescent Hospital Kitchen'").get().id;
  db.prepare("UPDATE contacts SET email = 'store@crescent.pk' WHERE id = ?").run(cust);
  // a fake AI that "reads" every message as Crescent's PO for 30 bags of atta plus one unknown item
  const seen = [];
  IN.useReader({ ready: () => true, read: async (input) => { seen.push(input); return {
    doc_type: "customer_order", summary: "PO 77 from Crescent", party_name: "Crescent Hospital", party_match_id: cust, reference: "CH-77", date: "2026-10-18", required_date: "2026-10-25",
    delivery_location: "Main kitchen", total: null, notes: null,
    lines: [{ description: "Atta 10 kg", qty: 30, unit: "bag", rate: 1300, tax_rate: null, item_match_id: atta, match_confidence: "high" },
      { description: "Harpic 500ml", qty: 5, unit: "btl", rate: null, tax_rate: null, item_match_id: 99999, match_confidence: "low" }] }; } });
  const mails = [];
  M.useTransport(async (m) => mails.push(m));
  const server = createApp(db, { uploadDir: mkdtempSync(join(tmpdir(), "zb-up-")) }).listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const login = async (email, password = "demo1234") => (await fetch(`${base}/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }) })).headers.get("set-cookie").split(";")[0];
  const call = async (ck, path, body) => {
    const r = await fetch(base + path, { method: body ? "POST" : "GET", headers: { cookie: ck, "content-type": "application/json", "x-reason": "test" }, body: body ? JSON.stringify(body) : undefined });
    const t = await r.text();
    return { status: r.status, body: t.startsWith("{") || t.startsWith("[") ? JSON.parse(t) : t, type: r.headers.get("content-type") };
  };
  try {
    const [dir, sales, ops] = [await login(director.email, director.password), await login("sales@zidane.com.pk"), await login("operations@zidane.com.pk")];
    // Sales pastes a WhatsApp order with a photo; the reader gets our catalog and the image
    const png = Buffer.from("89504e470d0a1a0a", "hex").toString("base64");
    const m = (await call(sales, "/inbox", { text: "30 bag atta bhej dein", files: [{ filename: "po.png", mime: "image/png", data: png }], wait: true })).body;
    assert.equal(m.status, "ready");
    assert.equal(m.extraction.lines[1].item_match_id, null, "a match to an item that doesn't exist is dropped");
    assert.equal(m.extraction.lines[0].item_name, "Super Fine Atta 10kg");
    assert.ok(seen[0].catalog.length >= 12 && seen[0].files[0].mime === "image/png");
    // Operations doesn't see customer orders; the director does and got a notification
    assert.equal((await call(ops, `/inbox/${m.id}`)).status, 404);
    assert.ok((await call(dir, "/notifications")).body.items.some((n) => n.kind === "inbox"));
    // the form turns it into a Job, then marks the inbox row done
    const job = (await call(sales, "/jobs", { customer_id: cust, customer_po_number: "CH-77", items: [{ item_id: atta, qty: 30, sale_rate: 1300 }] })).body.id;
    await call(sales, `/inbox/${m.id}/status`, { status: "done", result_kind: "job", result_id: job });
    assert.equal((await call(sales, "/inbox")).body.find((r) => r.id === m.id).status, "done");

    // goods ready → one click issues DC + invoice and emails both PDFs
    db.prepare("UPDATE job_items SET procurement_status = 'from_stock' WHERE job_id = ?").run(job);
    db.prepare("UPDATE jobs SET ops_status = 'material_ready' WHERE id = ?").run(job);
    const r = (await call(sales, `/jobs/${job}/deliver`, { email: true })).body;
    assert.equal(r.invoice_status, "open");
    assert.equal(r.email.ok, true);
    assert.equal(mails.length, 1);
    assert.equal(mails[0].to, "store@crescent.pk");
    assert.deepEqual(mails[0].attachments.map((a) => a.contentType), ["application/pdf", "application/pdf"]);
    assert.ok(mails[0].attachments.every((a) => a.content.subarray(0, 4).toString() === "%PDF"));
    assert.ok(db.prepare("SELECT submitted_date FROM documents WHERE id = ?").get(r.invoice_id).submitted_date, "emailing marks the invoice submitted");
    assert.equal(db.prepare("SELECT status FROM documents WHERE id = ?").get(r.dc_id).status, "issued");
    // the PDF is also downloadable, and a second click has nothing left to deliver
    const pdf = await call(sales, `/documents/${r.invoice_id}/pdf`);
    assert.equal(pdf.type, "application/pdf");
    assert.equal((await call(sales, `/jobs/${job}/deliver`, {})).status, 400);
    // drafts can't be emailed
    const draft = (await call(sales, "/documents", { kind: "invoice", contact_id: cust, status: "draft", lines: [{ item_id: atta, qty: 1, rate: 10 }] })).body.id;
    assert.equal((await call(sales, `/documents/${draft}/email`, {})).status, 400);
  } finally {
    server.close();
    IN.useReader({ ready: () => false, read: async () => { throw new Error("off"); } });
    M.useTransport(null);
  }
});

test("API keys: off by default, act as their owner, and can only read, comment, inbox and draft", async () => {
  const db = openDb(":memory:");
  ensureAdmin(db);
  seedDemo(db);
  const { createApiKey } = await import("./auth.js");
  const salesId = db.prepare("SELECT id FROM users WHERE role = 'sales'").get().id;
  const key = createApiKey(db, salesId, "OpenClaw");
  const server = createApp(db).listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const call = async (path, body, method) => {
    const r = await fetch(base + path, { method: method || (body ? "POST" : "GET"), headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json() };
  };
  try {
    assert.equal((await call("/auth/me")).status, 401, "keys do nothing until a director switches them on");
    B.setSetting(db, "apiKeysEnabled", true);
    const me = (await call("/auth/me")).body;
    assert.equal(me.role, "sales");
    assert.equal((await call("/documents?kind=bill")).status, 403, "the key has its owner's role limits");
    const cust = db.prepare("SELECT id FROM contacts WHERE type = 'customer'").get().id;
    const draft = await call("/documents", { kind: "quote", contact_id: cust, status: "draft", lines: [{ item_id: 1, qty: 2, rate: 100 }] });
    assert.equal(draft.status, 200);
    assert.equal((await call("/documents", { kind: "invoice", contact_id: cust, status: "open", lines: [{ item_id: 1, qty: 1, rate: 1 }] })).status, 403);
    assert.equal((await call(`/documents/${draft.body.id}/status`, { status: "sent" })).status, 403);
    assert.equal((await call(`/documents/${draft.body.id}`, null, "DELETE")).status, 403);
    assert.equal((await call("/comments", { entity: "document", entity_id: draft.body.id, body: "Drafted by the bot" })).status, 200);
    assert.ok(db.prepare("SELECT 1 FROM activity WHERE action = 'API'").get(), "API writes are logged");
    db.prepare("UPDATE api_keys SET revoked_at = datetime('now')").run();
    assert.equal((await call("/auth/me")).status, 401, "revoked keys stop working");
  } finally {
    server.close();
  }
});

test("Telegram: link with a one-time code; a linked purchaser's bill photo lands in the inbox", async () => {
  const TG = await import("./telegram.js");
  const { mkdtempSync } = await import("node:fs");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  const db = openDb(":memory:");
  ensureAdmin(db);
  seedDemo(db);
  const sent = [];
  const realFetch = globalThis.fetch;
  process.env.TELEGRAM_BOT_TOKEN = "test-token";
  globalThis.fetch = async (url, opts) => {
    const method = String(url).split("/").pop();
    if (String(url).includes("/file/bot")) return { arrayBuffer: async () => new Uint8Array([0xff, 0xd8, 0xff]).buffer };
    const body = opts?.body ? JSON.parse(opts.body) : {};
    sent.push({ method, body });
    const result = method === "getMe" ? { username: "ZidaneBooksBot" } : method === "getFile" ? { file_path: "photos/1.jpg" } : {};
    return { json: async () => ({ ok: true, result }) };
  };
  try {
    const buyer = db.prepare("SELECT id FROM users WHERE role = 'purchaser'").get().id;
    const link = await TG.linkCode(db, buyer);
    assert.equal(link.url, `https://t.me/ZidaneBooksBot?start=${link.code}`);
    const up = mkdtempSync(join(tmpdir(), "zb-tg-"));
    const chat = { id: 555, type: "private" };
    await TG.handle(db, up, { chat: { id: 999, type: "private" }, message_id: 1, text: "hello" });
    assert.match(sent.at(-1).body.text, /only work for the Zidane Books team/);
    await TG.handle(db, up, { chat, message_id: 2, text: `/start ${link.code}` });
    assert.equal(TG.telegramStatus(db, buyer).linked, true);
    await TG.handle(db, up, { chat, message_id: 3, caption: "Metro Rice bill", photo: [{ file_id: "small" }, { file_id: "big" }] });
    const row = db.prepare("SELECT * FROM inbox_messages WHERE source = 'telegram'").get();
    assert.equal(row.created_by, buyer);
    assert.equal(db.prepare("SELECT mime FROM inbox_files WHERE inbox_id = ?").get(row.id).mime, "image/jpeg");
    assert.ok(sent.some((s) => s.method === "getFile" && s.body.file_id === "big"), "downloads the largest photo size");
    assert.equal((await TG.linkCode(db, buyer)) && TG.telegramStatus(db, buyer).linked, true);
  } finally {
    globalThis.fetch = realFetch;
    delete process.env.TELEGRAM_BOT_TOKEN;
  }
});

test("push alerts: devices subscribe, notifications are pushed, dead subscriptions are dropped, keys stay private", async () => {
  const PUSH = await import("./push.js");
  const C = await import("./collab.js");
  const db = openDb(":memory:");
  const director = ensureAdmin(db);
  seedDemo(db);
  const pushed = [];
  PUSH.usePushSender(async (sub, payload) => {
    if (sub.endpoint.includes("gone")) throw Object.assign(new Error("Gone"), { statusCode: 410 });
    pushed.push({ sub, payload: JSON.parse(payload) });
  });
  PUSH.startPush(db);
  const server = createApp(db).listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const ck = (await fetch(`${base}/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "sales@zidane.com.pk", password: "demo1234" }) })).headers.get("set-cookie").split(";")[0];
  const call = async (path, body) => { const r = await fetch(base + path, { method: body ? "POST" : "GET", headers: { cookie: ck, "content-type": "application/json", "x-reason": "test" }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, body: await r.json() }; };
  try {
    const key = (await call("/push/key")).body.key;
    assert.ok(key.length > 60, "public VAPID key is served");
    assert.equal((await call("/settings")).body.vapid, undefined, "the private key never reaches the browser");
    const sub = (endpoint) => ({ endpoint, keys: { p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM", auth: "tBHItJI5svbpez7KI4CCXg" } });
    assert.equal((await call("/push/subscribe", { subscription: { endpoint: "http://insecure" } })).status, 400);
    await call("/push/subscribe", { subscription: sub("https://push.example/phone") });
    await call("/push/subscribe", { subscription: sub("https://push.example/gone") });
    assert.equal((await call("/push/devices")).body.length, 2);
    await call("/push/test", {});
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(pushed.length, 1);
    assert.equal(pushed[0].payload.title, "Alerts are working ✓");
    assert.equal((await call("/push/devices")).body.length, 1, "a 410 from the push service removes that device");
    // a real business alert reaches the phone with its link
    const salesId = db.prepare("SELECT id FROM users WHERE role = 'sales'").get().id;
    C.notify(db, [salesId], { kind: "job", title: "Material ready: JOB-1", link: "/jobs/1" });
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(pushed.at(-1).payload.link, "/jobs/1");
    await call("/push/unsubscribe", { endpoint: "https://push.example/phone" });
    assert.equal((await call("/push/devices")).body.length, 0);
  } finally {
    server.close();
    PUSH.usePushSender(null);
  }
});

test("customer PO number: finds the Job and its documents, shows on home queues, search respects roles", async () => {
  const db = openDb(":memory:");
  ensureAdmin(db);
  seedDemo(db);
  const server = createApp(db).listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const login = async (email) => (await fetch(`${base}/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "demo1234" }) })).headers.get("set-cookie").split(";")[0];
  const get = async (ck, path) => (await fetch(base + path, { headers: { cookie: ck } })).json();
  try {
    const [sales, ops] = [await login("sales@zidane.com.pk"), await login("operations@zidane.com.pk")];
    // the seeded JOB-1 came from Al-Noor's PO ANT-PO-4471
    const jobs = await get(sales, "/jobs?q=4471");
    assert.equal(jobs.length, 1);
    assert.equal(jobs[0].customer_po_number, "ANT-PO-4471");
    const invs = await get(sales, "/documents?kind=invoice&q=4471");
    assert.equal(invs.length, 1);
    assert.equal(invs[0].job_po, "ANT-PO-4471");
    assert.equal((await get(sales, "/documents?kind=dc&q=ANT-PO")).length, 1);
    // one search box: Sales sees the Job, DC and invoice for that PO; Operations sees the Job but no customer invoice
    const s = await get(sales, "/search?q=4471");
    assert.deepEqual([...new Set(s.map((r) => r.type))].sort(), ["DC", "Invoice", "Job", "Quote"], "the Job, the quote it came from, its DC and invoice");
    assert.ok(s.find((r) => r.type === "Job").title.includes("PO ANT-PO-4471"));
    const o = await get(ops, "/search?q=4471");
    assert.ok(o.some((r) => r.type === "Job"));
    assert.ok(!o.some((r) => ["Invoice", "DC", "Customer"].includes(r.type)), "Operations doesn't see customer documents");
    assert.ok((await get(ops, "/search?q=Karachi Flour")).some((r) => r.type === "Supplier"));
    assert.deepEqual(await get(sales, "/search?q=a"), [], "needs at least 2 characters");
    // home queue labels lead with the PO
    db.prepare("UPDATE jobs SET customer_po_number = 'CH-9001' WHERE number = 'JOB-00002'").run();
    const q = (await get(ops, "/reports/home")).queues.find((x) => x.key === "newjob");
    assert.ok(q.items.some((i) => i.label.includes("PO CH-9001")));
  } finally {
    server.close();
  }
});

test("audit fixes: role leaks and workflow holes stay closed", async () => {
  const db = openDb(":memory:");
  process.env.ADMIN_PASSWORD = "testpass123";
  const director = ensureAdmin(db);
  delete process.env.ADMIN_PASSWORD;
  seedDemo(db);
  const server = createApp(db).listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const login = async (email, password = "demo1234") => (await fetch(`${base}/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }) })).headers.get("set-cookie").split(";")[0];
  const call = async (ck, method, path, body) => {
    const r = await fetch(base + path, { method, headers: { cookie: ck, "content-type": "application/json", "x-reason": "test" }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json() };
  };
  const one = (sql, ...a) => db.prepare(sql).get(...a);
  try {
    const [dir, sales, ops, pur] = [await login(director.email, director.password), await login("sales@zidane.com.pk"), await login("operations@zidane.com.pk"), await login("purchaser@zidane.com.pk")];
    const cust = one("SELECT id FROM contacts WHERE name = 'Crescent Hospital Kitchen'").id;
    const oil = one("SELECT id FROM contacts WHERE name = 'Edible Oil Distributors'").id;
    const job1 = one("SELECT id FROM jobs WHERE number = 'JOB-00001'").id;

    // 1. a customer credit note on a Job is Sales' paperwork, not Operations'
    await call(sales, "POST", "/documents", { kind: "credit_note", contact_id: one("SELECT customer_id FROM jobs WHERE id = ?", job1).customer_id, job_id: job1, status: "open", lines: [{ item_id: 1, qty: 1, rate: 100 }] });
    assert.ok(!(await call(ops, "GET", `/jobs/${job1}`)).body.documents.some((d) => d.kind === "credit_note"));
    assert.ok((await call(sales, "GET", `/jobs/${job1}`)).body.documents.some((d) => d.kind === "credit_note"));
    // 3. purchaser doesn't see supplier payments, balances or statements
    const c = (await call(pur, "GET", `/contacts/${oil}`)).body;
    assert.equal(c.payments.length, 0);
    assert.ok(c.documents.every((d) => d.paid === undefined && !["overdue", "paid", "partial"].includes(d.display_status)));
    assert.equal((await call(pur, "GET", `/contacts/${oil}/statement`)).status, 403);
    assert.equal((await call(pur, "GET", "/contacts?type=supplier")).body[0].outstanding, undefined);
    const bill = one("SELECT id FROM documents WHERE kind = 'bill' AND contact_id = ?", oil).id;
    assert.equal((await call(ops, "GET", `/documents/${bill}`)).body.payments.length, 0);
    // 4. an unread message is only for its sender and directors
    const m = (await call(pur, "POST", "/inbox", { text: "KFM bill 100 bags @ 1150" })).body.id;
    assert.equal((await call(sales, "GET", `/inbox/${m}`)).status, 404);
    assert.equal((await call(dir, "GET", `/inbox/${m}`)).status, 200);

    // 6. a verified, part-paid invoice can't go back to draft; a signed DC is final
    const inv1 = one("SELECT id FROM documents WHERE kind = 'invoice' AND job_id = ?", job1).id;
    assert.equal((await call(sales, "POST", `/documents/${inv1}/status`, { status: "draft" })).status >= 400, true);
    const dc1 = one("SELECT id FROM documents WHERE kind = 'dc' AND job_id = ?", job1).id;
    assert.equal((await call(sales, "POST", `/documents/${dc1}/status`, { status: "draft" })).status, 400);
    // draft → void → open can't sneak past the credit limit
    db.prepare("UPDATE contacts SET credit_limit = 1000 WHERE id = ?").run(cust);
    const big = (await call(sales, "POST", "/documents", { kind: "invoice", contact_id: cust, status: "draft", lines: [{ item_id: 1, qty: 100, rate: 1000 }] })).body.id;
    await call(sales, "POST", `/documents/${big}/status`, { status: "void" });
    assert.ok((await call(sales, "POST", `/documents/${big}/status`, { status: "open" })).status >= 400, "void can't be reopened, and the limit still applies");
    // 7. growing an open invoice past the limit is caught too
    db.prepare("UPDATE contacts SET credit_limit = 5000 WHERE id = ?").run(cust);
    const small = (await call(sales, "POST", "/documents", { kind: "invoice", contact_id: cust, status: "open", lines: [{ item_id: 1, qty: 1, rate: 100 }] })).body.id;
    assert.equal((await call(sales, "PUT", `/documents/${small}`, { contact_id: cust, status: "open", lines: [{ item_id: 1, qty: 1, rate: 129000 }] })).status, 403);
    db.prepare("UPDATE contacts SET credit_limit = NULL WHERE id = ?").run(cust);
    // 8. saving without a status keeps it
    const mrt = one("SELECT * FROM documents WHERE reference = 'MRT-221'");
    await call(ops, "PUT", `/documents/${mrt.id}`, { contact_id: mrt.contact_id, reference: "MRT-221", lines: [{ item_id: 4, qty: 200, rate: 142 }] });
    assert.equal(one("SELECT status FROM documents WHERE id = ?", mrt.id).status, "open");
    // 9. a paid invoice keeps its customer
    assert.equal((await call(dir, "PUT", `/documents/${inv1}`, { contact_id: cust, status: "open", lines: [{ item_id: 1, qty: 1, rate: 1 }] })).status, 400);
    // 10. a converted quote is read-only and makes one Job only
    const q = one("SELECT id, contact_id FROM documents WHERE kind = 'quote' AND status = 'converted'");
    assert.equal((await call(sales, "PUT", `/documents/${q.id}`, { contact_id: q.contact_id, status: "accepted", lines: [{ item_id: 1, qty: 1, rate: 1 }] })).status, 400);
    assert.equal((await call(sales, "POST", "/jobs", { customer_id: q.contact_id, quote_id: q.id, items: [{ item_id: 1, qty: 1 }] })).status, 400);
    // 11. a PO becomes one bill, and only once issued
    const po = one("SELECT id FROM documents WHERE kind = 'po'").id;
    assert.equal((await call(ops, "POST", `/documents/${po}/convert`)).status, 200);
    assert.equal((await call(ops, "POST", `/documents/${po}/convert`)).status, 400);
    // 17. the same supplier bill can't be entered twice
    const kfm = one("SELECT * FROM documents WHERE reference = 'KFM-8812'");
    assert.equal((await call(pur, "POST", "/documents", { kind: "bill", contact_id: kfm.contact_id, reference: "kfm-8812", status: "open", lines: [{ item_id: 1, qty: 1, rate: 1 }] })).status, 400);

    // 12. no DC before material is ready, never two drafts, never more than ordered
    const job2 = one("SELECT id FROM jobs WHERE number = 'JOB-00002'").id;
    assert.equal((await call(sales, "POST", `/jobs/${job2}/dc`)).status, 400);
    for (const ji of db.prepare("SELECT id FROM job_items WHERE job_id = ?").all(job2)) J.setItemProcurement(db, 1, ji.id, "from_stock");
    J.setOpsStatus(db, 1, job2, "material_ready");
    const dcA = (await call(sales, "POST", `/jobs/${job2}/dc`)).body.id;
    assert.equal((await call(sales, "POST", `/jobs/${job2}/dc`)).status, 400, "one draft DC at a time");
    const lines = db.prepare("SELECT item_id, qty FROM document_lines WHERE document_id = ?").all(dcA);
    assert.equal((await call(sales, "PUT", `/documents/${dcA}`, { contact_id: cust, status: "issued", lines: lines.map((l) => ({ ...l, qty: l.qty * 2 })) })).status, 400, "can't deliver more than ordered");
    assert.equal((await call(sales, "POST", `/documents/${dcA}/status`, { status: "issued" })).status, 200);
    assert.equal(one("SELECT ops_status FROM jobs WHERE id = ?", job2).ops_status, "dispatched", "a DC that went out moves the Job to dispatched");
    // 13. invoiced goods keep their DC
    const inv2 = (await call(sales, "POST", `/jobs/${job2}/invoice`)).body.id;
    assert.ok(inv2);
    assert.equal((await call(sales, "POST", `/documents/${dcA}/status`, { status: "void" })).status, 400);
    assert.equal((await call(sales, "DELETE", `/documents/${dcA}`)).status, 400);
    // 15. an item a bill already covers can't go back to "to buy"
    const job3 = one("SELECT id FROM jobs WHERE number = 'JOB-00003'").id;
    const covered = one("SELECT id FROM job_items WHERE job_id = ? AND procurement_status = 'bought'", job3).id;
    assert.equal((await call(pur, "POST", `/job-items/${covered}/procurement`, { status: "to_buy" })).status, 400);
    // 16. a Job with drafts can't be closed; a closed Job can't be edited
    assert.equal((await call(dir, "POST", `/jobs/${job2}/close`, {})).status, 400);
    // an ordered item is always supplied: "not available" isn't a choice
    const ji2 = one("SELECT id FROM job_items WHERE job_id = ?", job2).id;
    assert.equal((await call(ops, "POST", `/job-items/${ji2}/procurement`, { status: "not_available" })).status, 400);
    // the Job's status follows its DCs, also when one is removed
    assert.equal((await call(sales, "POST", `/documents/${dcA}/sign`, { name: "Store" })).status, 200);
    assert.equal(one("SELECT ops_status FROM jobs WHERE id = ?", job2).ops_status, "delivered");
    assert.equal((await call(sales, "DELETE", `/documents/${inv2}`)).status, 200);
    assert.equal((await call(dir, "DELETE", `/documents/${dcA}`)).status, 200);
    assert.equal(one("SELECT ops_status FROM jobs WHERE id = ?", job2).ops_status, "material_ready", "no DC out any more: back to material ready");
    const dcB = (await call(sales, "POST", `/jobs/${job2}/dc`)).body.id;
    assert.equal((await call(sales, "POST", `/documents/${dcB}/status`, { status: "issued" })).status, 200);
    assert.equal(one("SELECT ops_status FROM jobs WHERE id = ?", job2).ops_status, "dispatched");
    assert.equal((await call(sales, "POST", `/documents/${dcB}/status`, { status: "void" })).status, 200);
    assert.equal(one("SELECT ops_status FROM jobs WHERE id = ?", job2).ops_status, "material_ready", "a voided DC takes the Job back too");
  } finally {
    server.close();
  }
});

// a PO laid out like a customer's ERP printout (header centred over left-aligned columns, "15.00 PC" in the qty column)
async function fakeErpPo({ po, plant, lines }) {
  const PDFDocument = (await import("pdfkit")).default;
  const pdf = new PDFDocument({ size: "A4", margin: 20 });
  const chunks = []; pdf.on("data", (c) => chunks.push(c));
  const done = new Promise((ok) => pdf.on("end", () => ok(Buffer.concat(chunks))));
  pdf.font("Helvetica-Bold").fontSize(11).text("TEXMARK (PVT) LTD", 223, 20, { lineBreak: false }).text(`PLANT-${plant}`, 496, 20, { lineBreak: false });
  pdf.font("Helvetica").fontSize(8).text("STRN # : 3277876153757 , NTN # : 5064360-6", 187, 38, { lineBreak: false }).text("PURCHASE ORDER", 245, 52, { lineBreak: false });
  const kv = (y, a, b, c, d) => { pdf.text(a, 24, y, { lineBreak: false }).text(":", 80, y, { lineBreak: false }).text(b, 91, y, { lineBreak: false }); if (c) pdf.text(c, 361, y, { lineBreak: false }).text(":", 426, y, { lineBreak: false }).text(d, 438, y, { lineBreak: false }); };
  kv(72, "Supplier", "ZIDANE CORPORATION", "P.O #", po); kv(86, "Sales Tax #", "-", "P.O Date", "13-Oct-2026"); kv(98, "C. Person", "-", "Delivery Date", "20-Oct-2026"); kv(110, "Address", "KORANGI", "Dlv. Location", `WH-CONSUMABLE-${plant}`);
  [["S #", 20], ["Item Code", 43], ["Item Name", 182], ["Narration", 342], ["Qty", 419], ["UoM", 460], ["Rate", 501], ["Amount", 542]].forEach(([t, x]) => pdf.text(t, x, 132, { lineBreak: false }));
  let y = 146, total = 0;
  lines.forEach(([code, name, note, qty, unit, rate], i) => {
    const amount = qty * rate; total += amount;
    pdf.text(String(i + 1), 19, y, { lineBreak: false }).text(code, 33, y, { lineBreak: false }).text(name, 91, y, { lineBreak: false });
    if (note) pdf.text(note, 312, y, { lineBreak: false });
    pdf.text(`${qty.toFixed(2)} ${unit}`, 429, y, { lineBreak: false }).text(rate.toLocaleString("en-US", { minimumFractionDigits: 2 }), 502, y, { lineBreak: false }).text(amount.toLocaleString("en-US", { minimumFractionDigits: 2 }), 557, y, { lineBreak: false });
    y += 12;
  });
  pdf.text("Total", 19, y + 6, { lineBreak: false }).text(total.toLocaleString("en-US", { minimumFractionDigits: 2 }), 546, y + 6, { lineBreak: false });
  pdf.text("Payment Terms", 19, y + 40, { lineBreak: false }).text("30 DAYS CREDIT", 105, y + 40, { lineBreak: false }).text("Total Amount", 379, y + 70, { lineBreak: false }).text(total.toLocaleString("en-US", { minimumFractionDigits: 2 }), 541, y + 70, { lineBreak: false });
  pdf.text("Prepared By", 67, y + 110, { lineBreak: false }).text("Approved By", 498, y + 110, { lineBreak: false }).text("MOHSIN", 28, y + 123, { lineBreak: false });
  pdf.end();
  return done;
}

test("customer ERP PDFs are read without AI, and line matches are learned per customer", async () => {
  const { parseOrderPdf } = await import("./poparse.js");
  const IN = await import("./inbox.js");
  const { mkdtempSync } = await import("node:fs");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  IN.useReader({ ready: () => false, read: async () => { throw new Error("AI must not be called for a text PDF"); } });
  const po1 = await fakeErpPo({ po: "POP-P1400-2610-00028", plant: 1400, lines: [["00200400020642", "BEARING - 60/20", "WITH COLLAR", 15, "PC", 1200], ["00200500020050", "BEARING - 6202 - NTN", null, 42, "PC", 240], ["00200500050173", "WD - 40 (SPRAY) 330ml", null, 6, "CAN", 1100]] });
  const x = await parseOrderPdf(po1);
  assert.equal(x.doc_type, "customer_order");
  assert.equal(x.party_name, "TEXMARK (PVT) LTD");
  assert.equal(x.reference, "POP-P1400-2610-00028");
  assert.equal(x.date, "2026-10-13");
  assert.equal(x.required_date, "2026-10-20");
  assert.equal(x.delivery_location, "WH-CONSUMABLE-1400, PLANT-1400");
  assert.equal(x.buyer_name, "MOHSIN");
  assert.equal(x.payment_terms, "30 DAYS CREDIT");
  assert.equal(x.payment_terms_days, 30);
  assert.equal(x.party_ntn, "5064360-6", "their NTN from the letterhead, not the '-' in our supplier block");
  assert.equal(x.party_strn, "3277876153757");
  assert.equal(x.total, 18000 + 10080 + 6600);
  // the customer's own item codes are left out
  assert.deepEqual(x.lines.map((l) => [l.code, l.description, l.qty, l.unit, l.rate]), [
    [undefined, "BEARING - 60/20 (WITH COLLAR)", 15, "PC", 1200], [undefined, "BEARING - 6202 - NTN", 42, "PC", 240], [undefined, "WD - 40 (SPRAY) 330ml", 6, "CAN", 1100]]);

  const db = openDb(":memory:");
  ensureAdmin(db);
  seedDemo(db);
  const server = createApp(db, { uploadDir: mkdtempSync(join(tmpdir(), "zb-po-")) }).listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const ck = (await fetch(`${base}/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "sales@zidane.com.pk", password: "demo1234" }) })).headers.get("set-cookie").split(";")[0];
  const call = async (method, path, body) => (await fetch(base + path, { method, headers: { cookie: ck, "content-type": "application/json", "x-reason": "test" }, body: body ? JSON.stringify(body) : undefined })).json();
  try {
    // first PO: new customer, new items; the person adds them and creates the Job
    const tex = (await call("POST", "/contacts", { type: "customer", name: "Texmark (Pvt) Ltd" })).id;
    let m = await call("POST", "/inbox", { files: [{ filename: "po.pdf", mime: "application/pdf", data: po1.toString("base64") }], wait: true });
    assert.equal(m.status, "ready");
    assert.equal(m.extraction.reader, "pdf-text");
    assert.equal(m.extraction.party_match_id, tex, "Texmark (Pvt) Ltd = TEXMARK (PVT) LTD");
    assert.ok(m.extraction.lines.every((l) => l.item_match_id === null), "nothing to match yet");
    const ids = [];
    assert.match((await call("POST", "/items", { name: "No category", unit: "pcs" })).error, /category/i, "every item needs a category");
    assert.match((await call("POST", "/items", { name: "Odd", category: "Toys" })).error, /not one of the item categories/);
    for (const l of m.extraction.lines) ids.push((await call("POST", "/items", { name: l.description, unit: "pcs", sale_rate: l.rate, category: "mechanical" })).id);
    assert.equal((await call("GET", `/items/${ids[0]}`)).category, "Mechanical", "written as in the list");
    const job = (await call("POST", "/jobs", { customer_id: tex, customer_po_number: m.extraction.reference, items: ids.map((id, i) => ({ item_id: id, qty: m.extraction.lines[i].qty, sale_rate: m.extraction.lines[i].rate })) })).id;
    await call("POST", `/inbox/${m.id}/status`, { status: "done", result_kind: "job", result_id: job, lines: m.extraction.lines.map((l, i) => ({ description: l.description, item_id: ids[i] })) });
    assert.equal(db.prepare("SELECT label FROM attachments WHERE entity = 'job' AND entity_id = ?").get(job)?.label, "Customer PO", "the PO file goes with the Job");
    // second PO from another plant: the bearing they ordered before is now matched by what was chosen last time
    const po2 = await fakeErpPo({ po: "POP-P2100-2610-00038", plant: 2100, lines: [["00200500020050", "BEARING - 6202 - NTN", null, 100, "PC", 240], ["00200500020472", "BEARING - 628-8 - ZZ", null, 100, "PC", 550]] });
    m = await call("POST", "/inbox", { files: [{ filename: "po2.pdf", mime: "application/pdf", data: po2.toString("base64") }], wait: true });
    assert.equal(m.extraction.lines[0].item_match_id, ids[1]);
    assert.equal(m.extraction.lines[0].match_confidence, "high");
    assert.notEqual(m.extraction.lines[1].item_match_id, ids[1], "6202 and 628-8 are different bearings");
    assert.equal(m.status, "ready", "a new item on it: a person checks it first");
    // the first PO emailed again: it's already a Job, nothing new is made
    m = await call("POST", "/inbox", { files: [{ filename: "po.pdf", mime: "application/pdf", data: po1.toString("base64") }], wait: true });
    assert.deepEqual([m.status, m.result_kind, m.result_id], ["done", "job", job]);
    // a PO where we know the customer and every item: it becomes a Job by itself, with the PO attached
    const jobsBefore = db.prepare("SELECT COUNT(*) n FROM jobs").get().n;
    const po3 = await fakeErpPo({ po: "POP-P1400-2610-00051", plant: 1400, lines: [["00200500020050", "BEARING - 6202 - NTN", null, 20, "PC", 245], ["00200500050173", "WD - 40 (SPRAY) 330ml", null, 2, "CAN", 1100]] });
    m = await call("POST", "/inbox", { files: [{ filename: "po3.pdf", mime: "application/pdf", data: po3.toString("base64") }], wait: true });
    assert.equal(m.status, "done");
    assert.equal(db.prepare("SELECT COUNT(*) n FROM jobs").get().n, jobsBefore + 1);
    const auto = db.prepare("SELECT * FROM jobs WHERE id = ?").get(m.result_id);
    assert.equal(auto.customer_po_number, "POP-P1400-2610-00051");
    assert.equal(auto.delivery_location, "WH-CONSUMABLE-1400, PLANT-1400");
    assert.deepEqual(db.prepare("SELECT item_id, qty, sale_rate FROM job_items WHERE job_id = ? ORDER BY id").all(auto.id).map((r) => [r.item_id, r.qty, r.sale_rate]), [[ids[1], 20, 245], [ids[2], 2, 1100]]);
    assert.ok(db.prepare("SELECT 1 FROM attachments WHERE entity = 'job' AND entity_id = ?").get(auto.id));
    // two POs in one email: each is read on its own
    const before = db.prepare("SELECT COUNT(*) n FROM inbox_messages").get().n;
    m = await call("POST", "/inbox", { files: [{ filename: "a.pdf", mime: "application/pdf", data: po2.toString("base64") }, { filename: "b.pdf", mime: "application/pdf", data: (await fakeOraclePo()).toString("base64") }], wait: true });
    assert.equal(db.prepare("SELECT COUNT(*) n FROM inbox_messages").get().n, before + 2);
    assert.ok(db.prepare("SELECT 1 FROM inbox_messages WHERE extraction LIKE '%23552%'").get(), "the second PO has its own entry");
    // a photo with AI off says so instead of guessing
    const png = Buffer.from("89504e470d0a1a0a", "hex").toString("base64");
    m = await call("POST", "/inbox", { files: [{ filename: "photo.png", mime: "image/png", data: png }], wait: true });
    assert.equal(m.status, "error");
    assert.match(m.error, /no readable text/);
  } finally {
    server.close();
  }
});

test("item categories arrive: old items get one, customers' codes saved as our SKU are removed", async () => {
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const file = join(mkdtempSync(join(tmpdir(), "zb-cat-")), "books.db");
  let db = openDb(file);
  const c = Number(db.prepare("INSERT INTO contacts (type, name) VALUES ('customer', 'Texmark')").run().lastInsertRowid);
  const a = Number(db.prepare("INSERT INTO items (name, sku) VALUES ('BEARING - 6202 - NTN', '00200500020050')").run().lastInsertRowid);
  const b = Number(db.prepare("INSERT INTO items (name, sku, category) VALUES ('GMSA ELFY - 50GM', '00200500020124', 'Lubricants')").run().lastInsertRowid);
  const own = Number(db.prepare("INSERT INTO items (name, sku, category) VALUES ('Atta 10kg', 'ATTA-10', ' grocery')").run().lastInsertRowid);
  db.prepare("INSERT INTO item_aliases (contact_id, code, name_norm, item_id) VALUES (?, '00200500020050', 'bearing 6202 ntn', ?)").run(c, a);
  db.prepare("INSERT INTO inbox_messages (source, extraction) VALUES ('upload', ?)").run(JSON.stringify({ lines: [{ code: "00200500020124", description: "GMSA ELFY - 50GM" }] }));
  const job = Number(db.prepare("INSERT INTO jobs (number, customer_id) VALUES ('JOB-1', ?)").run(c).lastInsertRowid);
  db.prepare("INSERT INTO job_items (job_id, item_id, qty, procurement_status) VALUES (?, ?, 5, 'not_available')").run(job, a);
  db.prepare("DELETE FROM settings WHERE key = 'itemCategories'").run(); // as a database from before categories
  db.close();
  db = openDb(file);
  const item = (id) => db.prepare("SELECT sku, category FROM items WHERE id = ?").get(id);
  assert.deepEqual({ ...item(a) }, { sku: null, category: "General" });
  assert.deepEqual({ ...item(b) }, { sku: null, category: "Lubricants" });
  assert.deepEqual({ ...item(own) }, { sku: "ATTA-10", category: "Grocery" }, "our own SKU stays");
  const list = JSON.parse(db.prepare("SELECT value FROM settings WHERE key = 'itemCategories'").get().value);
  assert.ok(list.includes("Mechanical") && list.includes("Lubricants"), "a category already in use is kept on the list");
  assert.equal(db.prepare("SELECT code FROM item_aliases").get().code, null);
  assert.equal(db.prepare("SELECT procurement_status s FROM job_items").get().s, "to_buy", "an ordered item is always supplied");
  db.close();
});

test("start fresh removes the records, keeps users and settings, and backs up first; what-to-buy downloads as Excel", async () => {
  const { mkdtempSync, existsSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const ExcelJS = (await import("exceljs")).default;
  const { procurementXlsx } = await import("./exports.js");
  const { startFresh } = await import("./reset.js");
  const file = join(mkdtempSync(join(tmpdir(), "zb-fresh-")), "books.db");
  const db = openDb(file);
  ensureAdmin(db);
  seedDemo(db);
  // the Excel list: title, download time, then item / customer / qty lines
  const { buffer, filename } = await procurementXlsx(db, { name: "Imran" });
  assert.match(filename, /^what-to-buy-\d{4}-\d{2}-\d{2}-\d{4}\.xlsx$/);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const ws = wb.getWorksheet("What to buy");
  assert.match(String(ws.getCell("A2").value), /^Downloaded: \d+ \w+ \d{4}, .* · by Imran$/);
  assert.deepEqual(ws.getRow(4).values.slice(1, 7), ["#", "Item", "Category", "Customer", "Job", "To buy"]);
  const lines = J.procurementList(db).flatMap((g) => g.jobs.map((j) => [g.name, j.customer_name, j.qty]));
  assert.ok(lines.length > 0, "the demo has something to buy");
  assert.deepEqual([ws.getCell("B5").value, ws.getCell("D5").value, ws.getCell("F5").value], lines[0]);
  assert.ok(!wb.getWorksheet("Totals by item").getRow(4).values.includes("Last cost (Rs)"), "no costs unless allowed");
  assert.ok(!ws.getRow(4).values.includes("Selling rate (Rs)"), "Operations' sheet has no selling rates");
  assert.ok(!J.procurementList(db).some((g) => g.jobs.some((j) => "sale_rate" in j)), "nor does the procurement screen");
  // a director's sheet: each line's selling rate and value, and the selling value per item
  const dwb = new ExcelJS.Workbook();
  await dwb.xlsx.load((await procurementXlsx(db, { name: "Hassan" }, { canCost: true, canSale: true })).buffer);
  const dws = dwb.getWorksheet("What to buy");
  const hd = dws.getRow(4).values;
  const [rc, vc] = [hd.indexOf("Selling rate (Rs)"), hd.indexOf("Selling value (Rs)")];
  assert.ok(rc > 0 && vc > 0 && hd.includes("Last cost (Rs)"));
  const first = J.procurementList(db, { withSale: true })[0].jobs[0];
  assert.equal(dws.getRow(5).getCell(rc).value, first.sale_rate);
  assert.equal(dws.getRow(5).getCell(vc).value, Math.round(first.qty * first.sale_rate * 100) / 100);
  assert.ok(dwb.getWorksheet("Totals by item").getRow(4).values.includes("Selling value (Rs)"));

  assert.throws(() => startFresh(db, 1, { confirm: "yes" }, file), /Type DELETE/);
  const users = db.prepare("SELECT COUNT(*) n FROM users").get().n;
  const r = startFresh(db, 1, { confirm: "DELETE", keepItems: true }, file);
  assert.ok(existsSync(r.backup), "a copy is saved first");
  for (const t of ["documents", "jobs", "payments", "expenses", "stock_moves", "contacts"]) assert.equal(db.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n, 0, t);
  assert.ok(db.prepare("SELECT COUNT(*) n FROM items").get().n > 0, "items kept");
  assert.equal(db.prepare("SELECT SUM(stock_qty) s FROM items").get().s, 0);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM users").get().n, users);
  assert.equal(JSON.parse(db.prepare("SELECT value FROM settings WHERE key = 'nextNumbers'").get().value).invoice, 1);
  const c = Number(db.prepare("INSERT INTO contacts (type, name) VALUES ('customer', 'Texmark')").run().lastInsertRowid);
  const doc = B.saveDocument(db, 1, { kind: "invoice", contact_id: c, date: "2026-10-19", status: "draft", lines: [{ description: "x", qty: 1, rate: 10 }] });
  assert.equal(db.prepare("SELECT number FROM documents WHERE id = ?").get(doc.id ?? doc).number, "INV-00001", "numbers start again");
  // the backup still has everything
  const old = openDb(r.backup);
  assert.ok(old.prepare("SELECT COUNT(*) n FROM documents").get().n > 0);
  old.close();
  db.close();
});

test("QA round: buying, delivering and invoicing follow the real paperwork", async () => {
  const db = openDb(":memory:");
  const director = ensureAdmin(db);
  seedDemo(db);
  const server = createApp(db).listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const login = async (email, password = "demo1234") => (await fetch(`${base}/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }) })).headers.get("set-cookie").split(";")[0];
  const call = async (ck, method, path, body) => {
    const r = await fetch(base + path, { method, headers: { cookie: ck, "content-type": "application/json", "x-reason": "test" }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json() };
  };
  const one = (sql, ...a) => db.prepare(sql).get(...a);
  try {
    const [dir, sales, pur] = [await login(director.email, director.password), await login("sales@zidane.com.pk"), await login("purchaser@zidane.com.pk")];
    const cust = one("SELECT id FROM contacts WHERE type = 'customer'").id;
    const sup = one("SELECT id FROM contacts WHERE type = 'supplier'").id;
    const [a, b] = db.prepare("SELECT id FROM items ORDER BY id LIMIT 2").all().map((r) => r.id);
    // a Job needs real quantities and rates
    assert.equal((await call(sales, "POST", "/jobs", { customer_id: cust, items: [{ item_id: a, qty: 0, sale_rate: 10 }] })).status, 400);
    assert.equal((await call(sales, "POST", "/jobs", { customer_id: cust, items: [{ item_id: a, qty: -5, sale_rate: 10 }] })).status, 400);
    assert.equal((await call(sales, "POST", "/jobs", { customer_id: cust, items: [{ item_id: a, qty: 5, sale_rate: -1 }] })).status, 400);
    const job = (await call(sales, "POST", "/jobs", { customer_id: cust, items: [{ item_id: a, qty: 15, sale_rate: 100 }, { item_id: b, qty: 4, sale_rate: 50 }] })).body.id;
    const ji = (item) => one("SELECT * FROM job_items WHERE job_id = ? AND item_id = ?", job, item);
    // a supplier bill for part of the Job: that line becomes partly bought, and What to buy shows only the rest
    const bill1 = await call(pur, "POST", "/documents", { kind: "bill", contact_id: sup, job_id: job, reference: "QA-1", status: "open", charges: 500, charges_label: "Rickshaw", lines: [{ item_id: a, qty: 10, rate: 80 }] });
    assert.equal(bill1.status, 200);
    assert.equal(ji(a).procurement_status, "partial");
    assert.equal(ji(b).procurement_status, "to_buy");
    const g = J.procurementList(db).find((x) => x.item_id === a).jobs.find((x) => x.job_id === job);
    assert.deepEqual([g.qty, g.ordered, g.bought], [5, 15, 10]);
    // the rest on a second bill: bought
    await call(pur, "POST", "/documents", { kind: "bill", contact_id: sup, job_id: job, reference: "QA-2", status: "open", lines: [{ item_id: a, qty: 5, rate: 90 }] });
    assert.equal(ji(a).procurement_status, "bought");
    assert.ok(!J.procurementList(db).some((x) => x.item_id === a && x.jobs.some((j) => j.job_id === job)), "nothing left to buy for it");
    // freight on a bill is part of the Job's cost
    assert.equal(J.jobEconomics(db, job).purchases, 10 * 80 + 500 + 5 * 90);
    // "from stock" only when the stock is really there
    db.prepare("UPDATE items SET stock_qty = 2 WHERE id = ?").run(b);
    assert.equal((await call(pur, "POST", `/job-items/${ji(b).id}/procurement`, { status: "from_stock" })).status, 400);
    db.prepare("UPDATE items SET stock_qty = 50 WHERE id = ?").run(b);
    assert.equal((await call(pur, "POST", `/job-items/${ji(b).id}/procurement`, { status: "from_stock" })).status, 200);
    assert.equal(one("SELECT ops_status FROM jobs WHERE id = ?", job).ops_status, "purchase_complete");

    // what's bought can go out before Operations marks the whole Job ready; a part delivery isn't "delivered"
    const dc = (await call(sales, "POST", `/jobs/${job}/dc`)).body.id;
    assert.ok(dc, "bought goods can go out");
    const lines = db.prepare("SELECT item_id, qty FROM document_lines WHERE document_id = ?").all(dc);
    assert.equal((await call(sales, "PUT", `/documents/${dc}`, { contact_id: cust, job_id: job, lines: lines.map((l) => (l.item_id === a ? { ...l, qty: 10 } : l)).filter((l) => l.item_id === a) })).status, 200);
    assert.equal((await call(sales, "POST", `/documents/${dc}/status`, { status: "issued" })).status, 200);
    assert.equal((await call(sales, "POST", `/documents/${dc}/sign`, { name: "Store" })).status, 200);
    assert.equal(one("SELECT ops_status FROM jobs WHERE id = ?", job).ops_status, "dispatched", "10 of 15 signed for: not delivered yet");
    let home = (await call(sales, "GET", "/reports/home")).body;
    assert.ok(home.queues.find((q) => q.key === "inv").items.some((i) => i.label.includes(one("SELECT number FROM jobs WHERE id = ?", job).number)), "the signed part waits for its invoice");
    const inv = (await call(sales, "POST", `/jobs/${job}/invoice`)).body.id;
    assert.deepEqual(db.prepare("SELECT item_id, qty FROM document_lines WHERE document_id = ?").all(inv).map((l) => [l.item_id, l.qty]), [[a, 10]], "only what was delivered");
    assert.equal((await call(sales, "POST", `/documents/${inv}/status`, { status: "open" })).status, 200);
    // the Job's DC and invoice point at each other
    const invView = (await call(sales, "GET", `/documents/${inv}`)).body;
    assert.ok(invView.related.some((r) => r.id === dc && r.kind === "dc"));
    assert.ok(!invView.related.some((r) => r.kind === "bill"), "Sales doesn't see the supplier bills of the Job");
    // an issued invoice is voided, not deleted (unless a director does it)
    assert.equal((await call(sales, "DELETE", `/documents/${inv}`)).status, 202, "Sales can only ask a director to delete it");
    assert.ok(db.prepare("SELECT 1 FROM documents WHERE id = ?").get(inv), "still there until a director approves");
    // correcting the Job: what's billed / delivered / invoiced holds; other lines can change or go
    const items = db.prepare("SELECT * FROM job_items WHERE job_id = ? ORDER BY id").all(job);
    const put = (lines) => call(sales, "PUT", `/jobs/${job}`, { items: lines });
    assert.match((await put([{ id: items[0].id, item_id: a, qty: 8, sale_rate: 100 }, { id: items[1].id, item_id: b, qty: 4, sale_rate: 50 }])).body.error, /can't go below/, "10 delivered and invoiced");
    assert.equal((await put([{ id: items[0].id, item_id: a, qty: 12, sale_rate: 100 }, { id: items[1].id, item_id: b, qty: 4, sale_rate: 50 }])).status, 200, "15 bought but the customer wants 12: fine, extra stays in stock");
    assert.match((await put([{ id: items[1].id, item_id: b, qty: 4, sale_rate: 50 }])).body.error, /can't be removed/);
    const c3 = db.prepare("SELECT id FROM items ORDER BY id LIMIT 1 OFFSET 2").get().id;
    assert.equal((await put([{ id: items[0].id, item_id: a, qty: 15, sale_rate: 110 }, { item_id: c3, qty: 2, sale_rate: 70 }])).status, 200, "b goes, a new line comes");
    assert.deepEqual(db.prepare("SELECT item_id, qty, sale_rate, procurement_status FROM job_items WHERE job_id = ? ORDER BY id").all(job).map((r) => [r.item_id, r.qty, r.sale_rate, r.procurement_status]),
      [[a, 15, 110, "bought"], [c3, 2, 70, "to_buy"]]);
    // the rest still shows as to deliver
    home = (await call(sales, "GET", "/reports/home")).body;
    assert.ok(home.queues.find((q) => q.key === "dc").items.some((i) => /Part delivered/.test(i.sub)), "the rest of the order is still to deliver");
    void dir;
  } finally {
    server.close();
  }
});

test("P&L: credit notes take back the sale (and the cost when goods return); bill charges are a cost", () => {
  const { db, c, s: sup, i } = fresh();
  db.prepare("UPDATE items SET purchase_rate = 60, stock_qty = 100 WHERE id = ?").run(i);
  const d = "2026-10-10";
  B.saveDocument(db, 1, { kind: "invoice", contact_id: c, date: d, status: "open", lines: [{ item_id: i, qty: 10, rate: 100 }] });
  B.saveDocument(db, 1, { kind: "credit_note", contact_id: c, date: d, status: "open", return_stock: 1, lines: [{ item_id: i, qty: 2, rate: 100 }] });
  B.saveDocument(db, 1, { kind: "bill", contact_id: sup, date: d, status: "open", charges: 500, lines: [{ item_id: i, qty: 5, rate: 60 }] });
  const p = R.profitAndLoss(db, "2026-10-01", "2026-10-31");
  assert.equal(p.revenue, 800);
  assert.equal(p.returns, 200);
  assert.equal(p.cogs, 8 * 60);
  assert.ok(p.expense_breakdown.some((e) => e.amount === 500 && /supplier bills/.test(e.category)));
  assert.equal(p.net_profit, 800 - 480 - 500);
});

// an Oracle-style PO like Rajby's: headings on several lines, the item's name above and below its numbers,
// group headings with their own totals, a tax % per line, and a SHIP TO block
async function fakeOraclePo() {
  const PDFDocument = (await import("pdfkit")).default;
  const pdf = new PDFDocument({ size: "A4", margin: 10 });
  const chunks = []; pdf.on("data", (c) => chunks.push(c));
  const done = new Promise((ok) => pdf.on("end", () => ok(Buffer.concat(chunks))));
  const t = (s, x, y) => pdf.text(s, x, y, { lineBreak: false });
  pdf.font("Helvetica").fontSize(7);
  t("RAJBY INDUSTRIES (PRIVATE) LIMITED", 159, 72); t("Operating Unit:", 401, 72); t("CUT TO PACK - PVT", 482, 72);
  t("PO Number:", 401, 92); t("23552", 482, 92); t("PURCHASE ORDER", 213, 112); t("Date:", 401, 112); t("12-OCT-2026 09:35:21 AM", 482, 112);
  t("Buyer:", 401, 124); t("Muhammad Tayyab", 482, 124);
  t("SUPPLIER INFORMATION", 23, 184); t("SHIP TO", 361, 184);
  t("Supplier Name:", 23, 193); t("Zidane Corporation", 118, 193); t("Name:", 361, 193); t("MAIN STORE", 442, 193);
  t("Address:", 23, 203); t("B-55 PNT", 118, 203); t("Address:", 361, 203); t("Plot # 8 Sector 27", 442, 203);
  t("NTN:", 23, 240); t("5795308-1", 118, 240); t("Payment Terms:", 361, 250); t("30 Days", 442, 250);
  t("Description:", 361, 259); t("Plumbing", 442, 259); t("work. Withholding Tax Is Applied.", 442, 269);
  // heading on several lines
  t("Tol", 391, 345); t("Tax", 558, 345); t("Amount", 580, 345);
  t("Line", 12, 349); t("Note to", 228, 349); t("Requester/", 272, 349); t("Cost", 363, 349); t("Amount", 483, 349); t("Tax", 529, 349);
  t("Item Description", 63, 353); t("UOM", 161, 353); t("EDA", 197, 353); t("Location", 323, 353); t("Quantity", 407, 353); t("Rate", 448, 353); t("%", 562, 353); t("Including", 578, 353);
  t("No.", 15, 357); t("Supplier", 227, 357); t("Req#", 282, 357); t("Center", 360, 357); t("%", 393, 357); t("Excluding Tax", 475, 357); t("Amount", 523, 357);
  t("Tax", 587, 360);
  let y = 372;
  const item = (no, code, name, unit, qty, rate, tax) => {
    t(code, 33, y); t("CONST", 359, y);
    t("Imdad /", 265, y + 5); t("MAIN", 328, y + 5);
    t(String(no), 18, y + 9); t(unit, 162, y + 9); t("-", 240, y + 9); t("5", 394, y + 9); t(String(qty), 419, y + 9); t(rate.toFixed(2), 444, y + 9);
    t((qty * rate).toLocaleString("en-US", { minimumFractionDigits: 2 }), 481, y + 9); t((qty * rate * tax / 100).toFixed(2), 525, y + 9);
    t(name, 33, y + 13); t("31267", 281, y + 13); t("STORE", 325, y + 13); t(`${tax}%`, 560, y + 13);
    y += 30;
  };
  t("Mechanical Items", 33, y); y += 10;
  item(1, "515-00018795-00000-01", "MUSLIM SHOWER.", "SET", 4, 800, 5);
  t("Mechanical Items Total", 70, y); t("4", 419, y); t("3,200.00", 482, y); y += 20;
  t("Electrical Items", 33, y); y += 10;
  item(2, "515-00020001-00000-01", "LED TUBE LIGHT 20W", "NOS", 10, 450, 0);
  t("Electrical Items Total", 70, y); t("10", 419, y); t("4,500.00", 482, y); y += 30;
  t("TOTAL:", 379, y); t("7,700.00", 566, y); t("GRAND TOTAL:", 379, y + 18); t("PKR", 511, y + 18); t("7,860.00", 566, y + 18);
  pdf.end();
  return done;
}

test("an Oracle-style PO (headings on several lines, names around the numbers) is read without AI", async () => {
  const { parseOrderPdf } = await import("./poparse.js");
  const x = await parseOrderPdf(await fakeOraclePo());
  assert.equal(x.doc_type, "customer_order");
  assert.equal(x.party_name, "RAJBY INDUSTRIES (PRIVATE) LIMITED");
  assert.equal(x.reference, "23552");
  assert.equal(x.date, "2026-10-12");
  assert.equal(x.buyer_name, "Muhammad Tayyab");
  assert.equal(x.payment_terms_days, 30);
  assert.equal(x.delivery_location, "MAIN STORE, Plot # 8 Sector 27");
  assert.equal(x.notes, "Plumbing work. Withholding Tax Is Applied.");
  assert.equal(x.total, 7860);
  assert.equal(x.party_ntn, null, "the NTN in the supplier block is ours");
  assert.deepEqual(x.lines.map((l) => [l.description, l.qty, l.unit, l.rate, l.tax_rate]), [
    ["MUSLIM SHOWER.", 4, "SET", 800, 5], ["LED TUBE LIGHT 20W", 10, "NOS", 450, 0]]);
});

test("tax withheld by the customer settles the invoice and shows in the tax report", () => {
  const { db, c, i } = fresh();
  const inv = B.saveDocument(db, 1, { kind: "invoice", contact_id: c, date: "2026-10-10", status: "open", lines: [{ item_id: i, qty: 10, rate: 1000, tax_rate: 18 }] });
  // Rs 11,800 invoice: customer keeps 4.5% income tax on the gross and 1/5 of the sales tax, pays the rest
  const it = 531, st = 360;
  const pay = B.recordPayment(db, 1, { direction: "in", document_id: inv, amount: 11800 - it - st, wht_income: it, wht_sales: st, date: "2026-10-15" });
  assert.equal(B.paidAmount(db, inv), 11800, "fully settled");
  assert.equal(B.unusedAmount(db, pay), 0);
  const t = R.taxSummary(db, "2026-10-01", "2026-10-31");
  assert.deepEqual(t.withheld_by_customers, { income: it, sales: st });
  const s = B.statement(db, c);
  assert.equal(s.rows.at(-1).payment, 11800);
  assert.equal(s.closing, 0);
  assert.match(s.rows.at(-1).details, /tax withheld Rs 891/);
  assert.throws(() => B.recordPayment(db, 1, { direction: "in", contact_id: c, amount: 10, wht_income: -1 }), /negative/);
});

test("one customer PO makes one Job; a Job made twice by mistake can be deleted", () => {
  const { db, c, i } = fresh();
  const job = J.createJob(db, 1, { customer_id: c, customer_po_number: "ORD-139826", items: [{ item_id: i, qty: 200, sale_rate: 10 }] });
  assert.throws(() => J.createJob(db, 1, { customer_id: c, customer_po_number: " ord-139826 ", items: [{ item_id: i, qty: 200, sale_rate: 10 }] }), /already the Job for PO/);
  // as if a double tap had got through before this rule
  db.prepare("INSERT INTO jobs (number, customer_id, customer_po_number) VALUES ('JOB-X', ?, 'ORD-139826')").run(c);
  const dup = db.prepare("SELECT id FROM jobs WHERE number = 'JOB-X'").get().id;
  db.prepare("INSERT INTO job_items (job_id, item_id, qty) VALUES (?, ?, 200)").run(dup, i);
  db.prepare("INSERT INTO inbox_messages (source, status, result_kind, result_id) VALUES ('email', 'done', 'job', ?)").run(dup);
  J.deleteJob(db, 1, dup);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM jobs").get().n, 1);
  assert.equal(db.prepare("SELECT result_id FROM inbox_messages").get().result_id, job, "the PO now points at the Job that stays");
  B.saveDocument(db, 1, { kind: "dc", contact_id: c, job_id: job, status: "draft", lines: [{ item_id: i, qty: 1, rate: 0 }] });
  assert.throws(() => J.deleteJob(db, 1, job), /belongs to this Job/);
});

test("finance home: cash now from the opening balance, a 12-week forecast, and how late each customer pays", async () => {
  const { financeHome, paymentHabits } = await import("./finance.js");
  const { db, c, s: sup, i } = fresh();
  const t = B.today ? B.today() : new Date().toISOString().slice(0, 10);
  const day = (n) => new Date(Date.parse(t) + n * 864e5).toISOString().slice(0, 10);
  // history: an invoice due 20 days ago, paid 10 days late
  const old = B.saveDocument(db, 1, { kind: "invoice", contact_id: c, date: day(-50), due_date: day(-20), status: "open", lines: [{ item_id: i, qty: 1, rate: 1000 }] });
  B.recordPayment(db, 1, { direction: "in", document_id: old, amount: 1000, date: day(-10) });
  assert.equal(paymentHabits(db)[c].avg_late, 10);
  // open: an invoice due in 5 days (expected ~15 days out with the habit), a bill due in 2 days
  B.saveDocument(db, 1, { kind: "invoice", contact_id: c, date: t, due_date: day(5), status: "open", lines: [{ item_id: i, qty: 1, rate: 7000 }] });
  B.saveDocument(db, 1, { kind: "bill", contact_id: sup, date: t, due_date: day(2), status: "open", lines: [{ item_id: i, qty: 1, rate: 3000 }] });
  B.setSetting(db, "financeAssumptions", { openingCash: 50000, openingDate: day(-30), monthlyFixed: 52000 });
  const f = financeHome(db);
  assert.equal(f.cash.now, 51000, "opening + the receipt since");
  assert.equal(f.weeks.length, 12);
  assert.equal(f.weeks[0].out, 3000 + 12000, "the bill and a week of fixed costs");
  assert.equal(f.weeks[2].in, 7000, "paid ~15 days out, in the third week");
  assert.equal(f.customers[0].delay_used, 10);
  assert.equal(f.customers[0].habit_label, "A bit late");
  // a customer-specific assumption wins over history
  B.setSetting(db, "financeAssumptions", { openingCash: 50000, openingDate: day(-30), monthlyFixed: 52000, delays: { [c]: 0 } });
  assert.equal(financeHome(db).weeks[0].in, 7000);
});

test("emails that aren't orders are set aside quietly; a customer's query goes to Sales", async () => {
  const { addMessage, processMessage } = await import("./inbox.js");
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const dir = mkdtempSync(join(tmpdir(), "zb-junk-"));
  const db = openDb(":memory:");
  ensureAdmin(db);
  seedDemo(db);
  const logo = { filename: "image001.jpg", mime: "image/jpeg", buffer: Buffer.alloc(2000, 1) };
  const junk = addMessage(db, dir, { source: "email", message_id: "a", subject: "Inbox zero", body_text: "Tips for a tidy mailbox", files: [logo] });
  const ledger = addMessage(db, dir, { source: "email", message_id: "b", subject: "RE: Commission Ledger – 16 july 2026", body_text: "Please find the ledger.", files: [] });
  const loc = addMessage(db, dir, { source: "email", message_id: "d", from_addr: "Google Maps <noreply-maps-timeline@google.com>", subject: "Ali is sharing their location with you", body_text: "See where they are and get directions for delivery", files: [] });
  const rfq = addMessage(db, dir, { source: "email", message_id: "c", subject: "RFQ Against PR # 496", body_text: "Kindly share your best rates.", files: [logo] });
  for (const id of [junk, ledger, loc, rfq]) await processMessage(db, dir, id);
  assert.equal(db.prepare("SELECT status FROM inbox_messages WHERE id = ?").get(loc).status, "ignored", "Google location sharing is junk even with 'delivery' in it");
  const st = (id) => db.prepare("SELECT status FROM inbox_messages WHERE id = ?").get(id).status;
  assert.equal(st(junk), "ignored");
  assert.equal(st(ledger), "ignored");
  assert.equal(st(rfq), "error", "kept in To do for Sales");
  assert.ok(db.prepare("SELECT 1 FROM notifications WHERE title LIKE 'Query by email%'").get());
  assert.ok(!db.prepare("SELECT 1 FROM notifications WHERE title LIKE '%Inbox zero%'").get(), "no noise for junk");
});

test("one supplier bill for two Jobs, and one cost shared by two Jobs: each Job carries its own part", async () => {
  const db = openDb(":memory:");
  const director = ensureAdmin(db);
  seedDemo(db);
  const server = createApp(db).listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const login = async (email, password = "demo1234") => (await fetch(`${base}/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }) })).headers.get("set-cookie").split(";")[0];
  const call = async (ck, method, path, body) => { const r = await fetch(base + path, { method, headers: { cookie: ck, "content-type": "application/json", "x-reason": "test" }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, body: await r.json() }; };
  try {
    const [sales, pur] = [await login("sales@zidane.com.pk"), await login("purchaser@zidane.com.pk")];
    void director;
    const cust = db.prepare("SELECT id FROM contacts WHERE type = 'customer'").get().id;
    const sup = db.prepare("SELECT id FROM contacts WHERE type = 'supplier'").get().id;
    const it = db.prepare("SELECT id FROM items ORDER BY id LIMIT 1").get().id;
    const j1 = (await call(sales, "POST", "/jobs", { customer_id: cust, customer_po_number: "A-1", items: [{ item_id: it, qty: 10, sale_rate: 100 }] })).body.id;
    const j2 = (await call(sales, "POST", "/jobs", { customer_id: cust, customer_po_number: "B-2", items: [{ item_id: it, qty: 20, sale_rate: 100 }] })).body.id;
    // bearings for both POs on one bill, with Rs 600 freight; the bill itself is "for stock"
    const r = await call(pur, "POST", "/documents", { kind: "bill", contact_id: sup, reference: "MIX-1", status: "open", charges: 600, lines: [{ item_id: it, qty: 10, rate: 80, job_id: j1 }, { item_id: it, qty: 20, rate: 80, job_id: j2 }] });
    assert.equal(r.status, 200);
    const ji = (j) => db.prepare("SELECT procurement_status FROM job_items WHERE job_id = ?").get(j).procurement_status;
    assert.equal(ji(j1), "bought");
    assert.equal(ji(j2), "bought");
    // each Job's cost: its own line plus its share of the freight (by amount: 1/3 and 2/3)
    assert.equal(J.jobEconomics(db, j1).purchases, 800 + 200);
    assert.equal(J.jobEconomics(db, j2).purchases, 1600 + 400);
    assert.ok(J.jobDetail(db, j2, () => true).documents.some((d) => d.id === r.body.id), "the bill shows on both Jobs");
    // a Rs 900 rickshaw for both: shared by Job value (1000 : 2000)
    const pv = await call(pur, "POST", "/expenses/split", { category: "Freight", amount: 900, job_ids: [j1, j2], preview: true });
    assert.deepEqual(pv.body.shares.map((s) => s.amount), [300, 600]);
    assert.equal(db.prepare("SELECT COUNT(*) n FROM expenses WHERE category = 'Freight' AND amount IN (300, 600)").get().n, 0, "preview saves nothing");
    await call(pur, "POST", "/expenses/split", { category: "Freight", amount: 900, job_ids: [j1, j2] });
    assert.equal(J.jobEconomics(db, j1).direct_costs, 300);
    assert.equal(J.jobEconomics(db, j2).direct_costs, 600);
    const eq = await call(pur, "POST", "/expenses/split", { category: "Labour", amount: 1001, job_ids: [j1, j2], mode: "equal", preview: true });
    assert.deepEqual(eq.body.shares.map((s) => s.amount), [500.5, 500.5]);
  } finally {
    server.close();
  }
});

test("what each open Job still needs per item (for splitting a combined bill), leaving out the bill being edited", () => {
  const { db, c, s: sup, i } = fresh();
  const j1 = J.createJob(db, 1, { customer_id: c, customer_po_number: "P-1400", items: [{ item_id: i, qty: 42, sale_rate: 240 }] });
  const j2 = J.createJob(db, 1, { customer_id: c, customer_po_number: "P-2100", items: [{ item_id: i, qty: 100, sale_rate: 240 }] });
  const bill = B.saveDocument(db, 1, { kind: "bill", contact_id: sup, job_id: j1, status: "open", lines: [{ item_id: i, qty: 142, rate: 210 }] });
  assert.deepEqual(J.jobNeeds(db).map((n) => [n.job_id, n.left]), [[j2, 100]], "the bill (all on P-1400's name) covers P-1400 only");
  assert.deepEqual(J.jobNeeds(db, bill).map((n) => [n.job_id, n.left]), [[j1, 42], [j2, 100]], "re-matching that bill sees both needs");
});

test("company renamed to Zidane Corporation on start, unless the name was changed by hand", async () => {
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const dir = mkdtempSync(join(tmpdir(), "zb-name-"));
  const file = join(dir, "a.db");
  let db = openDb(file);
  db.prepare("UPDATE settings SET value = ? WHERE key = 'company'").run(JSON.stringify({ name: "Zidane Wholesale Solutions", phone: "021 1" }));
  db.close();
  db = openDb(file);
  assert.deepEqual(B.getSetting(db, "company"), { name: "Zidane Corporation", phone: "021 1" }, "old default name moves over, the rest is kept");
  db.prepare("UPDATE settings SET value = ? WHERE key = 'company'").run(JSON.stringify({ name: "Zidane Pvt Ltd" }));
  db.close();
  db = openDb(file);
  assert.equal(B.getSetting(db, "company").name, "Zidane Pvt Ltd", "a name typed in Settings is never overwritten");
  db.close();
});

test("sign-in: 8 wrong passwords lock that email for a while, even the right password; others still get in", async () => {
  const db = openDb(":memory:");
  const director = ensureAdmin(db);
  seedDemo(db);
  const server = createApp(db).listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const login = (email, password) => fetch(`${base}/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }) });
  try {
    for (let i = 0; i < 8; i++) assert.equal((await login("sales@zidane.com.pk", "guess" + i)).status, 401);
    assert.equal((await login("sales@zidane.com.pk", "demo1234")).status, 429, "locked after 8 wrong tries");
    assert.equal((await login("Sales@Zidane.com.pk ", "x")).status, 429, "same email in other case/spaces is the same lock");
    assert.equal((await login(director.email, director.password)).status, 200, "another account is not locked");
    assert.ok(db.prepare("SELECT COUNT(*) c FROM activity WHERE action = 'failed sign-in'").get().c >= 8, "wrong tries are logged");
  } finally {
    server.close();
  }
});

test("attachments: a customer's PO (selling rates) is hidden from Operations, a supplier's quotation (costs) from Sales", async () => {
  const db = openDb(":memory:");
  const director = ensureAdmin(db);
  seedDemo(db);
  const server = createApp(db, { uploadDir: mkdtempSync(join(tmpdir(), "zb-att-")) }).listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const login = async (email, password = "demo1234") => (await fetch(`${base}/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }) })).headers.get("set-cookie").split(";")[0];
  const call = async (ck, path, body) => {
    const r = await fetch(base + path, { method: body ? "POST" : "GET", headers: { cookie: ck, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: r.headers.get("content-type")?.includes("json") ? await r.json() : null };
  };
  try {
    const [dir, sales, ops] = [await login(director.email, director.password), await login("sales@zidane.com.pk"), await login("operations@zidane.com.pk")];
    const job = db.prepare("SELECT id FROM jobs LIMIT 1").get().id;
    const png = Buffer.from("89504e470d0a1a0a", "hex").toString("base64");
    const po = (await call(dir, "/attachments", { entity: "job", entity_id: job, filename: "po.png", mime: "image/png", data: png, label: "Customer PO" })).body.id;
    const q = (await call(dir, "/attachments", { entity: "job", entity_id: job, filename: "q.png", mime: "image/png", data: png, label: "Supplier quotation" })).body.id;
    await call(dir, "/attachments", { entity: "job", entity_id: job, filename: "truck.png", mime: "image/png", data: png, label: "Delivery photo" });
    const names = async (ck) => (await call(ck, `/attachments?entity=job&entity_id=${job}`)).body.map((a) => a.filename).sort();
    assert.deepEqual(await names(dir), ["po.png", "q.png", "truck.png"]);
    assert.deepEqual(await names(ops), ["q.png", "truck.png"], "Operations doesn't see the customer's PO");
    assert.deepEqual(await names(sales), ["po.png", "truck.png"], "Sales doesn't see the supplier's quotation");
    assert.equal((await call(ops, `/attachments/${po}/file`)).status, 404);
    assert.equal((await call(sales, `/attachments/${q}/file`)).status, 404);
    assert.equal((await call(sales, `/attachments/${po}/file`)).status, 200);
  } finally { server.close(); }
});

test("item history popup: Jobs for Sales and Operations, each sees only their own rates and papers", async () => {
  const db = openDb(":memory:");
  const director = ensureAdmin(db);
  seedDemo(db);
  const server = createApp(db).listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const login = async (email, password = "demo1234") => (await fetch(`${base}/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }) })).headers.get("set-cookie").split(";")[0];
  const get = async (ck, path) => (await fetch(base + path, { headers: { cookie: ck } })).json();
  try {
    const item = db.prepare("SELECT ji.item_id FROM job_items ji JOIN document_lines l ON l.item_id = ji.item_id JOIN documents d ON d.id = l.document_id AND d.kind = 'bill' WHERE ji.item_id IS NOT NULL LIMIT 1").get().item_id;
    const [dir, sales, ops] = [await login(director.email, director.password), await login("sales@zidane.com.pk"), await login("operations@zidane.com.pk")];
    const d = await get(dir, `/items/${item}`), s = await get(sales, `/items/${item}`), o = await get(ops, `/items/${item}`);
    assert.ok(d.jobs.length > 0 && d.jobs[0].sale_rate !== undefined);
    assert.equal(o.jobs.length, d.jobs.length, "Operations sees the Jobs");
    assert.ok(o.jobs.every((j) => j.sale_rate === undefined), "… without the customer's rate");
    assert.ok(!o.transactions.some((t) => ["quote", "invoice"].includes(t.kind)), "no quotes / invoices for Operations");
    assert.ok(o.transactions.some((t) => t.kind === "bill"));
    assert.ok(!s.transactions.some((t) => ["po", "bill"].includes(t.kind)), "no POs / bills for Sales");
    assert.equal(s.rates.purchase, undefined);
  } finally { server.close(); }
});

test("buying again: a PO / bill line shows the item's last bill from any supplier, and a cheaper one if there was", () => {
  const db = openDb(":memory:");
  ensureAdmin(db);
  seedDemo(db);
  const all = () => true;
  const [s1, s2] = db.prepare("SELECT id, name FROM contacts WHERE type = 'supplier' LIMIT 2").all();
  const item = db.prepare("INSERT INTO items (name, unit) VALUES ('Test Mop', 'pcs')").run().lastInsertRowid;
  B.saveDocument(db, 1, { kind: "bill", contact_id: s1.id, date: "2026-09-01", status: "open", lines: [{ item_id: item, qty: 5, rate: 90 }] });
  const b2 = B.saveDocument(db, 1, { kind: "bill", contact_id: s2.id, date: "2026-10-01", status: "open", lines: [{ item_id: item, qty: 5, rate: 100, discount_pct: 10 }] });
  B.saveDocument(db, 1, { kind: "bill", contact_id: s1.id, date: "2026-10-05", status: "draft", lines: [{ item_id: item, qty: 5, rate: 50 }] });
  let x = I.lastPurchases(db, [item], all)[item];
  assert.deepEqual([x.last.rate, x.last.supplier, x.last.date], [90, s2.name, "2026-10-01"], "after discount, a draft doesn't count");
  assert.equal(x.cheapest, null, "same rate elsewhere is not 'cheaper'");
  B.saveDocument(db, 1, { kind: "bill", contact_id: s1.id, date: "2026-10-03", status: "open", lines: [{ item_id: item, qty: 5, rate: 80 }] });
  x = I.lastPurchases(db, [item], all)[item];
  assert.equal(x.last.rate, 80);
  x = I.lastPurchases(db, [item], all, db.prepare("SELECT MAX(id) AS m FROM documents WHERE kind = 'bill' AND status = 'open'").get().m)[item];
  assert.equal(x.last.document_id, b2, "the bill being edited is left out");
  assert.deepEqual(I.lastPurchases(db, [item], (p) => p !== "cost.view"), {}, "no costs for Sales");
});

test("Telegram alerts and API keys: not for Operations, and an old key of theirs stops working", async () => {
  const db = openDb(":memory:");
  const director = ensureAdmin(db);
  seedDemo(db);
  B.setSetting(db, "apiKeysEnabled", true);
  const { createApiKey } = await import("./auth.js");
  const opsId = db.prepare("SELECT id FROM users WHERE role = 'operations'").get().id;
  const oldKey = createApiKey(db, opsId, "made before");
  const server = createApp(db).listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const login = async (email, password = "demo1234") => (await fetch(`${base}/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }) })).headers.get("set-cookie").split(";")[0];
  const st = async (headers, path, method = "GET") => (await fetch(base + path, { method, headers: { ...headers, "content-type": "application/json" }, body: method === "POST" ? "{}" : undefined })).status;
  try {
    const [dir, sales, ops, pur] = [await login(director.email, director.password), await login("sales@zidane.com.pk"), await login("operations@zidane.com.pk"), await login("purchaser@zidane.com.pk")];
    assert.equal(await st({ cookie: pur }, "/me/telegram"), 200, "the field purchaser keeps Telegram for bill photos");
    for (const ck of [ops]) {
      assert.equal(await st({ cookie: ck }, "/me/telegram"), 403);
      assert.equal(await st({ cookie: ck }, "/me/telegram", "POST"), 403);
      assert.equal(await st({ cookie: ck }, "/api-keys"), 403);
      assert.equal(await st({ cookie: ck }, "/api-keys", "POST"), 403);
    }
    assert.equal(await st({ cookie: sales }, "/api-keys"), 200);
    assert.equal(await st({ cookie: dir }, "/me/telegram"), 200);
    assert.equal(await st({ authorization: `Bearer ${oldKey}` }, "/jobs"), 401, "an Operations key made earlier no longer works");
  } finally { server.close(); }
});

test("a paid bill shows 'paid' on the Job and in item history, not 'open'", () => {
  const db = openDb(":memory:");
  ensureAdmin(db);
  seedDemo(db);
  const job = db.prepare("SELECT id FROM jobs LIMIT 1").get().id;
  const sup = db.prepare("SELECT id FROM contacts WHERE type = 'supplier' LIMIT 1").get().id;
  const item = db.prepare("SELECT id FROM items LIMIT 1").get().id;
  const bill = B.saveDocument(db, 1, { kind: "bill", contact_id: sup, job_id: job, status: "open", lines: [{ item_id: item, qty: 2, rate: 500 }] });
  const all = () => true;
  const st = () => J.jobDetail(db, job, all).documents.find((d) => d.id === bill).display_status;
  assert.equal(st(), "open");
  B.recordPayment(db, 1, { direction: "out", contact_id: sup, amount: 1000, date: "2026-11-14", mode: "bank", allocations: [{ document_id: bill, amount: 1000 }] });
  assert.equal(st(), "paid");
  assert.equal(I.itemTransactions(db, item, all).find((t) => t.id === bill).display_status, "paid");
});

test("a DC for a Job: the Job's customer only, the Job's items only, no more than is left, and locked once invoiced", () => {
  const db = openDb(":memory:");
  ensureAdmin(db);
  seedDemo(db);
  const [c1, c2] = db.prepare("SELECT id FROM contacts WHERE type = 'customer' LIMIT 2").all().map((r) => r.id);
  const [a, b, other] = db.prepare("SELECT id FROM items LIMIT 3").all().map((r) => r.id);
  const job = J.createJob(db, 1, { customer_id: c1, items: [{ item_id: a, qty: 10, sale_rate: 100 }, { item_id: b, qty: 5, sale_rate: 50 }] });
  const jobId = job.id ?? job;
  const dc = (lines, extra = {}) => ({ kind: "dc", contact_id: c1, job_id: jobId, status: "issued", lines, ...extra });
  const first = B.saveDocument(db, 1, dc([{ item_id: a, qty: 6 }]));
  assert.throws(() => B.saveDocument(db, 1, dc([{ item_id: a, qty: 5 }])), /only 4 .*left to deliver/);
  assert.throws(() => B.saveDocument(db, 1, dc([{ item_id: other, qty: 1 }])), /isn't on Job/);
  assert.throws(() => B.saveDocument(db, 1, dc([{ item_id: b, qty: 1 }], { contact_id: c2 })), /customer must be/);
  // editing: change qty within what's left is fine; another customer is not
  B.saveDocument(db, 1, dc([{ item_id: a, qty: 10 }]), first);
  assert.throws(() => B.saveDocument(db, 1, dc([{ item_id: a, qty: 11 }]), first), /left to deliver/);
  assert.throws(() => B.saveDocument(db, 1, dc([{ item_id: a, qty: 10 }], { contact_id: c2 }), first), /customer must be/);
  // invoiced: lines locked, notes still fine
  const num = db.prepare("SELECT number FROM documents WHERE id = ?").get(first).number;
  B.saveDocument(db, 1, { kind: "invoice", contact_id: c1, job_id: jobId, status: "open", dc_numbers: num, lines: [{ item_id: a, qty: 10, rate: 100 }] });
  assert.throws(() => B.saveDocument(db, 1, dc([{ item_id: a, qty: 9 }]), first), /already invoiced/);
  B.saveDocument(db, 1, dc([{ item_id: a, qty: 10 }], { notes: "gate 2" }), first);
  assert.equal(db.prepare("SELECT notes FROM documents WHERE id = ?").get(first).notes, "gate 2");
});

test("audit fixes: paisa-only balance is paid, duplicate item lines share totals, bought-without-bill holds profit, loose payments listed", () => {
  const db = openDb(":memory:");
  ensureAdmin(db);
  seedDemo(db);
  assert.equal(B.displayStatus({ kind: "bill", status: "open", total: 21295.01, due_date: "2026-01-01" }, 21295, "2026-11-14"), "paid");
  assert.equal(B.displayStatus({ kind: "bill", status: "open", total: 21296, due_date: "2026-01-01" }, 21295, "2026-11-14"), "overdue");
  const cust = db.prepare("SELECT id FROM contacts WHERE type = 'customer' LIMIT 1").get().id;
  const sup = db.prepare("SELECT id FROM contacts WHERE type = 'supplier' LIMIT 1").get().id;
  const [a, b] = db.prepare("SELECT id FROM items LIMIT 2").all().map((r) => r.id);
  const job = J.createJob(db, 1, { customer_id: cust, items: [{ item_id: a, qty: 2, sale_rate: 100 }, { item_id: a, qty: 2, sale_rate: 100 }, { item_id: b, qty: 5, sale_rate: 10 }] });
  const jobId = job.id ?? job;
  B.saveDocument(db, 1, { kind: "bill", contact_id: sup, job_id: jobId, status: "open", lines: [{ item_id: a, qty: 4, rate: 50 }] });
  const all = () => true;
  const d = J.jobDetail(db, jobId, all);
  assert.deepEqual(d.items.filter((i) => i.item_id === a).map((i) => i.purchased_qty), [2, 2], "4 billed shared as 2 + 2, not 4 and 4");
  const bLine = db.prepare("SELECT id FROM job_items WHERE job_id = ? AND item_id = ?").get(jobId, b).id;
  for (const r of db.prepare("SELECT id FROM job_items WHERE job_id = ?").all(jobId)) J.setItemProcurement(db, 1, r.id, "bought");
  const e = J.jobEconomics(db, jobId);
  assert.equal(e.cost_pending_reason, "bought_no_bill");
  assert.equal(e.bought_no_bill.length, 1);
  // a supplier payment left unapplied while the supplier has an open bill
  const bill = B.saveDocument(db, 1, { kind: "bill", contact_id: sup, status: "open", lines: [{ item_id: b, qty: 1, rate: 700 }] });
  B.recordPayment(db, 1, { direction: "out", contact_id: sup, amount: 700, date: "2026-11-14", mode: "bank" });
  const q = R.home(db, { id: 1, role: "director" }, all).queues.find((x) => x.key === "unapplied");
  assert.ok(q && q.items.length >= 1, "listed for Accounts");
  assert.ok(bLine && bill);
});

test("an invoice for a Job: only the Job's items, no more than ordered less what's invoiced, also when a draft is issued later", () => {
  const db = openDb(":memory:");
  ensureAdmin(db);
  seedDemo(db);
  const cust = db.prepare("SELECT id FROM contacts WHERE type = 'customer' LIMIT 1").get().id;
  const [a, other] = db.prepare("SELECT id FROM items LIMIT 2").all().map((r) => r.id);
  const job = J.createJob(db, 1, { customer_id: cust, items: [{ item_id: a, qty: 10, sale_rate: 100 }] });
  const jobId = job.id ?? job;
  const inv = (qty, status = "open", item = a) => ({ kind: "invoice", contact_id: cust, job_id: jobId, status, lines: [{ item_id: item, qty, rate: 100 }] });
  const first = B.saveDocument(db, 1, inv(6));
  assert.throws(() => B.saveDocument(db, 1, inv(5)), /only 4 .*left to invoice/);
  assert.throws(() => B.saveDocument(db, 1, inv(1, "open", other)), /isn't on Job/);
  assert.throws(() => B.saveDocument(db, 1, inv(11), first), /only 10 .*left to invoice/, "editing up past the Job");
  B.saveDocument(db, 1, inv(10), first);
  // a draft can be saved, but not issued past the Job
  const draft = B.saveDocument(db, 1, inv(3, "draft"));
  assert.throws(() => B.setStatus(db, 1, draft, "open"), /left to invoice/);
  // a credit note gives the quantity back
  B.saveDocument(db, 1, { kind: "credit_note", contact_id: cust, job_id: jobId, status: "open", lines: [{ item_id: a, qty: 3, rate: 100 }] });
  B.setStatus(db, 1, draft, "open");
});

test("credit days: a bill is due N days from its date; an invoice N days from the day it's submitted", () => {
  const db = openDb(":memory:");
  ensureAdmin(db);
  seedDemo(db);
  const cust = db.prepare("SELECT id FROM contacts WHERE type = 'customer' LIMIT 1").get().id;
  const sup = db.prepare("SELECT id FROM contacts WHERE type = 'supplier' LIMIT 1").get().id;
  const item = db.prepare("SELECT id FROM items LIMIT 1").get().id;
  const get = (id) => db.prepare("SELECT due_date, credit_days, submitted_date FROM documents WHERE id = ?").get(id);
  const bill = B.saveDocument(db, 1, { kind: "bill", contact_id: sup, date: "2026-11-01", status: "open", credit_days: 15, lines: [{ item_id: item, qty: 1, rate: 10 }] });
  assert.equal(get(bill).due_date, "2026-11-16");
  const inv = B.saveDocument(db, 1, { kind: "invoice", contact_id: cust, date: "2026-11-01", status: "open", credit_days: 30, lines: [{ item_id: item, qty: 1, rate: 10 }] });
  assert.equal(get(inv).due_date, "2026-12-01", "until submitted, from its date");
  B.markSubmitted(db, inv, "2026-11-10");
  assert.equal(get(inv).due_date, "2026-12-10", "30 days from submission");
  B.saveDocument(db, 1, { kind: "invoice", contact_id: cust, date: "2026-11-01", status: "open", credit_days: 45, lines: [{ item_id: item, qty: 1, rate: 10 }] }, inv);
  assert.equal(get(inv).due_date, "2026-12-25", "changed to 45 days, still from submission");
  // an old invoice with only a due date keeps its length when submitted
  const old = B.saveDocument(db, 1, { kind: "invoice", contact_id: cust, date: "2026-11-01", due_date: "2026-11-21", status: "open", lines: [{ item_id: item, qty: 1, rate: 10 }] });
  db.prepare("UPDATE documents SET credit_days = NULL WHERE id = ?").run(old);
  B.markSubmitted(db, old, "2026-11-05");
  assert.deepEqual([get(old).credit_days, get(old).due_date], [20, "2026-11-25"]);
});

test("invoice first, deliveries later: every DC issued afterwards joins the invoice, and leaves it if voided", () => {
  const db = openDb(":memory:");
  ensureAdmin(db);
  seedDemo(db);
  const cust = db.prepare("SELECT id FROM contacts WHERE type = 'customer' LIMIT 1").get().id;
  const [mug, pen] = db.prepare("SELECT id FROM items LIMIT 2").all().map((r) => r.id);
  const job = J.createJob(db, 1, { customer_id: cust, items: [{ item_id: mug, qty: 1000, sale_rate: 380 }, { item_id: pen, qty: 1000, sale_rate: 135 }] });
  const jobId = job.id ?? job;
  const dc = (q, status = "issued") => B.saveDocument(db, 1, { kind: "dc", contact_id: cust, job_id: jobId, status, lines: [{ item_id: mug, qty: q }, { item_id: pen, qty: q }] });
  const num = (id) => db.prepare("SELECT number FROM documents WHERE id = ?").get(id).number;
  const d1 = dc(50);
  const inv = B.saveDocument(db, 1, { kind: "invoice", contact_id: cust, job_id: jobId, status: "open", dc_numbers: num(d1), lines: [{ item_id: mug, qty: 1000, rate: 380 }, { item_id: pen, qty: 1000, rate: 135 }] });
  const names = () => db.prepare("SELECT dc_numbers FROM documents WHERE id = ?").get(inv).dc_numbers;
  const d2 = dc(500);
  assert.equal(names(), `${num(d1)}, ${num(d2)}`);
  const d3 = dc(100, "draft");
  assert.equal(names(), `${num(d1)}, ${num(d2)}`, "a draft doesn't join");
  B.setStatus(db, 1, d3, "issued");
  assert.equal(names(), `${num(d1)}, ${num(d2)}, ${num(d3)}`, "joins when issued");
  assert.equal(J.uninvoicedDcs(db, jobId).length, 0, "none flagged as delivered-not-invoiced");
  B.setStatus(db, 1, d3, "void");
  assert.equal(names(), `${num(d1)}, ${num(d2)}`);
});

test("invoice ahead of deliveries: its DCs can still be fixed or deleted; a DC that backs an invoice can't be cut", () => {
  const db = openDb(":memory:");
  ensureAdmin(db);
  seedDemo(db);
  const cust = db.prepare("SELECT id FROM contacts WHERE type = 'customer' LIMIT 1").get().id;
  const mug = db.prepare("SELECT id FROM items LIMIT 1").get().id;
  const one = (id) => db.prepare("SELECT * FROM documents WHERE id = ?").get(id);
  const job = J.createJob(db, 1, { customer_id: cust, items: [{ item_id: mug, qty: 1000, sale_rate: 380 }] });
  const jobId = job.id ?? job;
  const dc = (q, id) => B.saveDocument(db, 1, { kind: "dc", contact_id: cust, job_id: jobId, status: "issued", lines: [{ item_id: mug, qty: q }] }, id);
  const d1 = dc(50);
  const inv = B.saveDocument(db, 1, { kind: "invoice", contact_id: cust, job_id: jobId, status: "open", dc_numbers: one(d1).number, lines: [{ item_id: mug, qty: 1000, rate: 380 }] });
  const d2 = dc(500);
  assert.equal(one(inv).dc_numbers, `${one(d1).number}, ${one(d2).number}`);
  // invoice 1000, delivered 550: fixing a DC's qty or deleting one is fine
  dc(450, d2);
  J.checkDcRemoval(db, one(d1));
  B.deleteDocument(db, 1, d1);
  assert.equal(one(inv).dc_numbers, one(d2).number, "the deleted DC left the invoice");
  J.checkDcRemoval(db, one(d2));
  B.deleteDocument(db, 1, d2);
  assert.equal(one(inv).dc_numbers, "", "no DC left: names none (not 'all')");
  assert.deepEqual(J.linkedNumbers(db, one(inv)), []);
  // the usual order: DC 100, then the invoice for it → that DC backs it and can't be cut or removed
  const job2 = J.createJob(db, 1, { customer_id: cust, items: [{ item_id: mug, qty: 100, sale_rate: 380 }] });
  const j2 = job2.id ?? job2;
  const d3 = B.saveDocument(db, 1, { kind: "dc", contact_id: cust, job_id: j2, status: "issued", lines: [{ item_id: mug, qty: 100 }] });
  B.saveDocument(db, 1, { kind: "invoice", contact_id: cust, job_id: j2, status: "open", dc_numbers: one(d3).number, lines: [{ item_id: mug, qty: 100, rate: 380 }] });
  assert.throws(() => B.saveDocument(db, 1, { kind: "dc", contact_id: cust, job_id: j2, status: "issued", lines: [{ item_id: mug, qty: 80 }] }, d3), /already invoiced/);
  assert.throws(() => J.checkDcRemoval(db, one(d3)), /already invoiced/);
});

test("statement: unpaid invoices one by one with days overdue and aging, and a PDF to share", async () => {
  const db = openDb(":memory:");
  ensureAdmin(db);
  seedDemo(db);
  const cust = db.prepare("SELECT id FROM contacts WHERE type = 'customer' ORDER BY id DESC LIMIT 1").get().id;
  const item = db.prepare("SELECT id FROM items LIMIT 1").get().id;
  const inv = (date, due, qty) => B.saveDocument(db, 1, { kind: "invoice", contact_id: cust, date, due_date: due, status: "open", lines: [{ item_id: item, qty, rate: 1000 }] });
  const a = inv("2026-09-01", "2026-09-20", 3), b = inv("2026-11-01", "2026-12-15", 2);
  B.recordPayment(db, 1, { direction: "in", contact_id: cust, amount: 1000, date: "2026-10-01", mode: "bank", allocations: [{ document_id: a, amount: 1000 }] });
  const o = B.openItems(db, cust, "2026-11-30");
  const ia = o.items.find((i) => i.id === a), ib = o.items.find((i) => i.id === b);
  assert.deepEqual([ia.balance, ia.days_overdue], [2000, 71]);
  assert.deepEqual([ib.days_overdue, ib.due_in], [0, 15]);
  assert.equal(o.aging["61-90"], 2000);
  assert.ok(o.aging.not_due >= 2000);
  const { statementPdf } = await import("./statementPdf.js");
  const f = await statementPdf(db, cust);
  assert.equal(f.buffer.subarray(0, 4).toString(), "%PDF");
  assert.match(f.filename, /^Statement-/);
});

test("payment reminder PDF: only overdue, or overdue + due within N days, no ledger", async () => {
  const db = openDb(":memory:");
  ensureAdmin(db);
  seedDemo(db);
  const cust = db.prepare("SELECT id FROM contacts WHERE type = 'customer' ORDER BY id DESC LIMIT 1").get().id;
  const item = db.prepare("SELECT id FROM items LIMIT 1").get().id;
  const today = new Date().toISOString().slice(0, 10), plus = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  for (const due of [plus(-10), plus(5), plus(40)]) B.saveDocument(db, 1, { kind: "invoice", contact_id: cust, date: today, due_date: due, status: "open", lines: [{ item_id: item, qty: 1, rate: 100 }] });
  const { statementPdf } = await import("./statementPdf.js");
  const over = await statementPdf(db, cust, "", "", { only: "overdue" });
  const soon = await statementPdf(db, cust, "", "", { only: "due", days: 15 });
  assert.match(over.filename, /^Payment-reminder-/);
  assert.ok(soon.buffer.length > 1000 && over.buffer.length > 1000);
});

test("freight the customer pays (on their PO): on the Job, onto its first invoice as 'Freight', counted in revenue", () => {
  const db = openDb(":memory:");
  ensureAdmin(db);
  seedDemo(db);
  const cust = db.prepare("SELECT id FROM contacts WHERE type = 'customer' LIMIT 1").get().id;
  const item = db.prepare("SELECT id FROM items LIMIT 1").get().id;
  const job = J.createJob(db, 1, { customer_id: cust, freight_charge: 2500, items: [{ item_id: item, qty: 10, sale_rate: 1000 }] });
  const jobId = job.id ?? job;
  assert.equal(J.jobEconomics(db, jobId).expected_revenue, 12500);
  const inv = J.invoiceFromJob(db, 1, jobId);
  const d = db.prepare("SELECT charges, charges_label, total FROM documents WHERE id = ?").get(inv.id ?? inv);
  assert.deepEqual([d.charges, d.charges_label, d.total], [2500, "Freight", 12500]);
  B.setStatus(db, 1, inv.id ?? inv, "open");
  assert.equal(J.jobEconomics(db, jobId).invoiced_revenue, 12500);
  // Operations doesn't see what the customer pays
  assert.equal(J.jobDetail(db, jobId, (p) => p !== "price.view").freight_charge, undefined);
});

test("PO → bill keeps each line's Job (a PO for two Jobs), and old converted bills get their Jobs back", () => {
  const db = openDb(":memory:");
  ensureAdmin(db);
  seedDemo(db);
  const cust = db.prepare("SELECT id FROM contacts WHERE type = 'customer' LIMIT 1").get().id;
  const sup = db.prepare("SELECT id FROM contacts WHERE type = 'supplier' LIMIT 1").get().id;
  const [oil, milk] = db.prepare("SELECT id FROM items LIMIT 2").all().map((r) => r.id);
  const j1 = J.createJob(db, 1, { customer_id: cust, items: [{ item_id: oil, qty: 275, sale_rate: 10 }] }), j2 = J.createJob(db, 1, { customer_id: cust, items: [{ item_id: milk, qty: 15, sale_rate: 10 }] });
  const id1 = j1.id ?? j1, id2 = j2.id ?? j2;
  const po = B.saveDocument(db, 1, { kind: "po", contact_id: sup, status: "issued", lines: [{ item_id: oil, qty: 275, rate: 2000, job_id: id1 }, { item_id: milk, qty: 15, rate: 600, job_id: id2 }, { item_id: oil, qty: 72, rate: 2000 }] });
  const bill = B.convertDocument(db, 1, po);
  assert.deepEqual(db.prepare("SELECT job_id FROM document_lines WHERE document_id = ? ORDER BY id").all(bill).map((r) => r.job_id), [id1, id2, null]);
  // an old bill that lost them
  db.prepare("UPDATE document_lines SET job_id = NULL WHERE document_id = ?").run(bill);
  assert.equal(B.repairConvertedBills(db), 2);
  assert.deepEqual(db.prepare("SELECT job_id FROM document_lines WHERE document_id = ? ORDER BY id").all(bill).map((r) => r.job_id), [id1, id2, null]);
  assert.equal(B.repairConvertedBills(db), 0, "runs once");
});

test("payment terms on the customer's PO (e.g. Immediate for grocery) set the Job's invoice due date", () => {
  const { db, c, i } = fresh();
  db.prepare("UPDATE contacts SET payment_terms_days = 15 WHERE id = ?").run(c);
  const now = new Date().toISOString().slice(0, 10);
  const imm = J.createJob(db, 1, { customer_id: c, customer_po_number: "G-1", payment_terms_days: 0, items: [{ item_id: i, qty: 1, sale_rate: 100 }] });
  const usual = J.createJob(db, 1, { customer_id: c, customer_po_number: "G-2", items: [{ item_id: i, qty: 1, sale_rate: 100 }] });
  const inv = (job) => db.prepare("SELECT due_date, credit_days FROM documents WHERE id = ?").get(J.invoiceFromJob(db, 1, job));
  assert.deepEqual({ ...inv(imm) }, { due_date: now, credit_days: 0 }, "Immediate: due the same day, not the customer's 15");
  assert.equal(inv(usual).credit_days, 15, "no terms on the PO: the customer's usual");
  J.updateJob(db, 1, usual, { payment_terms_days: 30 });
  assert.equal(db.prepare("SELECT payment_terms_days FROM jobs WHERE id = ?").get(usual).payment_terms_days, 30);
});

test("apply PO terms: open invoices get the due date their PO's terms give; unknown terms are left alone", () => {
  const { db, c, i } = fresh();
  db.prepare("UPDATE contacts SET payment_terms_days = 15 WHERE id = ?").run(c);
  const j1 = J.createJob(db, 1, { customer_id: c, customer_po_number: "G-1", items: [{ item_id: i, qty: 1, sale_rate: 100 }] });
  const j2 = J.createJob(db, 1, { customer_id: c, customer_po_number: "X-2", items: [{ item_id: i, qty: 1, sale_rate: 100 }] });
  db.prepare("INSERT INTO inbox_messages (source, status, result_kind, result_id, extraction) VALUES ('email', 'done', 'job', ?, ?)").run(j1, JSON.stringify({ payment_terms: "Immediate", payment_terms_days: 0, lines: [] }));
  const inv1 = J.invoiceFromJob(db, 1, j1), inv2 = J.invoiceFromJob(db, 1, j2);
  db.prepare("UPDATE documents SET date = '2026-12-01', due_date = '2026-12-16', credit_days = 15 WHERE id IN (?, ?)").run(inv1, inv2);
  const dry = J.applyPoTerms(db, 1, { dry: true });
  assert.deepEqual(dry.changed.map((x) => [x.id, x.old_due, x.new_due]), [[inv1, "2026-12-16", "2026-12-01"]]);
  assert.equal(dry.unknown.length, 1);
  assert.equal(db.prepare("SELECT due_date FROM documents WHERE id = ?").get(inv1).due_date, "2026-12-16", "a preview changes nothing");
  J.applyPoTerms(db, 1, { dry: false });
  assert.deepEqual({ ...db.prepare("SELECT due_date, credit_days FROM documents WHERE id = ?").get(inv1) }, { due_date: "2026-12-01", credit_days: 0 });
  assert.equal(db.prepare("SELECT due_date FROM documents WHERE id = ?").get(inv2).due_date, "2026-12-16", "no PO terms: untouched");
  assert.equal(db.prepare("SELECT payment_terms_days FROM jobs WHERE id = ?").get(j1).payment_terms_days, 0, "the Job keeps the terms for later invoices");
  assert.equal(J.applyPoTerms(db, 1, { dry: true }).changed.length, 0, "running again changes nothing");
});

test("the director's switch lets API keys also create items, categories, customers and Jobs, nothing more", async () => {
  const db = openDb(":memory:");
  const director = ensureAdmin(db);
  seedDemo(db);
  db.prepare("UPDATE settings SET value = 'true' WHERE key = 'apiKeysEnabled'").run();
  db.prepare("UPDATE settings SET value = 'false' WHERE key = 'apiKeyMoney'").run();
  const server = createApp(db).listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  try {
    const ck = (await fetch(`${base}/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(director) })).headers.get("set-cookie").split(";")[0];
    const key = (await (await fetch(`${base}/api-keys`, { method: "POST", headers: { cookie: ck, "content-type": "application/json" }, body: JSON.stringify({ name: "bot" }) })).json()).key;
    const call = async (method, path, body) => (await fetch(base + path, { method, headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined })).status;
    assert.equal(await call("POST", "/item-categories", { name: "Pneumatic" }), 403, "off by default");
    assert.equal(await call("POST", "/items", { name: "Air pipe 4mm", category: "General" }), 403);
    db.prepare("UPDATE settings SET value = 'true' WHERE key = 'apiKeyCreate'").run();
    assert.equal(await call("POST", "/item-categories", { name: "Pneumatic" }), 200);
    assert.equal(await call("POST", "/items", { name: "Air pipe 4mm", category: "Pneumatic" }), 200);
    assert.equal(await call("POST", "/contacts", { type: "customer", name: "Hub-Pak Salt Refinery" }), 200);
    assert.equal(await call("PUT", "/settings", { apiKeyCreate: true }), 403, "settings stay in the app");
    assert.equal(await call("POST", "/payments", { direction: "in", contact_id: 1, amount: 10 }), 403, "money stays in the app");
    assert.equal(await call("POST", "/transfers", { from_account_id: 1, to_account_id: 2, amount: 10 }), 403);
    db.prepare("UPDATE settings SET value = 'true' WHERE key = 'apiKeyMoney'").run();
    assert.equal(await call("POST", "/payments", { direction: "in", contact_id: 1, amount: 10 }), 200, "the money switch lets keys record payments");
    assert.equal(await call("PUT", "/settings", { apiKeyMoney: false }), 403, "still no settings");
    assert.equal(await call("POST", "/accounts", { name: "Advance rent", type: "asset", kind: "other" }), 200, "the money switch lets keys add an account");
    assert.equal(await call("PUT", "/accounts/1", { name: "Renamed" }), 403, "but not change one");
    assert.equal(await call("DELETE", "/documents/1"), 403, "still no deleting documents");
  } finally { server.close(); }
});

test("a PO split per Job prints as one line per item and rate; the lines in Books stay split", async () => {
  const { mergePrintLines } = await import("./pdf.js");
  const L = (item_id, qty, rate, job_id, extra = {}) => ({ item_id, description: null, qty, rate, tax_rate: 0, discount_pct: 0, amount: qty * rate, job_id, ...extra });
  const lines = [L(56, 60, 255, 1), L(56, 75, 255, 2), L(56, 200, 255, 3), L(56, 665, 255, null), L(62, 1000, 128, null), L(56, 10, 260, null),
    L(null, 2, 50, null, { description: "Wet Mop Stick" }), L(null, 3, 50, 4, { description: "wet mop stick " })];
  const out = mergePrintLines(lines);
  assert.deepEqual(out.map((l) => [l.item_id, l.qty, l.rate, l.amount]), [[56, 1000, 255, 255000], [62, 1000, 128, 128000], [56, 10, 260, 2600], [null, 5, 50, 250]]);
  assert.equal(out.reduce((a, l) => a + l.amount, 0), lines.reduce((a, l) => a + l.amount, 0));
  assert.equal(lines.length, 8); // the source lines are not touched
  assert.equal(lines[0].qty, 60);
});

test("a PO's receiving slip lists each item once with its qty, never rates", async () => {
  const { receivingSlipLines, receivingSlipPdf } = await import("./receivingSlip.js");
  const db = openDb(join(mkdtempSync(join(tmpdir(), "zb-")), "t.db"));
  const sup = db.prepare("INSERT INTO contacts (type,name) VALUES ('supplier','Test Supplier')").run().lastInsertRowid;
  const chana = db.prepare("INSERT INTO items (name,unit) VALUES ('Daal Chana','kg')").run().lastInsertRowid;
  const sugar = db.prepare("INSERT INTO items (name,unit) VALUES ('Sugar','kg')").run().lastInsertRowid;
  const doc = db.prepare("INSERT INTO documents (kind,number,contact_id,date,status,subtotal,total,tax_total) VALUES ('po','PO-T1',?,'2026-12-22','draft',0,0,0)").run(sup).lastInsertRowid;
  for (const [it, qn, r] of [[chana, 60, 255], [chana, 75, 255], [chana, 10, 260], [sugar, 1000, 128]]) db.prepare("INSERT INTO document_lines (document_id,item_id,qty,rate,tax_rate,discount_pct,amount) VALUES (?,?,?,?,0,0,?)").run(doc, it, qn, r, qn * r);
  assert.deepEqual(receivingSlipLines(db, doc).map((l) => [l.name, l.qty, l.unit]), [["Daal Chana", 145, "kg"], ["Sugar", 1000, "kg"]]);
  const f = await receivingSlipPdf(db, doc);
  assert.ok(f.buffer.subarray(0, 5).toString() === "%PDF-" && f.filename === "Receiving-slip-PO-T1.pdf");
});

test("a Pak Supplies Job: one number series with PS after the prefix (JOB-PS…, DC-PS…); receivables show the split", async () => {
  const { db, c, s: sup, i } = fresh();
  const { forCompany } = await import("./poparse.js");
  assert.equal(forCompany("PAK SUPPLIES NTN 067975-7"), "pak");
  assert.equal(forCompany("ZIDANE CORPORATION"), "zidane");
  assert.equal(forCompany(null, "Supplier: nobody"), "unknown");
  const pak = J.createJob(db, 1, { customer_id: c, company: "pak", fulfilment_type: "direct", items: [{ item_id: i, qty: 5, sale_rate: 100 }] });
  const zid = J.createJob(db, 1, { customer_id: c, fulfilment_type: "direct", items: [{ item_id: i, qty: 2, sale_rate: 100 }] });
  assert.equal(db.prepare("SELECT company FROM jobs WHERE id = ?").get(zid).company, "zidane", "Zidane unless chosen");
  for (const job of [pak, zid]) {
    B.saveDocument(db, 1, { kind: "bill", contact_id: sup, job_id: job, status: "open", lines: [{ item_id: i, qty: job === pak ? 5 : 2, rate: 80 }] });
    J.setItemProcurement(db, 1, db.prepare("SELECT id FROM job_items WHERE job_id = ?").get(job).id, "bought");
    J.setOpsStatus(db, 1, job, "material_ready");
  }
  const dc = J.dcFromJob(db, 1, pak);
  const d = db.prepare("SELECT number, company FROM documents WHERE id = ?").get(dc);
  assert.equal(d.company, "pak");
  assert.match(d.number, /^DC-PS\d{5}$/, "same DC series, PS after the prefix");
  assert.match(db.prepare("SELECT number FROM jobs WHERE id = ?").get(pak).number, /^JOB-PS\d{5}$/);
  assert.match(db.prepare("SELECT number FROM jobs WHERE id = ?").get(zid).number, /^JOB-\d{5}$/);
  assert.equal(B.companyNumber(db, "invoice", "INV-01000", "pak"), "INV-PS01000");
  assert.equal(B.companyNumber(db, "invoice", "INV-PS01000", "zidane"), "INV-01000");
  // the invoice can carry the number Zoho gave it
  const inv = B.saveDocument(db, 1, { kind: "invoice", contact_id: c, job_id: pak, number: "PS-260", status: "draft", lines: [{ item_id: i, qty: 5, rate: 100 }] });
  assert.deepEqual({ ...db.prepare("SELECT number, company FROM documents WHERE id = ?").get(inv) }, { number: "PS-260", company: "pak" });
  B.setStatus(db, 1, dc, "issued"); B.setStatus(db, 1, inv, "open");
  const zinv = J.invoiceFromJob(db, 1, zid);
  assert.match(db.prepare("SELECT number FROM documents WHERE id = ?").get(zinv).number, /^INV-\d{5}$/);
  B.setStatus(db, 1, zinv, "open");
  const r = R.receivables(db);
  assert.deepEqual(r.by_company, { zidane: 200, pak: 500 });
  assert.equal(R.receivables(db, { company: "pak" }).total, 500);
  // an issued DC holds the Job to its company
  assert.throws(() => J.updateJob(db, 1, pak, { company: "zidane" }), /already went out as Pak Supplies/);
  // the PDF prints Pak Supplies, not Zidane
  const { documentPdf } = await import("./pdf.js");
  const p = await documentPdf(db, dc);
  assert.ok(p.buffer.length > 1000);
  // a Job with only drafts can move company: its number and its draft DC follow
  const j2 = J.createJob(db, 1, { customer_id: c, company: "pak", items: [{ item_id: i, qty: 1, sale_rate: 10 }] });
  const q2 = B.saveDocument(db, 1, { kind: "invoice", contact_id: c, job_id: j2, status: "draft", lines: [{ item_id: i, qty: 1, rate: 10 }] });
  const before = db.prepare("SELECT number FROM jobs WHERE id = ?").get(j2).number;
  J.updateJob(db, 1, j2, { company: "zidane" });
  assert.equal(db.prepare("SELECT number FROM jobs WHERE id = ?").get(j2).number, before.replace("JOB-PS", "JOB-"));
  assert.match(db.prepare("SELECT number, company FROM documents WHERE id = ?").get(q2).number, /^INV-\d{5}$/);
  // a supplier bill stays Zidane's
  assert.equal(db.prepare("SELECT company FROM documents WHERE kind = 'bill' AND job_id = ?").get(pak).company, "zidane");
});

test("the same item on two lines of a Job (bought + from stock) can be invoiced and delivered in full", () => {
  const db = openDb(join(mkdtempSync(join(tmpdir(), "zb-")), "t.db"));
  const c = db.prepare("INSERT INTO contacts (type, name) VALUES ('customer', 'Salt Co')").run().lastInsertRowid;
  const i = db.prepare("INSERT INTO items (name, unit) VALUES ('Oil 1kg', 'ltr')").run().lastInsertRowid;
  const j = J.createJob(db, null, { customer_id: c, items: [{ item_id: i, qty: 240, sale_rate: 503 }, { item_id: i, qty: 16, sale_rate: 503 }] });
  const lines = [{ item_id: i, qty: 240, rate: 503 }, { item_id: i, qty: 16, rate: 503 }];
  J.checkInvoiceQty(db, { job_id: j }, lines); // 256 of 240 + 16: fine
  assert.throws(() => J.checkInvoiceQty(db, { job_id: j }, [{ item_id: i, qty: 257, rate: 503 }]), /Only 256 of Oil 1kg is left to invoice/);
  B.saveDocument(db, null, { kind: "invoice", contact_id: c, job_id: j, status: "draft", lines });
  assert.throws(() => J.checkInvoiceQty(db, { job_id: j }, [{ item_id: i, qty: 1, rate: 503 }]), /left to invoice/, "both lines billed already");
  // and a DC can deliver both lines (a director: nothing marked bought here)
  J.checkDcIssue(db, { job_id: j }, lines, { admin: true });
});
