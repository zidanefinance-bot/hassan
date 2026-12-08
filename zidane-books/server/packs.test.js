import { test } from "node:test";
import assert from "node:assert/strict";
import { openDb } from "./db.js";
import * as B from "./books.js";
import * as J from "./jobs.js";
import * as PK from "./packs.js";
import { ensureAdmin, seedDemo } from "./seed.js";

const setup = () => {
  const db = openDb(":memory:"); ensureAdmin(db); seedDemo(db);
  const add = (name, unit, rate, stock = 0) => Number(db.prepare("INSERT INTO items (name, unit, purchase_rate, stock_qty, track_stock) VALUES (?, ?, ?, ?, 1)").run(name, unit, rate, stock).lastInsertRowid);
  return { db, add, cust: db.prepare("SELECT id FROM contacts WHERE type = 'customer' LIMIT 1").get().id, sup: db.prepare("SELECT id FROM contacts WHERE type = 'supplier' LIMIT 1").get().id };
};

test("a pack (Sugar 2kg pack = 2 kg Sugar + 4 g shopper + Rs 1 labour): buy in kg, deliver packs, stock and cost follow", () => {
  const { db, add, cust, sup } = setup();
  const sugar = add("Sugar", "kg", 130, 0), shopper = add("Shopper 2kg", "kg", 500, 10), pack = add("Sugar 2kg pack", "pack", 0, 0);
  PK.setPack(db, 1, pack, { pack_of: sugar, pack_size: 2, pack_material_id: shopper, pack_material_qty: 0.004, pack_labour: 1 });
  assert.deepEqual(PK.packUnitCost(db, pack), { goods: 260, material: 2, labour: 1, total: 263 });
  const job = J.createJob(db, 1, { customer_id: cust, items: [{ item_id: pack, qty: 100, sale_rate: 300 }] });
  const jobId = job.id ?? job;
  // what to buy: 200 kg of Sugar
  const g = J.procurementList(db).find((x) => x.item_id === sugar);
  assert.equal(g.total_qty, 200);
  assert.match(g.jobs[0].pack, /100 × Sugar 2kg pack/);
  // bought in kg on the Job
  B.saveDocument(db, 1, { kind: "bill", contact_id: sup, job_id: jobId, status: "open", lines: [{ item_id: sugar, qty: 200, rate: 130 }] });
  assert.equal(db.prepare("SELECT stock_qty FROM items WHERE id = ?").get(sugar).stock_qty, 200);
  assert.ok(!J.procurementList(db).some((x) => x.item_id === sugar), "nothing left to buy");
  // 100 packs go out: 200 kg Sugar and 0.4 kg of shoppers leave the stock
  B.saveDocument(db, 1, { kind: "dc", contact_id: cust, job_id: jobId, status: "issued", lines: [{ item_id: pack, qty: 100 }] });
  assert.equal(db.prepare("SELECT stock_qty FROM items WHERE id = ?").get(sugar).stock_qty, 0);
  assert.equal(Math.round(db.prepare("SELECT stock_qty FROM items WHERE id = ?").get(shopper).stock_qty * 1000) / 1000, 9.6);
  assert.equal(db.prepare("SELECT stock_qty FROM items WHERE id = ?").get(pack).stock_qty, 0, "the pack holds no stock");
  const e = J.jobEconomics(db, jobId);
  assert.equal(e.purchases, 26000);
  assert.equal(e.packing_cost, 300, "100 × (Rs 2 shopper + Rs 1 labour)");
  assert.equal(e.gross_profit, 30000 - 26000 - 300);
});

