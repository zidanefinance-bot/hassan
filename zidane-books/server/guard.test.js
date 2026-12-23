import { test } from "node:test";
import assert from "node:assert/strict";
import { openDb } from "./db.js";
import { createApp } from "./app.js";
import { ensureAdmin, seedDemo } from "./seed.js";

test("edits and deletes need a reason; only a director deletes, others ask for approval", async () => {
  const db = openDb(":memory:");
  const director = ensureAdmin(db);
  seedDemo(db);
  const server = createApp(db).listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const login = async (email, password = "demo1234") => {
    const r = await fetch(`${base}/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }) });
    const cookie = r.headers.get("set-cookie").split(";")[0];
    return async (method, path, body, headers = {}) => {
      const x = await fetch(base + path, { method, headers: { "content-type": "application/json", cookie, ...headers }, body: body ? JSON.stringify(body) : undefined });
      return { status: x.status, body: await x.json().catch(() => ({})) };
    };
  };
  const why = (s) => ({ "x-reason": encodeURIComponent(s) });
  try {
    const [dir, sales] = [await login(director.email, director.password), await login("sales@zidane.com.pk")];
    const cust = db.prepare("SELECT id, name FROM contacts WHERE type = 'customer' LIMIT 1").get();

    // editing a customer: no reason → asked for one; with a reason → saved and the reason is in its activity
    const noReason = await sales("PUT", `/contacts/${cust.id}`, { name: cust.name, phone: "0300 0000000" });
    assert.equal(noReason.status, 428);
    assert.equal(noReason.body.code, "reason_required");
    assert.equal((await sales("PUT", `/contacts/${cust.id}`, { name: cust.name, phone: "0300 0000000" }, why("نیا نمبر / new number"))).status, 200);
    const act = (await sales("GET", `/activity?entity=contact&id=${cust.id}`)).body;
    assert.ok(act.some((a) => a.action === "reason for edit" && a.summary.includes("new number")), "reason shows on the record");

    // drafts are scratch work: change or delete them freely
    const draft = (await sales("POST", "/documents", { kind: "quote", contact_id: cust.id, status: "draft", lines: [{ description: "x", qty: 1, rate: 10 }] })).body.id;
    assert.equal((await sales("PUT", `/documents/${draft}`, { contact_id: cust.id, status: "draft", lines: [{ description: "y", qty: 1, rate: 10 }] })).status, 200);
    assert.equal((await sales("DELETE", `/documents/${draft}`)).status, 200);

    // Sales deleting an issued quote: it becomes a request, the quote stays, the director hears about it
    const quote = (await sales("POST", "/documents", { kind: "quote", contact_id: cust.id, status: "sent", lines: [{ description: "x", qty: 1, rate: 10 }] })).body.id;
    assert.equal((await sales("DELETE", `/documents/${quote}`)).status, 428);
    const asked = await sales("DELETE", `/documents/${quote}`, null, why("customer cancelled"));
    assert.equal(asked.status, 202);
    assert.ok(asked.body.pending);
    assert.ok(db.prepare("SELECT 1 FROM documents WHERE id = ?").get(quote));
    assert.equal((await sales("DELETE", `/documents/${quote}`, null, why("again"))).body.request_id, asked.body.request_id, "asking twice doesn't make two requests");
    assert.ok(db.prepare("SELECT 1 FROM notifications n JOIN users u ON u.id = n.user_id WHERE u.role = 'director' AND n.kind = 'approval'").get());
    assert.equal((await sales("GET", "/delete-requests")).body[0].status, "pending");
    assert.equal((await sales("POST", `/delete-requests/${asked.body.request_id}/reject`, {})).status, 403, "Sales can't decide");
    assert.equal((await sales("GET", "/activity")).status, 403, "the full activity log is the director's");

    // the director approves: the delete runs, the request is closed, Sales is told
    const list = (await dir("GET", "/delete-requests")).body;
    const req = list.find((r) => r.id === asked.body.request_id);
    assert.equal(req.reason, "customer cancelled");
    assert.equal(req.requested_by_name, db.prepare("SELECT name FROM users WHERE email = 'sales@zidane.com.pk'").get().name);
    assert.equal((await dir("DELETE", req.path, null, { ...why(req.reason), "x-approval": String(req.id) })).status, 200);
    assert.ok(!db.prepare("SELECT 1 FROM documents WHERE id = ?").get(quote));
    assert.equal(db.prepare("SELECT status FROM delete_requests WHERE id = ?").get(req.id).status, "approved");
    assert.equal((await dir("DELETE", req.path, null, { ...why("x"), "x-approval": String(req.id) })).status, 404, "an approval is used once");

    // or rejects: the record stays
    const q2 = (await sales("POST", "/documents", { kind: "quote", contact_id: cust.id, status: "sent", lines: [{ description: "x", qty: 1, rate: 10 }] })).body.id;
    const r2 = (await sales("DELETE", `/documents/${q2}`, null, why("duplicate"))).body.request_id;
    assert.equal((await dir("POST", `/delete-requests/${r2}/reject`, { note: "keep it, it's sent" })).status, 200);
    assert.ok(db.prepare("SELECT 1 FROM documents WHERE id = ?").get(q2));
    assert.equal((await sales("GET", "/delete-requests")).body.find((r) => r.id === r2).status, "rejected");

    // a director deletes straight away, still with a reason
    assert.equal((await dir("DELETE", `/documents/${q2}`)).status, 428);
    assert.equal((await dir("DELETE", `/documents/${q2}`, null, why("duplicate of an earlier quote"))).status, 200);
    const all = (await dir("GET", "/activity?q=duplicate")).body;
    assert.ok(all.some((a) => a.action === "reason for delete"));
    assert.ok(all.some((a) => a.action === "asked to delete"));
  } finally {
    server.close();
  }
});

test("intern (view & print): opens and prints documents, changes nothing, sees no money", async () => {
  const { openDb } = await import("./db.js");
  const { createApp } = await import("./app.js");
  const { ensureAdmin, seedDemo } = await import("./seed.js");
  const { hashPassword } = await import("./auth.js");
  const db = openDb(":memory:"); ensureAdmin(db); seedDemo(db);
  db.prepare("INSERT INTO users (name, email, role, password_hash) VALUES ('New Intern', 'intern@x.pk', 'intern', ?)").run(hashPassword("intern12345"));
  const server = createApp(db, { uploadDir: "/tmp" }).listen(0);
  const base = `http://localhost:${server.address().port}/api`;
  try {
    const login = await fetch(`${base}/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "intern@x.pk", password: "intern12345" }) });
    const cookie = login.headers.get("set-cookie").split(";")[0];
    const call = (m, p, body) => fetch(base + p, { method: m, headers: { cookie, "content-type": "application/json" }, body: body && JSON.stringify(body) });
    const dc = db.prepare("SELECT id FROM documents WHERE kind = 'dc' LIMIT 1").get().id;
    const inv = db.prepare("SELECT id, contact_id FROM documents WHERE kind = 'invoice' LIMIT 1").get();
    const job = db.prepare("SELECT id FROM jobs LIMIT 1").get().id;
    // can open and print
    for (const p of ["/jobs", `/jobs/${job}`, `/documents/${dc}`, `/documents/${inv.id}`, `/documents/${dc}/pdf`, `/jobs/${job}/packing-sheet.pdf`]) {
      const r = await call("GET", p); assert.equal(r.status, 200, p);
    }
    // invoice opens without its payments / balance
    const view = await (await call("GET", `/documents/${inv.id}`)).json();
    assert.equal(view.money_hidden, true);
    assert.equal(view.balance, undefined);
    // nothing can change
    for (const [m, p, b] of [["POST", "/documents", { kind: "quote", contact_id: inv.contact_id, lines: [] }], ["PUT", `/documents/${dc}`, {}], ["DELETE", `/documents/${dc}`], ["POST", `/documents/${dc}/status`, { status: "void" }], ["POST", "/contacts", { type: "customer", name: "x" }], ["POST", "/comments", { body: "hi" }], ["POST", "/api-keys", { name: "k" }]]) {
      const r = await call(m, p, b); assert.equal(r.status, 403, `${m} ${p}`);
    }
    // no money reports, statements or figures on home
    for (const p of ["/reports/receivables", `/contacts/${inv.contact_id}/statement`, "/payments?type=received", "/expenses"]) assert.equal((await call("GET", p)).status, 403, p);
    const home = await (await call("GET", "/reports/home")).json();
    assert.equal(home.kpis.receivables, undefined);
    assert.equal(home.kpis.orders_in_hand, undefined);
    // can still log out and change their own password
    assert.equal((await call("POST", "/auth/password", { current: "intern12345", next: "intern-new-pass1" })).status, 200);
  } finally { server.close(); }
});

test("invoice + customer PO in one PDF: the PO's PDF pages and photos follow the invoice", async () => {
  const { openDb } = await import("./db.js");
  const B = await import("./books.js");
  const { ensureAdmin, seedDemo } = await import("./seed.js");
  const { documentPdf } = await import("./pdf.js");
  const PO = await import("./poMerge.js");
  const { PDFDocument } = await import("pdf-lib");
  const { mkdtempSync, writeFileSync } = await import("node:fs");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  const db = openDb(":memory:"); ensureAdmin(db); seedDemo(db);
  const dir = mkdtempSync(join(tmpdir(), "po-"));
  const inv = db.prepare("SELECT * FROM documents WHERE kind = 'invoice' AND job_id IS NOT NULL LIMIT 1").get();
  // a 2-page PO PDF on the Job, a photo on the invoice, an unreadable file, and the same PDF again on the quote
  const po = await PDFDocument.create(); po.addPage(); po.addPage(); writeFileSync(join(dir, "po.pdf"), await po.save());
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  writeFileSync(join(dir, "po.png"), png);
  const add = (entity, id, file, mime, label = "Customer PO") => db.prepare("INSERT INTO attachments (entity, entity_id, filename, mime, size, path, label) VALUES (?, ?, ?, ?, 1, ?, ?)").run(entity, id, file, mime, file, label);
  add("job", inv.job_id, "po.pdf", "application/pdf");
  add("document", inv.id, "po.png", "image/png");
  add("document", inv.id, "gate.pdf", "application/pdf", "Submission receipt"); // not a PO: left out
  const quote = db.prepare("SELECT quote_id FROM jobs WHERE id = ?").get(inv.job_id).quote_id;
  if (quote) add("document", quote, "po.pdf", "application/pdf");
  assert.equal(PO.customerPoFiles(db, inv).length, 2, "the PDF once and the photo");
  const base = await documentPdf(db, inv.id);
  const pages = (await PDFDocument.load(base.buffer)).getPageCount();
  const merged = await PDFDocument.load(await PO.invoiceWithPo(db, dir, inv, base.buffer));
  assert.equal(merged.getPageCount(), pages + 2 + 1);
  assert.deepEqual(PO.customerPoFiles(db, db.prepare("SELECT * FROM documents WHERE kind = 'dc' LIMIT 1").get()), [], "invoices only");
  void B;
});

test("the bell's 'Clear all' empties only your own notifications", async () => {
  const { openDb } = await import("./db.js");
  const C = await import("./collab.js");
  const db = openDb(":memory:");
  for (const [id, e] of [[1, "a@x.pk"], [2, "b@x.pk"]]) db.prepare("INSERT INTO users (id, name, email, role, password_hash) VALUES (?, 'U', ?, 'sales', 'x:y')").run(id, e);
  for (const u of [1, 1, 2]) db.prepare("INSERT INTO notifications (user_id, kind, title) VALUES (?, 'test', 't')").run(u);
  assert.equal(C.clearAll(db, 1), 2);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM notifications").get().n, 1, "the other user's stays");
});
