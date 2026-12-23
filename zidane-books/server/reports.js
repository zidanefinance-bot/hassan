// Reports. P&L is document-based: sales (ex-tax) − cost of goods sold (cost captured on each invoice line) − expenses.
import { round2, today, displayStatus, getSetting, creditStatus, PAID_SQL, UNUSED_SQL, CREDIT_UNUSED_SQL } from "./books.js";
import { dueInstallments } from "./loans.js";
import { jobEconomics, jobList, OPS_STATUSES, procurementList, uninvoicedDcs } from "./jobs.js";

const ISSUED = "status = 'open'";

function balances(db, kind, on = today()) {
  return db.prepare(`SELECT d.*, c.name AS contact_name, j.customer_po_number AS job_po, j.number AS job_number, ${PAID_SQL} AS paid
    FROM documents d JOIN contacts c ON c.id = d.contact_id LEFT JOIN jobs j ON j.id = d.job_id WHERE d.kind = ? AND d.${ISSUED} ORDER BY COALESCE(d.due_date, d.date), d.id`).all(kind)
    .map((d) => ({ ...d, paid: round2(d.paid), balance: round2(d.total - d.paid), display_status: displayStatus(d, d.paid, on) }))
    .filter((d) => d.balance > 0.001);
}

// expected: money not late yet, by when it falls due (late = already overdue, any age)
export const EXPECTED = ["late", "today", "1-10", "11-20", "21-30", "30+"];
const expectedBucket = (daysAhead) => (daysAhead < 0 ? "late" : daysAhead === 0 ? "today" : daysAhead <= 10 ? "1-10" : daysAhead <= 20 ? "11-20" : daysAhead <= 30 ? "21-30" : "30+");

function aging(rows, on = today()) {
  const buckets = { current: 0, "1-30": 0, "31-60": 0, "61-90": 0, "90+": 0 };
  const expected = Object.fromEntries(EXPECTED.map((k) => [k, 0]));
  const byContact = {};
  for (const r of rows) {
    const days = r.due_date ? Math.floor((Date.parse(on) - Date.parse(r.due_date)) / 864e5) : 0;
    const b = days <= 0 ? "current" : days <= 30 ? "1-30" : days <= 60 ? "31-60" : days <= 90 ? "61-90" : "90+";
    buckets[b] = round2(buckets[b] + r.balance);
    const e = expectedBucket(-days);
    expected[e] = round2(expected[e] + r.balance);
    r.due_in = -days;
    const c = (byContact[r.contact_id] ||= { contact_id: r.contact_id, name: r.contact_name, total: 0, current: 0, "1-30": 0, "31-60": 0, "61-90": 0, "90+": 0, expected: Object.fromEntries(EXPECTED.map((k) => [k, 0])) });
    c[b] = round2(c[b] + r.balance);
    c.expected[e] = round2(c.expected[e] + r.balance);
    c.total = round2(c.total + r.balance);
  }
  return { buckets, expected, total: round2(Object.values(buckets).reduce((a, b) => a + b, 0)), contacts: Object.values(byContact).sort((a, b) => b.total - a.total), documents: rows };
}

// unused advances plus unused credit notes / vendor credits
const advances = (db, dir) => round2(db.prepare(`SELECT COALESCE(SUM(${UNUSED_SQL}), 0) AS v FROM payments p WHERE p.direction = ?`).get(dir).v
  + db.prepare(`SELECT COALESCE(SUM(${CREDIT_UNUSED_SQL}), 0) AS v FROM documents d WHERE d.kind = ? AND d.status = 'open'`).get(dir === "in" ? "credit_note" : "vendor_credit").v);
// how much of it is each company's (Zidane / Pak Supplies): one set of books, the split shown wherever money is
export const byCompany = (rows, field = "balance") => {
  const out = { zidane: 0, pak: 0 };
  for (const r of rows) out[r.company === "pak" ? "pak" : "zidane"] = round2(out[r.company === "pak" ? "pak" : "zidane"] + (Number(r[field]) || 0));
  return out;
};
export const receivables = (db, { company } = {}) => {
  const all = balances(db, "invoice");
  const rows = company === "pak" || company === "zidane" ? all.filter((d) => (d.company || "zidane") === company) : all;
  return { ...aging(rows), advances: advances(db, "in"), by_company: byCompany(all), company: rows === all ? null : company };
};
export const payables = (db) => ({ ...aging(balances(db, "bill")), advances: advances(db, "out") });