test("making an existing item a pack moves its stock into the bulk item; merging duplicates moves all history", () => {
  const { db, add, cust, sup } = setup();
  const sugar = add("Sugar", "kg", 130, 100), old = add("SUGAR 2 KGS PACK.", "pack", 259, 10);
  PK.setPack(db, 1, old, { pack_of: sugar, pack_size: 2 });
  assert.equal(db.prepare("SELECT stock_qty FROM items WHERE id = ?").get(sugar).stock_qty, 120);
  const a = add("Daal Chana", "kg", 280, 20), b = add("Dal Chana", "kg", 265, -13.6);
  B.saveDocument(db, 1, { kind: "bill", contact_id: sup, status: "open", lines: [{ item_id: b, qty: 5, rate: 265 }] });
  const inv = B.saveDocument(db, 1, { kind: "invoice", contact_id: cust, status: "open", lines: [{ item_id: b, qty: 2, rate: 300 }] });
  const n = PK.mergeItems(db, 1, b, a);
  assert.equal(n.lines, 2);
  assert.equal(db.prepare("SELECT item_id FROM document_lines WHERE document_id = ?").get(inv).item_id, a);
  assert.equal(Math.round(db.prepare("SELECT stock_qty FROM items WHERE id = ?").get(a).stock_qty * 100) / 100, 20 - 13.6 + 5 - 2);
  assert.equal(db.prepare("SELECT active FROM items WHERE id = ?").get(b).active, 0);
  // different units: 1 sack = 50 kg
  const sack = add("Sugar sack 50kg", "sack", 6500, 2);
  B.saveDocument(db, 1, { kind: "bill", contact_id: sup, status: "open", lines: [{ item_id: sack, qty: 1, rate: 6500 }] });
  PK.mergeItems(db, 1, sack, sugar, 50);
  const l = db.prepare("SELECT qty, rate FROM document_lines WHERE item_id = ? AND rate = 130").get(sugar);
  assert.deepEqual([l.qty, l.rate], [50, 130]);
});

test("live data fix: Sugar 1KG → Sugar (kg), the 2kg pack becomes 2 kg of it (its −23 packs = −46 kg), duplicates merged, runs once", async () => {
  const { runDataFixes } = await import("./datafix.js");
  const { db, cust, sup } = setup();
  const put = (id, name, unit, stock, rate) => db.prepare("INSERT INTO items (id, name, unit, stock_qty, purchase_rate, track_stock) VALUES (?, ?, ?, ?, ?, 1)").run(id, name, unit, stock, rate);
  put(62, "Sugar 1KG", "kg", 61, 129.5); put(122, "SUGAR 2 KGS PACK.", "pack", -23, 259); put(279, "Sugar 2kg Pack", "2kg packet", 0, 0);
  put(74, "Daal Chana", "kg", 0, 280); put(56, "Dal Chana", "kg", -13.6, 265); put(263, "Daal Monge", "kg", 0, 280); put(57, "Daal Moong", "kg", -14, 240); put(73, "Daal Masroor", "pc", 0, 0); put(58, "Daal Masoor", "kg", -14.3, 197);
  B.saveDocument(db, 1, { kind: "quote", contact_id: cust, status: "draft", lines: [{ item_id: 279, qty: 25, rate: 298 }] });
  B.saveDocument(db, 1, { kind: "bill", contact_id: sup, status: "draft", lines: [{ item_id: 74, qty: 5, rate: 280 }] });
  runDataFixes(db, { log() {}, error(m, e) { throw new Error(`${m} ${e}`); } });
  const get = (id) => db.prepare("SELECT name, unit, stock_qty, active, pack_of, pack_size, track_stock FROM items WHERE id = ?").get(id);
  assert.deepEqual([get(62).name, get(62).stock_qty], ["Sugar", 15]);
  assert.deepEqual([get(122).name, get(122).pack_of, get(122).pack_size, get(122).stock_qty, get(122).track_stock], ["Sugar 2kg pack", 62, 2, 0, 0]);
  assert.equal(get(279).active, 0);
  assert.equal(db.prepare("SELECT item_id FROM document_lines WHERE rate = 298").get().item_id, 122, "the quote now has the one 2kg pack");
  assert.deepEqual([get(56).name, get(74).active, get(57).name, get(263).active, get(73).active], ["Daal Chana", 0, "Daal Moong", 0, 0]);
  assert.equal(db.prepare("SELECT item_id FROM document_lines WHERE rate = 280").get().item_id, 56);
  // once only
  runDataFixes(db, { log() {}, error() {} });
  assert.equal(get(62).stock_qty, 15);
});

