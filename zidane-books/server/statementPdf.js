// Statement of account as a PDF, to share with a customer (or a supplier): first what is still open invoice by
// invoice, with its PO, due date and how many days late, and how late in buckets; then the ledger with a running balance.
import PDFDocument from "pdfkit";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { getSetting, statement } from "./books.js";

const LOGO = join(import.meta.dirname, "logo.png");
const RED = "#C22A2F", INK = "#1D2433", MUTED = "#6B7587", LINE = "#E2E5EB", SOFT = "#F5F6F8", REDBG = "#FDECEC";
const rs = (n) => Number(n || 0).toLocaleString("en-PK", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dt = (d) => (d && d > "0001" && d < "9999" ? new Date(d + "T00:00:00").toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "");

// only: "overdue" = just the overdue invoices; "due" = overdue plus those falling due within `days` days.
// Either makes a short payment reminder (no ledger) instead of the full statement.
export function statementPdf(db, contactId, from, to, { only = "", days = 15 } = {}) {
  const st = statement(db, contactId, from || undefined, to || undefined);
  const reminder = only === "overdue" || only === "due";
  if (reminder) {
    const n = Math.max(0, Math.min(365, Number(days) || 15));
    const items = st.open.items.filter((i) => i.days_overdue > 0 || (only === "due" && i.due_in <= n));
    st.open = { ...st.open, items, total: Math.round(items.reduce((s, i) => s + i.balance, 0) * 100) / 100 };
    st.reminderTitle = only === "overdue" ? "Overdue invoices" : `Overdue and due in the next ${n} days`;
  }
  const c = db.prepare("SELECT * FROM contacts WHERE id = ?").get(contactId);
  const co = getSetting(db, "company") || {};
  const cust = c.type === "customer";
  const pdf = new PDFDocument({ size: "A4", margin: 40, info: { Title: `Statement of account · ${c.name}`, Author: co.name } });
  const chunks = []; pdf.on("data", (b) => chunks.push(b));
  const done = new Promise((ok) => pdf.on("end", () => ok(Buffer.concat(chunks))));
  const L = 40, W = pdf.page.width - 80, BOTTOM = pdf.page.height - 50;

  // header
  if (existsSync(LOGO)) pdf.image(LOGO, L, 36, { width: 130 }); else pdf.fillColor(RED).font("Helvetica-Bold").fontSize(18).text(co.name || "Zidane Corporation", L, 40);
  pdf.fillColor(MUTED).font("Helvetica").fontSize(8.5).text([co.address, co.phone, co.email].filter(Boolean).join("\n"), L, 92, { width: W * 0.55 });
  pdf.fillColor(RED).font("Helvetica-Bold").fontSize(17).text(reminder ? "PAYMENT REMINDER" : "STATEMENT OF ACCOUNT", L, 40, { width: W, align: "right" });
  const period = st.from && st.from !== "0000-01-01" ? `${dt(st.from)} to ${dt(st.to && st.to < "9999" ? st.to : new Date().toISOString().slice(0, 10))}` : `Up to ${dt(st.to && st.to < "9999" ? st.to : new Date().toISOString().slice(0, 10))}`;
  pdf.fillColor(MUTED).font("Helvetica").fontSize(9).text(`${reminder ? `As on ${dt(new Date().toISOString().slice(0, 10))}` : period}\nPrinted ${dt(new Date().toISOString().slice(0, 10))}`, L, 62, { width: W, align: "right" });
  let y = 140;
  pdf.fillColor(MUTED).fontSize(8).text(cust ? "CUSTOMER" : "SUPPLIER", L, y);
  pdf.fillColor(INK).font("Helvetica-Bold").fontSize(12).text(c.name, L, y + 11);
  pdf.font("Helvetica").fontSize(8.5).fillColor(MUTED).text([c.company, c.address, c.phone, c.ntn && `NTN ${c.ntn}`].filter(Boolean).join("\n"), L, pdf.y + 2, { width: W * 0.55 });
  // the amount due, boxed on the right
  const bx = L + W - 200;
  pdf.roundedRect(bx, y, 200, 62, 6).fillAndStroke(st.open.overdue > 0 ? REDBG : SOFT, LINE);
  pdf.fillColor(MUTED).fontSize(8).text(reminder ? "AMOUNT DUE" : cust ? "TOTAL DUE FROM YOU" : "TOTAL WE OWE", bx + 12, y + 9);
  pdf.fillColor(INK).font("Helvetica-Bold").fontSize(15).text(`Rs ${rs(st.open.total)}`, bx + 12, y + 21);
  if (st.open.overdue > 0) pdf.fillColor(RED).font("Helvetica-Bold").fontSize(9).text(`Overdue: Rs ${rs(st.open.overdue)}`, bx + 12, y + 42);
  y = Math.max(pdf.y, y + 62) + 18;

  const table = (cols, rows, opts = {}) => {
    const head = () => {
      pdf.rect(L, y, W, 18).fill(SOFT);
      let x = L; pdf.fillColor(MUTED).font("Helvetica-Bold").fontSize(7.5);
      for (const [h, w, a] of cols) { pdf.text(h.toUpperCase(), x + 4, y + 5, { width: w - 8, align: a }); x += w; }
      y += 20;
    };
    head();
    for (const r of rows) {
      const hgt = 16;
      if (y + hgt > BOTTOM) { pdf.addPage(); y = 40; head(); }
      if (r._bg) pdf.rect(L, y - 2, W, hgt).fill(r._bg);
      let x = L;
      cols.forEach(([, w, a], i) => { const v = r.cells[i]; pdf.fillColor(r._color?.[i] || INK).font(r._bold?.[i] ? "Helvetica-Bold" : "Helvetica").fontSize(8.5).text(v ?? "", x + 4, y + 2, { width: w - 8, height: 11, align: a, ellipsis: true }); x += w; });
      y += hgt; pdf.moveTo(L, y - 2).lineTo(L + W, y - 2).strokeColor(LINE).lineWidth(0.5).stroke();
    }
    if (opts.total) { pdf.fillColor(INK).font("Helvetica-Bold").fontSize(9); let x = L; cols.forEach(([, w, a], i) => { pdf.text(opts.total[i] ?? "", x + 4, y + 3, { width: w - 8, align: a }); x += w; }); y += 20; }
    y += 8;
  };
  const section = (t) => { if (y + 60 > BOTTOM) { pdf.addPage(); y = 40; } pdf.fillColor(INK).font("Helvetica-Bold").fontSize(11).text(t, L, y); y = pdf.y + 6; };

  // 1. open invoices
  section(reminder ? st.reminderTitle : cust ? "Unpaid invoices" : "Unpaid bills");
  if (!st.open.items.length) { pdf.fillColor(MUTED).font("Helvetica").fontSize(9).text(reminder ? "Nothing due. Thank you!" : "Nothing outstanding. Thank you!", L, y); y = pdf.y + 14; }
  else {
    table([[cust ? "Invoice" : "Bill", 78, "left"], ["Date", 62, "left"], [cust ? "Your PO" : "Ref", 78, "left"], ["Due", 62, "left"], ["Status", 75, "left"], ["Amount", 60, "right"], ["Paid", 50, "right"], ["Balance", W - 465, "right"]],
      st.open.items.map((i) => {
        const late = i.days_overdue > 0;
        return { cells: [i.number, dt(i.date), i.po || "", i.due_date ? dt(i.due_date) : "On receipt", late ? `${i.days_overdue} day${i.days_overdue === 1 ? "" : "s"} overdue` : i.due_in ? `due in ${i.due_in} day${i.due_in === 1 ? "" : "s"}` : "due today", rs(i.total), i.paid ? rs(i.paid) : "", rs(i.balance)],
          _bg: late ? REDBG : null, _color: late ? { 4: RED } : null, _bold: { 7: true, 4: late } };
      }), { total: ["Total", "", "", "", "", "", "", rs(st.open.total)] });
    // how late, in buckets (the full statement only)
    if (!reminder) {
    const B = [["Not due yet", "not_due"], ["1-30 days", "1-30"], ["31-60 days", "31-60"], ["61-90 days", "61-90"], ["Over 90 days", "90+"]];
    const bw = W / B.length;
    B.forEach(([label, k], i) => {
      const x = L + i * bw, late = k !== "not_due" && st.open.aging[k] > 0;
      pdf.roundedRect(x + 2, y, bw - 4, 36, 4).fillAndStroke(late ? REDBG : SOFT, LINE);
      pdf.fillColor(MUTED).font("Helvetica").fontSize(7.5).text(label.toUpperCase(), x + 8, y + 6, { width: bw - 16 });
      pdf.fillColor(late ? RED : INK).font("Helvetica-Bold").fontSize(10).text(rs(st.open.aging[k]), x + 8, y + 18, { width: bw - 16 });
    });
    y += 50;
    }
  }

  if (reminder) {
    pdf.fillColor(INK).font("Helvetica").fontSize(9.5).text(cust ? "Kindly arrange payment of the above at your earliest. If already paid, please share the payment details so we can update our records. Thank you!" : "Balance as per our books.", L, y + 8, { width: W });
    if (co.bank_details) pdf.fillColor(MUTED).fontSize(8.5).text(co.bank_details, L, pdf.y + 8, { width: W });
    pdf.end();
    return done.then((buffer) => ({ buffer, filename: `Payment-reminder-${String(c.name).replace(/[^\w]+/g, "-").replace(/-+$/, "")}-${new Date().toISOString().slice(0, 10)}.pdf` }));
  }

  // 2. the ledger
  section("Account ledger");
  pdf.fillColor(MUTED).font("Helvetica").fontSize(8.5).text(`Opening ${rs(st.opening)}  ·  ${cust ? "Invoiced" : "Billed"} ${rs(st.charges)}  ·  ${cust ? "Received" : "Paid"} ${rs(st.payments - (st.credits || 0))}${st.credits ? `  ·  ${cust ? "Credit notes" : "Vendor credits"} ${rs(st.credits)}` : ""}  ·  Closing ${rs(st.closing)}`, L, y); y = pdf.y + 6;
  const label = { invoice: "Invoice", bill: "Bill", payment: cust ? "Payment received" : "Payment made", credit_note: "Credit note", vendor_credit: "Vendor credit", refund: "Refund" };
  table([["Date", 62, "left"], ["Transaction", 128, "left"], ["Details", W - 62 - 128 - 78 - 78 - 80, "left"], [cust ? "Invoice" : "Bill", 78, "right"], ["Paid / credit", 78, "right"], ["Balance", 80, "right"]],
    [{ cells: [st.from && st.from !== "0000-01-01" ? dt(st.from) : "", "Opening balance", "", "", "", rs(st.opening)], _bold: { 5: true } },
      ...st.rows.map((r) => ({ cells: [dt(r.date), `${label[r.type] || r.type} ${r.number}`, r.details || "", r.charge ? rs(r.charge) : "", r.payment ? rs(r.payment) : "", rs(r.balance)], _bold: { 5: true } }))],
    { total: ["", "Closing balance", "", rs(st.charges), rs(st.payments), rs(st.closing)] });

  if (y + 40 > BOTTOM) { pdf.addPage(); y = 40; }
  pdf.fillColor(MUTED).font("Helvetica").fontSize(8).text(cust ? "Please check and let us know of any difference within 7 days. Kindly arrange payment of the overdue invoices." : "Balance as per our books.", L, y + 6, { width: W });
  pdf.end();
  return done.then((buffer) => ({ buffer, filename: `Statement-${String(c.name).replace(/[^\w]+/g, "-").replace(/-+$/, "")}-${new Date().toISOString().slice(0, 10)}.pdf` }));
}