export function profitAndLoss(db, from, to) {
  // net of line discounts, the invoice-level discount, delivery/other charges and round-off; before tax (as in the ledger)
  const sales = db.prepare(`SELECT COALESCE(SUM(total - tax_total), 0) AS v, COALESCE(SUM(tax_total), 0) AS tax FROM documents WHERE kind = 'invoice' AND ${ISSUED} AND date BETWEEN ? AND ?`).get(from, to);
  const cogsSold = db.prepare(`SELECT COALESCE(SUM(l.qty * l.cost_rate), 0) AS v FROM document_lines l JOIN documents d ON d.id = l.document_id WHERE d.kind = 'invoice' AND d.${ISSUED} AND d.date BETWEEN ? AND ?`).get(from, to).v;
  // credit notes take the sale back, and the cost too when the goods came back into stock
  const returns = db.prepare(`SELECT COALESCE(SUM(total - tax_total), 0) AS v FROM documents WHERE kind = 'credit_note' AND ${ISSUED} AND date BETWEEN ? AND ?`).get(from, to).v;
  const returnedCost = db.prepare(`SELECT COALESCE(SUM(l.qty * l.cost_rate), 0) AS v FROM document_lines l JOIN documents d ON d.id = l.document_id WHERE d.kind = 'credit_note' AND d.${ISSUED} AND d.return_stock = 1 AND d.date BETWEEN ? AND ?`).get(from, to).v;
  const cogs = cogsSold - returnedCost;
  const exp = db.prepare("SELECT category, SUM(amount) AS amount FROM expenses WHERE date BETWEEN ? AND ? GROUP BY category ORDER BY amount DESC").all(from, to)
    .map((e) => ({ ...e, amount: round2(e.amount) }));
  // freight / other charges added on supplier bills are a cost as well
  const billCharges = round2(db.prepare(`SELECT COALESCE(SUM(charges), 0) AS v FROM documents WHERE kind = 'bill' AND ${ISSUED} AND date BETWEEN ? AND ?`).get(from, to).v);
  if (billCharges) exp.push({ category: "Freight & charges on supplier bills", amount: billCharges });
  // manual journal entries on income / expense accounts (depreciation, corrections...): income counts as a negative cost here
  const journal = db.prepare(`SELECT a.name, a.type, SUM(l.debit - l.credit) AS v FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id JOIN accounts a ON a.id = l.account_id
    WHERE a.type IN ('income','expense') AND e.date BETWEEN ? AND ? GROUP BY a.id`).all(from, to);
  for (const j of journal) if (Math.abs(j.v) >= 0.005) exp.push({ category: `${j.name} (journal)`, amount: round2(j.v) });
  const expenses = round2(exp.reduce((a, e) => a + e.amount, 0));
  const revenue = round2(sales.v - returns), gross = round2(revenue - cogs);
  return { from, to, revenue, returns: round2(returns), cogs: round2(cogs), gross_profit: gross, gross_margin: revenue ? round2((gross / revenue) * 100) : 0, expenses, expense_breakdown: exp, net_profit: round2(gross - expenses), tax_collected: round2(sales.tax) };
}

export function taxSummary(db, from, to) {
  const q = (kind) => round2(db.prepare(`SELECT COALESCE(SUM(tax_total), 0) AS v FROM documents WHERE kind = ? AND ${ISSUED} AND date BETWEEN ? AND ?`).get(kind, from, to).v);
  const collected = q("invoice"), paid = q("bill");
  // tax withheld at source: by customers on their payments to us (we claim it), and by us on supplier payments (we deposit it)
  const wht = (dir) => db.prepare("SELECT COALESCE(SUM(wht_income), 0) AS income, COALESCE(SUM(wht_sales), 0) AS sales FROM payments WHERE direction = ? AND date BETWEEN ? AND ?").get(dir, from, to);
  const byCustomers = wht("in"), byUs = wht("out");
  return { from, to, output_tax: collected, input_tax: paid, net_payable: round2(collected - paid),
    withheld_by_customers: { income: round2(byCustomers.income), sales: round2(byCustomers.sales) }, withheld_by_us: { income: round2(byUs.income), sales: round2(byUs.sales) } };
}