test("Atta 15kg on the customer's PO, bought as 10kg bags + 50kg sacks repacked: the Job counts it bought, stock and cost follow", () => {
  const { db, add, cust, sup } = setup();
  const atta = add("Super Fine Atta", "kg", 0, 0), a15 = add("Super Fine Atta 15kg", "bag", 0, 0), a10 = add("Super Fine Atta 10kg", "bag", 0, 0), a5 = add("Super Fine Atta 5kg", "bag", 0, 0);
  for (const [id, size] of [[a15, 15], [a10, 10], [a5, 5]]) PK.setPack(db, 1, id, { pack_of: atta, pack_size: size });
  const job = J.createJob(db, 1, { customer_id: cust, items: [{ item_id: a15, qty: 274, sale_rate: 2625 }] });
  const jobId = job.id ?? job;
  B.saveDocument(db, 1, { kind: "bill", contact_id: sup, job_id: jobId, status: "open", lines: [{ item_id: a10, qty: 274, rate: 1600 }] });
  let it = J.jobDetail(db, jobId, () => true).items[0];
  assert.equal(it.purchased_qty, 182.67, "10kg bags alone: 2740 kg = 182.67 of the 15kg bags");
  // the 5kg part bought as 50kg sacks and repacked: 1370 kg = 27.4 sacks
  const sack = add("Super Fine Atta 50kg bori", "bori", 0, 0); PK.setPack(db, 1, sack, { pack_of: atta, pack_size: 50 });
  B.saveDocument(db, 1, { kind: "bill", contact_id: sup, job_id: jobId, status: "open", lines: [{ item_id: sack, qty: 27.4, rate: 8000 }] });
  it = J.jobDetail(db, jobId, () => true).items[0];
  assert.equal(it.purchased_qty, 274, "10kg bags + 50kg sacks = the 274 × 15kg the customer ordered");
  assert.equal(db.prepare("SELECT stock_qty FROM items WHERE id = ?").get(atta).stock_qty, 4110, "274 × 15 kg in stock");
  assert.ok(!J.procurementList(db).some((x) => x.item_id === atta), "nothing left to buy");
});

test("live data fix: Super Fine Atta 15kg becomes a pack of Super Fine Atta (kg) with 10kg / 5kg / 50kg packs; JOB counts them", async () => {
  const { runDataFixes } = await import("./datafix.js");
  const { db, cust, sup } = setup();
  db.prepare("DELETE FROM items WHERE id IN (67, 70)").run();
  db.prepare("INSERT INTO items (id, name, unit, category, stock_qty, purchase_rate, track_stock) VALUES (67, 'Super Fine Atta 15kg', 'bag', 'Atta', 0, 2380, 1), (70, 'Super Fine Aata 15Kg', 'pc', null, 0, 0, 1)").run();
  B.setSetting(db, "dataFixes", { sugar2026: true, daals2026: true });
  const job = J.createJob(db, 1, { customer_id: cust, items: [{ item_id: 67, qty: 274, sale_rate: 2625 }] });
  const jobId = job.id ?? job;
  runDataFixes(db, { log() {}, error(m, e) { throw new Error(`${m} ${e}`); } });
  const by = (name) => db.prepare("SELECT * FROM items WHERE name = ? AND active = 1").get(name);
  const base = by("Super Fine Atta");
  assert.equal(base.unit, "kg");
  assert.equal(base.purchase_rate, 158.67);
  for (const [n, size] of [["Super Fine Atta 15kg", 15], ["Super Fine Atta 10kg", 10], ["Super Fine Atta 5kg", 5], ["Super Fine Atta 50kg bori", 50]]) assert.deepEqual([by(n).pack_of, by(n).pack_size], [base.id, size], n);
  assert.equal(db.prepare("SELECT active FROM items WHERE id = 70").get().active, 0, "duplicate merged");
  B.saveDocument(db, 1, { kind: "bill", contact_id: sup, job_id: jobId, status: "open", lines: [{ item_id: by("Super Fine Atta 10kg").id, qty: 274, rate: 1600 }, { item_id: by("Super Fine Atta 50kg bori").id, qty: 28, rate: 8000 }] });
  assert.equal(J.jobDetail(db, jobId, () => true).items[0].purchased_qty, 276, "4140 kg = 276 × 15kg: the 274 ordered are covered");
  runDataFixes(db, { log() {}, error() {} });
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM items WHERE name = 'Super Fine Atta'").get().n, 1, "runs once");
});

