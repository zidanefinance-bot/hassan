// Goods receiving slip for a purchase order: what the store should expect from the supplier, to tick off at the gate.
// Quantities only: no rates, amounts, customers or Jobs (it goes to the store team). Lines split per Job inside Books
// print once per item, as on the supplier's PO.
import PDFDocument from "pdfkit";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { getSetting, httpError } from "./books.js";
import { mergePrintLines } from "./pdf.js";

const LOGO = join(import.meta.dirname, "logo.png");
const RED = "#C22A2F", INK = "#1D2433", MUTED = "#6B7587", LINE = "#E2E5EB", SOFT = "#F5F6F8";
const q = (n) => Number(n || 0).toLocaleString("en-PK", { maximumFractionDigits: 3 });
const dt = (d) => (d ? new Date(d + "T00:00:00").toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "");

export function receivingSlipLines(db, docId) {
  const lines = db.prepare("SELECT l.*, i.name AS item_name, i.unit FROM document_lines l LEFT JOIN items i ON i.id = l.item_id WHERE document_id = ? ORDER BY l.id").all(docId);
  // one row per item: the rate does not matter to the store, so lines of the same item at two rates still read as one
  return mergePrintLines(lines.map((l) => ({ ...l, rate: 0, amount: 0, tax_rate: 0, discount_pct: 0 })))
    .map((l) => ({ name: l.item_name || l.description || "", note: l.item_name && l.description && l.description !== l.item_name ? l.description : null, qty: l.qty, unit: l.unit || "" }));
}

export function receivingSlipPdf(db, docId) {
  const d = db.prepare("SELECT * FROM documents WHERE id = ?").get(docId);
  if (!d || d.kind !== "po") throw httpError(400, "A receiving slip is made from a purchase order");
  const c = db.prepare("SELECT name, phone FROM contacts WHERE id = ?").get(d.contact_id) || {};
  const lines = receivingSlipLines(db, d.id);
  const co = getSetting(db, "company") || {};
  const pdf = new PDFDocument({ size: "A4", margin: 36, info: { Title: `Receiving slip ${d.number}`, Author: co.name } });
  const chunks = []; pdf.on("data", (b) => chunks.push(b));
  const done = new Promise((ok) => pdf.on("end", () => ok(Buffer.concat(chunks))));
  const L = 36, W = pdf.page.width - 72, BOTTOM = pdf.page.height - 44;

  // header
  if (existsSync(LOGO)) pdf.image(LOGO, L, 30, { width: 110 });
  pdf.fillColor(RED).font("Helvetica-Bold").fontSize(18).text("GOODS RECEIVING SLIP", L, 32, { width: W, align: "right" });
  pdf.fillColor(INK).font("Helvetica-Bold").fontSize(11).text(d.number, L, 56, { width: W, align: "right" });
  pdf.fillColor(MUTED).font("Helvetica").fontSize(9).text(`Printed ${dt(new Date().toISOString().slice(0, 10))}`, L, 71, { width: W, align: "right" });
  let y = 104;

  // supplier, PO date, expected delivery
  const boxes = [["SUPPLIER", c.name || "—", c.phone || ""], ["PO DATE", dt(d.date), ""], ["EXPECTED DELIVERY", d.due_date ? dt(d.due_date) : "Not set", ""]];
  const bw = W / 3;
  boxes.forEach(([label, value, sub], i) => {
    const x = L + i * bw;
    pdf.roundedRect(x + 3, y, bw - 6, 52, 6).fillAndStroke(SOFT, LINE);
    pdf.fillColor(MUTED).font("Helvetica-Bold").fontSize(7.5).text(label, x + 12, y + 8, { width: bw - 24 });
    pdf.fillColor(INK).font("Helvetica-Bold").fontSize(12).text(value, x + 12, y + 21, { width: bw - 24, height: 15, ellipsis: true });
    if (sub) pdf.fillColor(MUTED).font("Helvetica").fontSize(8.5).text(sub, x + 12, y + 37, { width: bw - 24 });
  });
  y += 66;

  // items: ordered qty, then blanks for the store
  const cols = [["#", 26, "left"], ["Item", W - 26 - 100 - 100 - 110, "left"], ["Ordered", 100, "right"], ["Received", 100, "center"], ["Remarks", 110, "left"]];
  const head = () => { pdf.rect(L, y, W, 20).fill(SOFT); let x = L; pdf.fillColor(MUTED).font("Helvetica-Bold").fontSize(8); for (const [h, w, a] of cols) { pdf.text(h.toUpperCase(), x + 6, y + 6, { width: w - 12, align: a }); x += w; } y += 22; };
  head();
  lines.forEach((l, i) => {
    pdf.font("Helvetica").fontSize(10);
    const label = l.note ? `${l.name}\n${l.note}` : l.name;
    const h = Math.max(24, pdf.heightOfString(label, { width: cols[1][1] - 12 }) + 10);
    if (y + h > BOTTOM - 90) { pdf.addPage(); y = 36; head(); }
    let x = L;
    pdf.fillColor(MUTED).text(String(i + 1), x + 6, y + 6, { width: cols[0][1] - 12 }); x += cols[0][1];
    pdf.fillColor(INK).text(label, x + 6, y + 6, { width: cols[1][1] - 12 }); x += cols[1][1];
    pdf.font("Helvetica-Bold").text(`${q(l.qty)} ${l.unit}`.trim(), x + 6, y + 6, { width: cols[2][1] - 12, align: "right" }); x += cols[2][1];
    // a box to write the received quantity in
    pdf.roundedRect(x + 12, y + 3, cols[3][1] - 24, h - 7, 3).lineWidth(0.8).strokeColor(MUTED).stroke();
    y += h; pdf.moveTo(L, y).lineTo(L + W, y).strokeColor(LINE).lineWidth(0.5).stroke();
  });
  y += 8;
  pdf.fillColor(MUTED).font("Helvetica").fontSize(8.5).text(`${lines.length} item${lines.length === 1 ? "" : "s"}. Count each item on arrival and write the quantity received. Note any short, extra or damaged goods under Remarks.`, L, y, { width: W });
  y = pdf.y + 14;

  // sign-off
  if (y + 70 > BOTTOM) { pdf.addPage(); y = 36; }
  const third = W / 3;
  [["Received by", "Name / sign"], ["Checked by", "Name / sign"], ["Date & time", "Supplier's bill / DC no."]].forEach(([t, s], i) => {
    const x = L + i * third;
    pdf.moveTo(x + 6, y + 34).lineTo(x + third - 12, y + 34).strokeColor(INK).lineWidth(0.8).stroke();
    pdf.fillColor(INK).font("Helvetica-Bold").fontSize(9).text(t, x + 6, y + 38);
    pdf.fillColor(MUTED).font("Helvetica").fontSize(8).text(s, x + 6, y + 50);
  });
  pdf.end();
  return done.then((buffer) => ({ buffer, filename: `Receiving-slip-${d.number}.pdf` }));
}