export function inventory(db) {
  const items = db.prepare("SELECT * FROM items WHERE active = 1 ORDER BY name").all().map((i) => ({
    ...i, stock_value: round2(i.stock_qty * i.purchase_rate), margin_pct: i.sale_rate ? round2(((i.sale_rate - i.purchase_rate) / i.sale_rate) * 100) : 0, low: i.track_stock && i.reorder_level > 0 && i.stock_qty <= i.reorder_level,
  }));
  return { items, total_value: round2(items.reduce((a, i) => a + i.stock_value, 0)), low_stock: items.filter((i) => i.low).length };
}

export function salesByCustomer(db, from, to, company = null) {
  const co = company === "pak" || company === "zidane" ? company : null;
  return db.prepare(`SELECT c.id, c.name, COUNT(d.id) AS invoices, SUM(d.subtotal - d.discount_total) AS sales, SUM(d.total) AS total
    FROM documents d JOIN contacts c ON c.id = d.contact_id WHERE d.kind = 'invoice' AND d.${ISSUED} AND d.date BETWEEN ? AND ? ${co ? "AND d.company = ?" : ""} GROUP BY c.id ORDER BY sales DESC`).all(from, to, ...(co ? [co] : []))
    .map((r) => ({ ...r, sales: round2(r.sales), total: round2(r.total) }));
}

export function salesByItem(db, from, to) {
  return db.prepare(`SELECT i.id, i.name, i.unit, SUM(l.qty) AS qty, SUM(l.amount) AS sales, SUM(l.qty * l.cost_rate) AS cost
    FROM document_lines l JOIN documents d ON d.id = l.document_id JOIN items i ON i.id = l.item_id
    WHERE d.kind = 'invoice' AND d.${ISSUED} AND d.date BETWEEN ? AND ? GROUP BY i.id ORDER BY sales DESC`).all(from, to)
    .map((r) => ({ ...r, sales: round2(r.sales), cost: round2(r.cost), profit: round2(r.sales - r.cost) }));
}

// money in vs money out per month for the last n months
export function cashFlow(db, months = 6) {
  const out = [];
  const d = new Date(today());
  d.setDate(1);
  for (let i = months - 1; i >= 0; i--) {
    const m = new Date(d.getFullYear(), d.getMonth() - i, 1);
    const key = `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, "0")}`;
    const inflow = db.prepare("SELECT COALESCE(SUM(amount), 0) AS v FROM payments WHERE direction = 'in' AND substr(date, 1, 7) = ?").get(key).v;
    const outPay = db.prepare("SELECT COALESCE(SUM(amount), 0) AS v FROM payments WHERE direction = 'out' AND substr(date, 1, 7) = ?").get(key).v;
    const outExp = db.prepare("SELECT COALESCE(SUM(amount), 0) AS v FROM expenses WHERE substr(date, 1, 7) = ?").get(key).v;
    out.push({ month: key, in: round2(inflow), out: round2(outPay + outExp) });
  }
  return out;
}

// invoiced sales (excl. tax) per month for the last n months
export function salesTrend(db, months = 6) {
  const d = new Date(today());
  const out = [];
  for (let i = months - 1; i >= 0; i--) {
    const m = new Date(d.getFullYear(), d.getMonth() - i, 1);
    const key = `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, "0")}`;
    out.push({ month: key, sales: round2(db.prepare("SELECT COALESCE(SUM(subtotal - discount_total), 0) AS v FROM documents WHERE kind = 'invoice' AND status = 'open' AND substr(date, 1, 7) = ?").get(key).v) });
  }
  return out;
}

// Job profitability (Director / Accounts): revenue from Sales + costs from Operations, per Job
export function jobProfit(db, from, to, company = null) {
  const co = company === "pak" || company === "zidane" ? company : null;
  return db.prepare(`SELECT j.id, j.number, j.ops_status, j.closed, j.company, c.name AS customer_name FROM jobs j JOIN contacts c ON c.id = j.customer_id WHERE date(j.created_at) BETWEEN ? AND ? ${co ? "AND j.company = ?" : ""} ORDER BY j.id DESC`).all(from, to, ...(co ? [co] : []))
    .map((j) => ({ ...j, ...jobEconomics(db, j.id) }));
}