test("live data fix, part 2: Fine Atta (kg) is the bulk atta; 320 × 10kg bags + 50kg sacks cover one Job's 274 × 15kg and another's 500 kg", async () => {
  const { runDataFixes } = await import("./datafix.js");
  const { db, cust, sup } = setup();
  db.prepare("DELETE FROM items WHERE id IN (67, 70, 290)").run();
  db.prepare("INSERT INTO items (id, name, unit, category, stock_qty, purchase_rate, track_stock) VALUES (67, 'Super Fine Atta 15kg', 'bag', 'Atta', 0, 2380, 1), (70, 'Super Fine Aata 15Kg', 'pc', null, 0, 0, 1), (290, 'Fine Atta', 'kg', null, 120, 157, 1)").run();
  B.setSetting(db, "dataFixes", { sugar2026: true, daals2026: true });
  // the demo data already has some atta bags in stock: they move into Fine Atta as kg
  const demoKg = [["super fine atta 10kg", 10], ["super fine atta 5kg", 5], ["super fine atta 50kg bori", 50]].reduce((t, [n, size]) => t + size * db.prepare("SELECT COALESCE(SUM(stock_qty), 0) AS n FROM items WHERE active = 1 AND lower(name) = ?").get(n).n, 0);
  const cust2 = Number(db.prepare("INSERT INTO contacts (type, name) VALUES ('customer', 'Second customer')").run().lastInsertRowid);
  const jam = J.createJob(db, 1, { customer_id: cust, required_date: "2026-12-10", items: [{ item_id: 67, qty: 274, sale_rate: 2625 }] });
  const raj = J.createJob(db, 1, { customer_id: cust2, required_date: "2026-12-12", items: [{ item_id: 290, qty: 500, sale_rate: 175 }] });
  runDataFixes(db, { log() {}, error(m, e) { throw new Error(`${m} ${e}`); } });
  const by = (name) => db.prepare("SELECT * FROM items WHERE name = ? AND active = 1").get(name);
  for (const n of ["Super Fine Atta 15kg", "Super Fine Atta 10kg", "Super Fine Atta 5kg", "Super Fine Atta 50kg bori"]) assert.equal(by(n).pack_of, 290, n);
  assert.equal(by("Super Fine Atta"), undefined, "folded into Fine Atta");
  assert.equal(db.prepare("SELECT stock_qty FROM items WHERE id = 290").get().stock_qty, 120 + demoKg, "Fine Atta keeps its stock (+ 10kg bags already in stock, as kg)");
  // needs in kg: 4110 for the first Job, 500 for the second
  const mine = (n) => n.base_id === 290 && [jam.id ?? jam, raj.id ?? raj].includes(n.job_id); // the demo data has its own Jobs too
  const needs = J.jobNeeds(db).filter(mine);
  assert.deepEqual(needs.map((n) => n.left_base), [4110, 500]);
  // the bill, split the way "Match lines to Jobs" does: 320 bags → 3200 kg to the first Job; sacks: 910 kg + 500 kg
  const bag = by("Super Fine Atta 10kg").id, sack = by("Super Fine Atta 50kg bori").id;
  B.saveDocument(db, 1, { kind: "bill", contact_id: sup, status: "open", lines: [{ item_id: bag, qty: 320, rate: 1600, job_id: jam.id ?? jam }, { item_id: sack, qty: 18.2, rate: 8000, job_id: jam.id ?? jam }, { item_id: sack, qty: 10, rate: 8000, job_id: raj.id ?? raj }] });
  assert.equal(J.jobDetail(db, jam.id ?? jam, () => true).items[0].purchased_qty, 274);
  assert.equal(J.jobDetail(db, raj.id ?? raj, () => true).items[0].purchased_qty, 500);
  assert.equal(J.jobNeeds(db).filter(mine).length, 0, "nothing left to buy");
  assert.equal(db.prepare("SELECT stock_qty FROM items WHERE id = 290").get().stock_qty, 120 + demoKg + 3200 + 1410);
});

