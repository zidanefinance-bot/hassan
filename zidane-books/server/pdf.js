// Printable PDF of a document (invoice, delivery challan, quote, purchase order...) for emailing.
// Delivery challans carry quantities only, no rates, with a receiving signature box.
import PDFDocument from "pdfkit";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { companyProfile, getSetting } from "./books.js";
import { bagView } from "./ration.js";
import { linkedNumbers } from "./jobs.js";

const TITLE = { quote: "QUOTATION", invoice: "INVOICE", dc: "DELIVERY CHALLAN", po: "PURCHASE ORDER", bill: "SUPPLIER BILL", credit_note: "CREDIT NOTE", vendor_credit: "VENDOR CREDIT" };
const LOGO = join(import.meta.dirname, "logo.png");
const LOGO_W = 1000, LOGO_H = 392; // server/logo.png size in pixels
const RED = "#C22A2F", INK = "#1D2433", MUTED = "#6B7587", LINE = "#E2E5EB";
// another company's letterhead: its logo (uploaded in Settings, PNG/JPEG) or its name, in its own colour
export function companyLogo(co) {
  const m = /^data:image\/(png|jpe?g);base64,(.+)$/i.exec(co?.logo || "");
  return m ? Buffer.from(m[2], "base64") : null;
}
export const companyColor = (co) => (co?.key && co.key !== "zidane" ? (/^#[0-9a-f]{6}$/i.test(co.color || "") ? co.color : "#007A3F") : RED);
const rs = (n) => `Rs ${Number(n || 0).toLocaleString("en-PK", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const qty = (n) => Number(n || 0).toLocaleString("en-PK", { maximumFractionDigits: 2 });
const date = (d) => (d ? new Date(d + "T00:00:00").toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "");

export const COMPUTER_NOTE = "This is a computer-generated document and does not require a signature.";

// A purchase order split per Job inside Books (same item, same rate, one line per Job) prints as one line to the
// supplier: quantities and amounts add up, the first line's place in the order is kept. The lines in Books stay as they are.
export function mergePrintLines(lines) {
  const out = [], at = new Map();
  for (const l of lines) {
    const key = [l.item_id ?? "", l.item_id ? "" : String(l.description || "").trim().toLowerCase(), l.item_id ? String(l.description || "") : "", Number(l.rate), Number(l.tax_rate || 0), Number(l.discount_pct || 0)].join("|");
    const m = at.get(key);
    if (m) { m.qty = Math.round((Number(m.qty) + Number(l.qty)) * 1e4) / 1e4; m.amount = Math.round((Number(m.amount) + Number(l.amount)) * 100) / 100; }
    else { const c = { ...l }; at.set(key, c); out.push(c); }
  }
  return out;
}

export function documentPdf(db, docId) {
  const d = db.prepare("SELECT * FROM documents WHERE id = ?").get(docId);
  const c = db.prepare("SELECT * FROM contacts WHERE id = ?").get(d.contact_id);
  const job = d.job_id ? db.prepare("SELECT number, customer_po_number, delivery_location FROM jobs WHERE id = ?").get(d.job_id) : null;
  const allLines = db.prepare("SELECT l.*, i.name AS item_name, i.unit FROM document_lines l LEFT JOIN items i ON i.id = l.item_id WHERE document_id = ? ORDER BY l.id").all(docId);
  const lines = d.kind === "po" ? mergePrintLines(allLines) : allLines;
  const co = companyProfile(db, d.company);
  const ACCENT = companyColor(co), coLogo = co.key === "zidane" ? null : companyLogo(co);
  const isDc = d.kind === "dc";
  const supplierSide = ["po", "bill", "vendor_credit"].includes(d.kind);
  // the thank-you line is for customers' quotes / invoices / credit notes, not DCs or our supplier paperwork
  const footer = ["quote", "invoice", "credit_note"].includes(d.kind) ? getSetting(db, "invoiceFooter") || "" : "";
  // the customer's DCs and invoices of the same Job are named on each other
  const linked = linkedNumbers(db, d);
  // a supplier never sees which customer's PO the goods are for
  const ref = supplierSide ? d.reference : job?.customer_po_number || d.reference;

  const pdf = new PDFDocument({ size: "A4", margin: 48, info: { Title: `${TITLE[d.kind]} ${d.number}`, Author: co.name } });
  const chunks = [];
  pdf.on("data", (b) => chunks.push(b));
  const done = new Promise((ok) => pdf.on("end", () => ok(Buffer.concat(chunks))));
  const W = pdf.page.width - 96, L = 48;

  // header: company left, document title right
  // the logo already carries the company name; without the file the name is printed instead
  if (co.key === "zidane" && existsSync(LOGO)) { pdf.image(LOGO, L, 44, { width: 150 }); pdf.y = 44 + 150 * (LOGO_H / LOGO_W) + 2; }
  else if (coLogo) { try { pdf.image(coLogo, L, 40, { fit: [190, 72] }); pdf.y = 40 + 76; } catch { pdf.fillColor(ACCENT).font("Helvetica-Bold").fontSize(20).text(co.name, L, 48, { width: W * 0.6 }); } }
  else pdf.fillColor(ACCENT).font("Helvetica-Bold").fontSize(20).text(co.name || "Zidane Corporation", L, 48, { width: W * 0.6 });
  pdf.fillColor(MUTED).font("Helvetica").fontSize(9).text([co.address, co.phone, co.email, co.website, co.ntn && `NTN ${co.ntn}`, co.strn && `STRN ${co.strn}`].filter(Boolean).join("\n"), L, pdf.y + 4, { width: W * 0.6 });
  const headBottom = pdf.y;
  pdf.fillColor(ACCENT).font("Helvetica-Bold").fontSize(18).text(TITLE[d.kind], L, 48, { width: W, align: "right" });
  pdf.fillColor(INK).font("Helvetica-Bold").fontSize(11).text(d.number, { width: W, align: "right" });
  pdf.font("Helvetica").fontSize(9).fillColor(MUTED).text([`Date: ${date(d.date)}`, !isDc && (d.kind === "invoice" && !d.submitted_date && d.credit_days != null ? `Payment: ${d.credit_days ? `${d.credit_days} days from receipt` : "on receipt"}` : d.due_date && `Due: ${date(d.due_date)}`), job && !supplierSide && `Job: ${job.number}`, ref && `${!supplierSide && job?.customer_po_number ? "Customer PO" : "Ref"}: ${ref}`, linked.length && `${isDc ? "Invoice" : "DC"}: ${linked.join(", ")}`].filter(Boolean).join("\n"), { width: W, align: "right" });
  let y = Math.max(headBottom, pdf.y) + 18;

  // bill to / deliver to
  pdf.fillColor(MUTED).fontSize(8).text(d.kind === "po" || d.kind === "bill" || d.kind === "vendor_credit" ? "SUPPLIER" : isDc ? "DELIVER TO" : "BILL TO", L, y);
  pdf.fillColor(INK).font("Helvetica-Bold").fontSize(11).text(c.name, L, pdf.y + 2);
  // a DC goes to the Job's delivery location (store / plant), when it has one
  const at = isDc ? d.deliver_to || job?.delivery_location : null; // a DC for one of several delivery points prints that point
  pdf.font("Helvetica").fontSize(9).fillColor(MUTED).text([at ? `At: ${at}` : null, c.company, at ? null : c.address, [c.phone, !isDc && c.email].filter(Boolean).join("  ·  "), [c.ntn && `NTN ${c.ntn}`, !isDc && c.strn && `STRN ${c.strn}`].filter(Boolean).join("  ·  ")].filter(Boolean).join("\n"));
  y = pdf.y + 16;
  // a purchase order says where to deliver, who receives it and what to bring (Settings → PO delivery note)
  const poNote = d.kind === "po" ? String(getSetting(db, "poDeliveryNote") || "").trim() : "";
  if (poNote) {
    const h = pdf.font("Helvetica").fontSize(9).heightOfString(poNote, { width: W - 16 });
    pdf.rect(L, y - 4, W, h + 24).fill("#F3F4F7");
    pdf.fillColor(MUTED).fontSize(8).text("DELIVERY INSTRUCTIONS", L + 8, y);
    pdf.fillColor(INK).font("Helvetica").fontSize(9).text(poNote, L + 8, pdf.y + 2, { width: W - 16 });
    y = pdf.y + 18;
  }

  // lines
  const cols = isDc ? [["#", 24, "left"], ["Item", W - 24 - 140, "left"], ["Quantity", 140, "right"]]
    : [["#", 24, "left"], ["Item", W - 24 - 60 - 80 - 50 - 90, "left"], ["Qty", 60, "right"], ["Rate", 80, "right"], ["Tax", 50, "right"], ["Amount", 90, "right"]];
  const row = (vals, bold) => {
    let x = L;
    const h = Math.max(...vals.map((v, i) => pdf.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(9).heightOfString(String(v), { width: cols[i][1] - 6 })));
    if (y + h > pdf.page.height - 120) { pdf.addPage(); y = 48; }
    vals.forEach((v, i) => { pdf.fillColor(bold ? MUTED : INK).text(String(v), x + 3, y, { width: cols[i][1] - 6, align: cols[i][2] }); x += cols[i][1]; });
    y += h + 8;
    pdf.moveTo(L, y - 4).lineTo(L + W, y - 4).strokeColor(LINE).lineWidth(0.5).stroke();
  };
  pdf.rect(L, y - 4, W, 18).fill("#F3F4F7");
  row(cols.map((c) => c[0].toUpperCase()), true);
  const itemName = (l) => {
    const name = l.item_name || l.description || "";
    return l.item_name && l.description && l.description !== l.item_name ? `${name}\n${l.description}` : name;
  };
  // a ration order: one line for the bags, then what one bag holds (with each item's rate on quotes and invoices)
  const bag = bagView(d, lines);
  if (bag) {
    const taxes = [...new Set(lines.map((l) => l.tax_rate))];
    row(isDc ? [1, bag.kit_name, `${qty(bag.bags)} bags`] : [1, bag.kit_name, `${qty(bag.bags)} bags`, rs(bag.rate_per_bag), taxes.length === 1 ? `${qty(taxes[0])}%` : "see below", rs(bag.amount)]);
    y += 8;
    if (bag.show_contents) {
    const rates = !isDc && bag.item_rates; // "bags_total": the customer sees what's in a bag, not each item's price
    pdf.font("Helvetica-Bold").fontSize(9).fillColor(INK).text(rates ? "Each bag contains (rate per bag)" : "Each bag contains", L, y);
    y = pdf.y + 4;
    const sub = isDc ? [["Item", W - 260, "left"], ["Per bag", 120, "right"], ["Total", 140, "right"]] : rates ? [["Item", W - 300, "left"], ["Per bag", 90, "right"], ["Rate", 100, "right"], ["Amount / bag", 110, "right"]] : [["Item", W - 140, "left"], ["Per bag", 140, "right"]];
    const subRow = (vals, bold) => {
      let x = L;
      const h = Math.max(...vals.map((v, i) => pdf.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(8.5).heightOfString(String(v), { width: sub[i][1] - 6 })));
      if (y + h > pdf.page.height - 120) { pdf.addPage(); y = 48; }
      vals.forEach((v, i) => { pdf.fillColor(bold ? MUTED : INK).text(String(v), x + 3, y, { width: sub[i][1] - 6, align: sub[i][2] }); x += sub[i][1]; });
      y += h + 5;
    };
    subRow(sub.map((c) => c[0].toUpperCase()), true);
    for (const l of bag.contents) subRow(isDc ? [itemName(l), `${qty(l.per_bag)} ${l.unit || ""}`, `${qty(l.qty)} ${l.unit || ""}`] : rates ? [itemName(l), `${qty(l.per_bag)} ${l.unit || ""}`, rs(l.rate), rs(l.amount_per_bag)] : [itemName(l), `${qty(l.per_bag)} ${l.unit || ""}`]);
    if (rates) subRow(["One bag", "", "", rs(bag.rate_per_bag)], true);
    else if (!isDc) subRow([`Rate per bag: ${rs(bag.rate_per_bag)}`, ""], true);
    pdf.moveTo(L, y).lineTo(L + W, y).strokeColor(LINE).lineWidth(0.5).stroke();
    y += 4;
    } // "bag_only": just the bags line, nothing about what's inside
  } else {
    lines.forEach((l, i) => {
      const label = itemName(l);
      row(isDc ? [i + 1, label, `${qty(l.qty)} ${l.unit || ""}`] : [i + 1, label, `${qty(l.qty)} ${l.unit || ""}`, rs(l.rate), `${qty(l.tax_rate)}%`, rs(l.amount)]);
    });
  }

  if (!isDc) {
    y += 6;
    const tot = [["Subtotal", d.subtotal], d.discount_total > 0 && ["Discount", -d.discount_total], d.doc_discount > 0 && ["Discount", -d.doc_discount], ["Tax", d.tax_total], d.charges ? [d.charges_label || "Charges", d.charges] : null, d.adjustment ? ["Adjustment", d.adjustment] : null].filter(Boolean);
    for (const [k, v] of tot) { pdf.font("Helvetica").fontSize(9).fillColor(MUTED).text(k, L + W - 230, y, { width: 120 }); pdf.fillColor(INK).text(rs(v), L + W - 110, y, { width: 110, align: "right" }); y += 15; }
    pdf.moveTo(L + W - 230, y).lineTo(L + W, y).strokeColor(INK).lineWidth(0.8).stroke(); y += 6;
    pdf.font("Helvetica-Bold").fontSize(12).fillColor(INK).text("Total", L + W - 230, y, { width: 120 }).text(rs(d.total), L + W - 130, y, { width: 130, align: "right" });
    y += 24;
  }
  if (d.notes) { pdf.font("Helvetica-Bold").fontSize(9).fillColor(INK).text("Notes", L, y); pdf.font("Helvetica").fillColor(MUTED).text(d.notes, L, pdf.y + 2, { width: W }); y = pdf.y + 10; }
  if (d.terms) { pdf.font("Helvetica-Bold").fontSize(9).fillColor(INK).text("Terms", L, y); pdf.font("Helvetica").fillColor(MUTED).text(d.terms, L, pdf.y + 2, { width: W }); y = pdf.y + 10; }

  if (isDc) {
    y = Math.max(y + 30, pdf.page.height - 200);
    pdf.font("Helvetica").fontSize(9).fillColor(MUTED).text("Received the above goods in good condition.", L, y);
    y += 40;
    for (const [i, t] of ["Receiver's name & signature", "Stamp", "Date"].entries()) {
      const x = L + i * (W / 3);
      pdf.moveTo(x, y).lineTo(x + W / 3 - 20, y).strokeColor(INK).lineWidth(0.6).stroke();
      pdf.fontSize(8).fillColor(MUTED).text(t, x, y + 4);
    }
    if (d.signed_by_name) pdf.fontSize(9).fillColor(INK).text(`Signed by ${d.signed_by_name}${d.signed_at ? ` on ${date(String(d.signed_at).slice(0, 10))}` : ""}`, L, y - 18);
  }
  // every invoice: no signature needed (on the last page, above the footer; a new page if the content reaches it)
  if (d.kind === "invoice") {
    if (pdf.y > pdf.page.height - 110) pdf.addPage();
    pdf.font("Helvetica-Oblique").fontSize(8.5).fillColor(INK).text(COMPUTER_NOTE, L, pdf.page.height - 86, { width: W, align: "center" });
  }
  if (footer) pdf.font("Helvetica").fontSize(8).fillColor(MUTED).text(footer, L, pdf.page.height - 70, { width: W, align: "center" });
  pdf.end();
  return done.then((buf) => ({ buffer: buf, filename: `${d.number}.pdf` }));
}