// Role home: "what needs your attention today?" Every record that is stuck becomes an action in its owner's queue.
export function home(db, user, can, { from, to } = {}) {
  const t = today();
  from ||= t.slice(0, 8) + "01"; to ||= t;
  const soon = (n) => new Date(Date.parse(t) + n * 864e5).toISOString().slice(0, 10);
  const docs = (sql, ...args) => db.prepare(`SELECT d.*, c.name AS contact_name, j.number AS job_number, j.customer_po_number AS job_po, ${PAID_SQL} AS paid
    FROM documents d JOIN contacts c ON c.id = d.contact_id LEFT JOIN jobs j ON j.id = d.job_id WHERE ${sql} ORDER BY COALESCE(d.due_date, d.date), d.id`).all(...args)
    .map((d) => ({ ...d, balance: round2(d.total - d.paid) }));
  const jobs = jobList(db, { scope: "active" });
  const step = (s) => OPS_STATUSES.indexOf(s);
  const P = { quote: "quotes", invoice: "invoices", dc: "delivery-challans", po: "purchase-orders", bill: "bills" };
  // the customer's PO number is how everyone knows an order, so it leads wherever there is one
  const custPo = (d) => d.job_po || (["quote", "invoice", "dc"].includes(d.kind) && d.reference && d.reference !== d.job_number ? d.reference : null);
  const docItem = (d, sub) => ({ label: `${d.number}${custPo(d) ? ` · PO ${custPo(d)}` : ""} · ${d.contact_name}`, sub, link: `/${P[d.kind]}/${d.id}`, due: d.due_date });
  const jobItem = (j, sub) => ({ label: `${j.number}${j.customer_po_number ? ` · PO ${j.customer_po_number}` : ""} · ${j.customer_name}`, sub, link: `/jobs/${j.id}`, due: j.required_date });
  const q = (dept, key, title, items, tone = "amber") => ({ dept, key, title, tone, count: items.length, items: items.slice(0, 8) });
  const queues = [];
  const signDays = getSetting(db, "dcSignDays") || 3;

  // questions people asked you in comments, until you answer or open them
  const asks = db.prepare("SELECT n.*, u.name AS actor_name FROM notifications n LEFT JOIN users u ON u.id = n.actor_id WHERE n.user_id = ? AND n.kind IN ('mention','approval') AND n.read_at IS NULL ORDER BY n.id DESC").all(user.id);
  queues.push(q("For you", "asks", "Questions & approvals for you", asks.map((n) => ({ label: n.title, sub: n.body || "", link: n.link || "/" })), "red"));

  if (can("sales.write")) {
    queues.push(
      q("Sales", "rate", "Enquiries waiting for rates", docs("d.kind = 'quote' AND d.status = 'enquiry'").map((d) => docItem(d, "Add selling rates and send the quote"))),
      q("Sales", "quote", "Quotes sent, waiting for customer", docs("d.kind = 'quote' AND d.status = 'sent'").map((d) => docItem(d, "Follow up for confirmation / PO")), "blue"),
      q("Sales", "nojob", "Confirmed, Job not created", docs("d.kind = 'quote' AND d.status = 'accepted'").map((d) => docItem(d, "Create the Internal Job")), "red"),
      // by quantity, so the rest of a part delivery / part invoice keeps showing until it's done
      q("Sales", "dc", "Material ready, DC needed", jobs.filter((j) => !j.closed && step(j.ops_status) >= step("material_ready") && j.out_qty < j.ordered_qty - 0.001 && !j.draft_dc_count).map((j) => jobItem(j, j.out_qty > 0 ? `Part delivered (${j.out_qty} of ${j.ordered_qty}). DC for the rest` : "Create the customer DC")), "red"),
      q("Sales", "signed", "Delivered, signed DC missing", docs("d.kind = 'dc' AND d.status = 'issued' AND d.date > ?", soon(-signDays)).map((d) => docItem(d, "Upload / mark signed receiving"))),
      q("Sales", "signedold", `DC unsigned for ${signDays}+ days`, docs("d.kind = 'dc' AND d.status = 'issued' AND d.date <= ?", soon(-signDays)).map((d) => docItem(d, `Issued ${d.date}. Get the signed copy`)), "red"),
      q("Sales", "inv", "Signed DC, invoice not made", jobs.filter((j) => !j.closed && uninvoicedDcs(db, j.id, ["signed"]).length).map((j) => jobItem(j, j.invoiced_qty > 0 ? `Invoice the rest (${j.invoiced_qty} of ${j.signed_qty} delivered invoiced)` : "Create the customer invoice")), "red"),
      q("Sales", "draftinv", "Draft invoices", docs("d.kind = 'invoice' AND d.status = 'draft'").map((d) => docItem(d, "Review and issue"))),
      q("Sales", "submit", "Invoices not submitted to customer", docs("d.kind = 'invoice' AND d.status = 'open' AND d.submitted_date IS NULL").map((d) => docItem(d, "Submit and mark the date"))),
      q("Sales", "follow", "Overdue: follow up with customer", docs("d.kind = 'invoice' AND d.status = 'open' AND d.due_date < ?", t).filter((d) => d.balance > 0).map((d) => docItem(d, `Rs ${d.balance.toLocaleString("en-PK")} outstanding`)), "red"),
    );
  }
  if (can("buy")) {
    const plist = procurementList(db);
    queues.push(
      q("Operations", "newjob", "New Jobs to start", jobs.filter((j) => can("ops.write") && j.ops_status === "new").map((j) => jobItem(j, `${j.item_count} items · start procurement`)), "red"),
      q("Operations", "buy", "Items to buy", plist.map((g) => ({ label: `${g.name} · ${g.total_qty} ${g.unit}`, sub: `${g.jobs.length} job(s)${g.earliest ? ` · needed by ${g.earliest}` : ""}`, link: "/procurement", due: g.earliest }))),
      q("Operations", "overdue", "Past the deadline, material not ready", jobs.filter((j) => !j.closed && j.required_date && j.required_date < t && step(j.ops_status) < step("material_ready")).map((j) => jobItem(j, `Was needed ${j.required_date} · ${j.ops_status.replace(/_/g, " ")}`)), "red"),
      q("Operations", "late", "Deadline in 2 days, material not ready", jobs.filter((j) => !j.closed && j.required_date && j.required_date >= t && j.required_date <= soon(2) && step(j.ops_status) < step("material_ready")).map((j) => jobItem(j, j.ops_status.replace(/_/g, " "))), "amber"),
      q("Operations", "nobill", "Purchased but no supplier bill", jobs.filter((j) => ["partially_purchased", "purchase_complete", "material_ready", "dispatched", "delivered"].includes(j.ops_status) && j.bill_count === 0).map((j) => jobItem(j, "Add the supplier bill"))),
      q("Operations", "ready", "Bought, mark material ready", jobs.filter((j) => j.ops_status === "purchase_complete").map((j) => jobItem(j, "Tell Sales it's ready")), "blue"),
    );
  }
  if (can("buy") || can("admin")) {
    const low = db.prepare("SELECT id, name, unit, stock_qty, reorder_level FROM items WHERE active = 1 AND track_stock = 1 AND reorder_level > 0 AND stock_qty <= reorder_level ORDER BY stock_qty / reorder_level, name").all();
    queues.push(
      q("Operations", "lowstock", "Low stock: reorder", low.map((i) => ({ label: i.name, sub: `${i.stock_qty} ${i.unit} left · reorder at ${i.reorder_level}`, link: `/items/${i.id}` })), "red"),
      q("Operations", "pobill", "PO issued, supplier bill not received", docs("d.kind = 'po' AND d.status = 'issued'").map((d) => docItem(d, `Issued ${d.date}. Convert to bill when goods arrive`)), "blue"),
    );
  }
  if (can("sales.read") || can("money")) {
    const over = db.prepare("SELECT id, name FROM contacts WHERE type = 'customer' AND credit_limit > 0").all()
      .map((c) => ({ ...c, st: creditStatus(db, c.id, 0) })).filter((c) => c.st && c.st.owed > c.st.limit);
    queues.push(q("Sales", "overlimit", "Customers over credit limit", over.map((c) => ({ label: c.name, sub: `Owes Rs ${c.st.owed.toLocaleString("en-PK")} · limit Rs ${c.st.limit.toLocaleString("en-PK")}`, link: `/contacts/${c.id}` })), "red"));
  }
  if (can("admin")) {
    const waiting = docs("d.kind = 'invoice' AND d.status = 'draft'").filter((d) => creditStatus(db, d.contact_id, d.total)?.over);
    queues.push(q("Director", "approve", "Invoices over credit limit, waiting for you", waiting.map((d) => docItem(d, `Rs ${d.total.toLocaleString("en-PK")} · open it and issue, or reject`)), "red"));
  }
  if (can("profit.view")) {
    const minPct = getSetting(db, "lowMarginPct") ?? 8;
    const recent = db.prepare("SELECT j.id, j.number, j.customer_po_number, c.name AS customer_name, j.required_date FROM jobs j JOIN contacts c ON c.id = j.customer_id WHERE j.closed = 0 OR date(j.created_at) >= date(?, '-60 days')").all(t)
      .map((j) => ({ ...j, e: jobEconomics(db, j.id) })).filter((j) => !j.e.cost_pending && j.e.margin_pct < minPct);
    queues.push(q(can("admin") ? "Director" : "Margins", "margin", `Jobs below ${minPct}% margin`, recent.map((j) => ({ label: `${j.number}${j.customer_po_number ? ` · PO ${j.customer_po_number}` : ""} · ${j.customer_name}`, sub: `${j.e.gross_profit < 0 ? "Loss" : "Margin"} ${j.e.margin_pct}% · profit Rs ${j.e.gross_profit.toLocaleString("en-PK")}`, link: `/jobs/${j.id}` })), "red"));
  }
  if (can("money")) {
    // post-dated cheques we gave, due within a week (or past their date and not cleared): money must be in the bank
    const pdcs = db.prepare("SELECT p.*, c.name AS contact_name FROM pdcs p JOIN contacts c ON c.id = p.contact_id WHERE p.status = 'issued' AND p.cheque_date <= ? ORDER BY p.cheque_date").all(soon(7));
    const inst = dueInstallments(db, t, 7);
    queues.unshift(q("Accounts", "loan", "Loan installments due: keep money in the bank", inst.map((i) => ({ label: `${i.lender} · Rs ${Math.round(i.amount).toLocaleString("en-PK")} · installment ${i.seq}`,
      sub: i.days_left < 0 ? `Due ${i.due_date}, PAST: paid? Mark it paid on the loan` : i.days_left === 0 ? "Due TODAY" : `Due ${i.due_date} (in ${i.days_left} day${i.days_left === 1 ? "" : "s"})`, link: `/loans?open=${i.loan_id}`, due: i.due_date })), "red"));
    // money paid / received that isn't applied to the bills / invoices it was for: they still show "open"
    const loose = db.prepare(`SELECT p.*, c.name AS contact_name, ${UNUSED_SQL} AS unused,
        (SELECT COUNT(*) FROM documents d WHERE d.contact_id = p.contact_id AND d.kind = CASE p.direction WHEN 'out' THEN 'bill' ELSE 'invoice' END AND d.status = 'open' AND d.total - ${PAID_SQL} >= 1) AS open_docs
      FROM payments p JOIN contacts c ON c.id = p.contact_id ORDER BY p.date`).all().filter((p) => p.unused >= 1 && p.open_docs > 0);
    queues.unshift(q("Accounts", "unapplied", "Payments not applied to their bills / invoices", loose.map((p) => ({ label: `${p.number} · ${p.contact_name} · Rs ${Math.round(p.unused).toLocaleString("en-PK")} not applied`,
      sub: `${p.contact_name} has ${p.open_docs} open ${p.direction === "out" ? "bill" : "invoice"}${p.open_docs > 1 ? "s" : ""}: open the payment → Apply`, link: `/payments/${p.id}` })), "red"));
    queues.unshift(q("Accounts", "pdc", "PDC cheques due: keep money in the bank", pdcs.map((p) => ({ label: `Cheque ${p.cheque_no} · Rs ${Math.round(p.amount).toLocaleString("en-PK")} · ${p.contact_name}`,
      sub: p.cheque_date < t ? `Dated ${p.cheque_date}, PAST: clear it or mark bounced` : p.cheque_date === t ? "Dated TODAY" : `Dated ${p.cheque_date}`, link: `/pdcs?open=${p.id}`, due: p.cheque_date })), "red"));
  }
  if (can("verify") || can("money")) {
    queues.push(
      q("Accounts", "vbill", "Supplier bills to verify", docs("d.kind = 'bill' AND d.status = 'open' AND d.verified_at IS NULL").map((d) => docItem(d, `Rs ${d.total.toLocaleString("en-PK")}`))),
      q("Accounts", "vinv", "Invoices to verify", docs("d.kind = 'invoice' AND d.status = 'open' AND d.verified_at IS NULL").map((d) => docItem(d, `Rs ${d.total.toLocaleString("en-PK")}`))),
      q("Accounts", "collect", "Collections due (next 7 days or overdue)", docs("d.kind = 'invoice' AND d.status = 'open' AND d.due_date <= ?", soon(7)).filter((d) => d.balance > 0).map((d) => docItem(d, `Rs ${d.balance.toLocaleString("en-PK")} · due ${d.due_date}`)), "blue"),
      q("Accounts", "adv", "Advances waiting to be applied", db.prepare(`SELECT p.*, c.name AS contact_name, ${UNUSED_SQL} AS unused FROM payments p JOIN contacts c ON c.id = p.contact_id
        WHERE ${UNUSED_SQL} > 0.001 AND EXISTS (SELECT 1 FROM documents d WHERE d.contact_id = p.contact_id AND d.status = 'open' AND d.kind = CASE p.direction WHEN 'in' THEN 'invoice' ELSE 'bill' END AND d.total - ${PAID_SQL} > 0.001)
        ORDER BY p.date`).all().map((p) => ({ label: `${p.number} · ${p.contact_name}`, sub: `Rs ${round2(p.unused).toLocaleString("en-PK")} unused · open ${p.direction === "in" ? "invoices" : "bills"} exist`, link: `/payments/${p.id}` })), "blue"),
      q("Accounts", "pay", "Supplier payments due (next 7 days or overdue)", docs("d.kind = 'bill' AND d.status = 'open' AND d.due_date <= ?", soon(7)).filter((d) => d.balance > 0).map((d) => docItem(d, `Rs ${d.balance.toLocaleString("en-PK")} · due ${d.due_date}`)), "red"),
    );
  }

  const kpis = {};
  if (can("sales.read")) {
    kpis.open_quotes = round2(db.prepare("SELECT COALESCE(SUM(total), 0) AS v FROM documents WHERE kind = 'quote' AND status IN ('enquiry','draft','sent','accepted')").get().v);
    const rc = receivables(db);
    kpis.receivables = rc.total;
    kpis.receivables_by_company = rc.by_company;
    // this month's invoiced sales (ex-tax), per company
    kpis.sales_by_company = byCompany(db.prepare("SELECT company, subtotal - discount_total AS v FROM documents WHERE kind = 'invoice' AND status = 'open' AND date BETWEEN ? AND ?").all(t.slice(0, 8) + "01", t), "v");
  }
  if (can("price.view")) {
    // orders in hand: what every open Job is worth at its selling rates (with tax), and how much of that isn't invoiced yet
    const rows = db.prepare(`SELECT j.id, COALESCE(SUM(ji.qty * ji.sale_rate * (1 + ji.tax_rate / 100.0)), 0) AS value,
        (SELECT COALESCE(SUM(d.total), 0) FROM documents d WHERE d.job_id = j.id AND d.kind = 'invoice' AND d.status = 'open') AS invoiced
      FROM jobs j LEFT JOIN job_items ji ON ji.job_id = j.id AND ji.procurement_status <> 'not_available' WHERE j.closed = 0 GROUP BY j.id`).all();
    kpis.orders_in_hand = { value: round2(rows.reduce((a, r) => a + r.value, 0)), to_invoice: round2(rows.reduce((a, r) => a + Math.max(0, r.value - r.invoiced), 0)), jobs: rows.length };
  }
  if (can("ops.read")) {
    kpis.active_jobs = jobs.length;
    kpis.blocked_jobs = jobs.filter((j) => j.required_date && j.required_date < t && step(j.ops_status) < step("material_ready")).length;
  }
  const sum = (sql, ...a) => round2(db.prepare(sql).get(...a).v);
  if (can("sales.read")) {
    const r = receivables(db);
    kpis.aging = { buckets: r.buckets, top: r.contacts.slice(0, 5) };
    kpis.expected_in = r.expected;
    kpis.today = { sales: sum("SELECT COALESCE(SUM(total), 0) AS v FROM documents WHERE kind = 'invoice' AND status = 'open' AND date = ?", t) };
    kpis.top_customers = salesByCustomer(db, from, to).slice(0, 5);
    kpis.sales_trend = salesTrend(db, 6);
    const target = Number(getSetting(db, "salesTargetMonthly")) || 0;
    if (target) kpis.target = { target, achieved: sum("SELECT COALESCE(SUM(subtotal - discount_total), 0) AS v FROM documents WHERE kind = 'invoice' AND status = 'open' AND date BETWEEN ? AND ?", t.slice(0, 8) + "01", t) };
  }
  if (can("money")) {
    kpis.today = { ...kpis.today, money_in: sum("SELECT COALESCE(SUM(amount), 0) AS v FROM payments WHERE direction = 'in' AND date = ?", t),
      money_out: round2(sum("SELECT COALESCE(SUM(amount), 0) AS v FROM payments WHERE direction = 'out' AND date = ?", t) + sum("SELECT COALESCE(SUM(amount), 0) AS v FROM expenses WHERE date = ?", t)) };
  }
  if (can("reports.finance")) {
    const p = payables(db);
    kpis.payables = p.total;
    kpis.payables_aging = p.buckets;
    kpis.expected_out = p.expected;
    kpis.period = { from, to, ...profitAndLoss(db, from, to) };
    // compare like with like: a month-to-date is set against the same days of last month, other ranges against the range before
    const days = Math.round((Date.parse(to) - Date.parse(from)) / 864e5) + 1;
    let pTo = new Date(Date.parse(from) - 864e5).toISOString().slice(0, 10), pFrom = new Date(Date.parse(from) - days * 864e5).toISOString().slice(0, 10);
    if (from.endsWith("-01") && from.slice(0, 7) === to.slice(0, 7)) {
      const prev = new Date(Date.UTC(Number(from.slice(0, 4)), Number(from.slice(5, 7)) - 2, 1));
      const last = new Date(Date.UTC(prev.getUTCFullYear(), prev.getUTCMonth() + 1, 0)).getUTCDate();
      pFrom = prev.toISOString().slice(0, 10);
      pTo = `${pFrom.slice(0, 8)}${String(Math.min(Number(to.slice(8, 10)), last)).padStart(2, "0")}`;
    }
    kpis.previous = { from: pFrom, to: pTo, ...profitAndLoss(db, pFrom, pTo) };
    const inv = inventory(db);
    kpis.stock_value = inv.total_value;
    kpis.low_stock = inv.low_stock;
    kpis.cash_flow = cashFlow(db, 6);
    kpis.top_items = salesByItem(db, from, to).slice(0, 5).map((i) => (can("profit.view") ? i : { ...i, cost: undefined, profit: undefined }));
  }
  if (can("expenses")) {
    const budgets = getSetting(db, "expenseBudgets") || {};
    const m0 = t.slice(0, 8) + "01";
    kpis.budgets = Object.entries(budgets).filter(([, v]) => Number(v) > 0).map(([category, budget]) => ({
      category, budget: Number(budget), spent: sum("SELECT COALESCE(SUM(amount), 0) AS v FROM expenses WHERE category = ? AND date BETWEEN ? AND ?", category, m0, t),
    }));
  }
  const recent = can("admin") ? db.prepare("SELECT a.*, u.name AS user_name FROM activity a LEFT JOIN users u ON u.id = a.user_id ORDER BY a.id DESC LIMIT 12").all()
    : db.prepare("SELECT a.*, u.name AS user_name FROM activity a LEFT JOIN users u ON u.id = a.user_id WHERE a.user_id = ? ORDER BY a.id DESC LIMIT 8").all(user.id);
  return { queues, kpis, recent };
}