test("live data fix: delivered-from-stock sugar packs marked 'from stock'; a bill's lines on the wrong Job moved to the right one", async () => {
  const { runDataFixes } = await import("./datafix.js");
  const { db, cust, sup } = setup();
  db.prepare("DELETE FROM items WHERE id IN (62, 122, 117)").run();
  db.prepare("INSERT INTO items (id, name, unit, stock_qty, purchase_rate, track_stock) VALUES (62, 'Sugar', 'kg', 1545, 129.5, 1), (122, 'Sugar 2kg pack', 'pack', 0, 259, 0), (117, 'EVERY DAY TEA WHITENER 2KG=1 POUCH.', 'pack', 67, 3825, 1)").run();
  db.prepare("UPDATE items SET pack_of = 62, pack_size = 2 WHERE id = 122").run();
  const ins = db.prepare("INSERT INTO jobs (id, number, customer_id, ops_status) VALUES (?, ?, ?, 'dispatched')");
  for (const [id, n] of [[56, "JOB-00061"], [57, "JOB-00062"], [58, "JOB-00063"], [67, "JOB-00072"], [38, "JOB-00043"]]) ins.run(id, n, cust);
  const ji = db.prepare("INSERT INTO job_items (id, job_id, item_id, qty, sale_rate, procurement_status) VALUES (?, ?, ?, ?, 0, 'to_buy')");
  ji.run(314, 56, 122, 9); ji.run(317, 57, 122, 9); ji.run(348, 58, 122, 25); ji.run(383, 67, 122, 235); ji.run(378, 67, 117, 235);
  B.setSetting(db, "dataFixes", { sugar2026: true, daals2026: true, atta2026: true, attaFine2026: true });
  const lines = [[260, 38], [4, null], [16, 67], [10, null]].map(([qty, job_id]) => ({ item_id: 117, qty, rate: 3825, job_id }));
  const po = B.saveDocument(db, 1, { kind: "po", contact_id: sup, status: "draft", lines });
  const bill = B.saveDocument(db, 1, { kind: "bill", contact_id: sup, status: "open", lines });
  db.exec("PRAGMA foreign_keys = OFF"); // give them the live ids
  db.prepare("UPDATE documents SET id = 283, number = 'PO-00018' WHERE id = ?").run(po);
  db.prepare("UPDATE document_lines SET document_id = 283 WHERE document_id = ?").run(po);
  db.prepare("UPDATE documents SET id = 315, number = 'BILL-00104' WHERE id = ?").run(bill);
  db.prepare("UPDATE document_lines SET document_id = 315 WHERE document_id = ?").run(bill);
  db.prepare("UPDATE stock_moves SET document_id = 315 WHERE document_id = ?").run(bill);
  db.exec("PRAGMA foreign_keys = ON");
  const total = db.prepare("SELECT total FROM documents WHERE id = 315").get().total;
  runDataFixes(db, { log() {}, error(m, e) { throw new Error(`${m} ${e}`); } });
  assert.deepEqual(db.prepare("SELECT procurement_status, stock_rate FROM job_items WHERE id IN (314, 317, 348, 383) ORDER BY id").all().map((r) => [r.procurement_status, r.stock_rate]), Array(4).fill(["from_stock", 259]));
  for (const d of [283, 315]) {
    const l = db.prepare("SELECT qty, job_id, amount FROM document_lines WHERE document_id = ? ORDER BY id").all(d);
    assert.deepEqual(l.map((x) => [x.qty, x.job_id]), [[219, 67], [4, null], [16, 67], [10, null], [41, null]]);
    assert.equal(l.reduce((t, x) => t + x.amount, 0), 290 * 3825);
  }
  assert.equal(db.prepare("SELECT total FROM documents WHERE id = 315").get().total, total, "bill total unchanged");
  assert.equal(J.jobDetail(db, 67, () => true).items.find((i) => i.item_id === 117).purchased_qty, 235);
});
