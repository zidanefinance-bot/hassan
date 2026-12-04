// Packing sheet for a ration / hamper Job: what goes in one bag and how much in all, the packing material, how many
// bags, by when, where they go, and tick boxes + signatures for the packing team. No rates or stock (it goes to the floor).
import PDFDocument from "pdfkit";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { getSetting, httpError, round2 } from "./books.js";
import * as RA from "./ration.js";
import { lineTotals } from "./jobs.js";

const LOGO = join(import.meta.dirname, "logo.png");
const RED = "#C22A2F", INK = "#1D2433", MUTED = "#6B7587", LINE = "#E2E5EB", SOFT = "#F5F6F8", AMBER = "#FFF6E0";
const q = (n) => Number(n || 0).toLocaleString("en-PK", { maximumFractionDigits: 3 });
const dt = (d) => (d ? new Date(d + "T00:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short", year: "numeric" }) : "");
// 0.5 kg reads better as 500 g on the floor
const amount = (n, unit) => (/^kgs?$/i.test(unit || "") && n > 0 && n < 1 ? `${q(n * 1000)} g` : `${q(n)} ${unit || ""}`.trim());

export function packingSheetPdf(db, jobId) {
  const job = db.prepare("SELECT j.*, c.name AS customer_name FROM jobs j JOIN contacts c ON c.id = j.customer_id WHERE j.id = ?").get(jobId);
  if (!job) throw httpError(404, "Job not found");
  const ration = RA.isRation(job);
  const st = ration ? RA.rationStatus(db, job) : null;
  // a normal Job: each line, what has gone on a DC already and what is left to pack
  const sent = ration ? null : lineTotals(db, job.id, "dc", ["issued", "signed"]);
  const lines = ration ? [] : db.prepare("SELECT ji.*, COALESCE(i.name, ji.description) AS name, i.unit FROM job_items ji LEFT JOIN items i ON i.id = ji.item_id WHERE ji.job_id = ? ORDER BY ji.id").all(job.id)
    .map((l) => { const s = round2(sent(l).qty); return { ...l, sent: s, left: round2(Math.max(0, l.qty - s)) }; });
  const co = getSetting(db, "company") || {};
  const pdf = new PDFDocument({ size: "A4", margin: 36, info: { Title: `Packing sheet ${job.number}`, Author: co.name } });
  const chunks = []; pdf.on("data", (b) => chunks.push(b));
  const done = new Promise((ok) => pdf.on("end", () => ok(Buffer.concat(chunks))));
  const L = 36, W = pdf.page.width - 72, BOTTOM = pdf.page.height - 44;
  let y;

  // header
  if (existsSync(LOGO)) pdf.image(LOGO, L, 30, { width: 110 });
  pdf.fillColor(RED).font("Helvetica-Bold").fontSize(20).text("PACKING SHEET", L, 32, { width: W, align: "right" });
  pdf.fillColor(INK).font("Helvetica-Bold").fontSize(11).text(`${job.number}${job.kit_name ? ` · ${job.kit_name}` : ""}`, L, 56, { width: W, align: "right" });
  pdf.fillColor(MUTED).font("Helvetica").fontSize(9).text(`${job.customer_name}${job.customer_po_number ? ` · PO ${job.customer_po_number}` : ""}\nPrinted ${dt(new Date().toISOString().slice(0, 10))}`, L, 70, { width: W, align: "right" });
  y = 104;

  // the three numbers that matter: bags, by when, left to pack
  const needed = ["NEEDED BY", job.required_date ? dt(job.required_date) : "—", RED, "#FDECEC"];
  const boxes = ration ? [["TOTAL BAGS", q(st.bags), INK, SOFT], needed, ["LEFT TO PACK", q(st.to_pack), INK, AMBER]]
    : [["ITEMS", q(lines.length), INK, SOFT], needed, ["ITEMS LEFT TO PACK", q(lines.filter((l) => l.left > 0.001).length), INK, AMBER]];
  const bw = W / 3;
  boxes.forEach(([label, value, color, bg], i) => {
    const x = L + i * bw;
    pdf.roundedRect(x + 3, y, bw - 6, 50, 6).fillAndStroke(bg, LINE);
    pdf.fillColor(MUTED).font("Helvetica-Bold").fontSize(7.5).text(label, x + 12, y + 8, { width: bw - 24 });
    pdf.fillColor(color).font("Helvetica-Bold").fontSize(i === 1 ? 13 : 20).text(value, x + 12, y + (i === 1 ? 24 : 20), { width: bw - 24 });
  });
  y += 62;
  if (ration && st.packed > 0) { pdf.fillColor(MUTED).font("Helvetica").fontSize(9).text(`Already packed: ${q(st.packed)} bags · sent: ${q(st.delivered)} bags`, L, y); y += 14; }
  if (job.priority === "urgent" || job.priority === "high") { pdf.fillColor(RED).font("Helvetica-Bold").fontSize(10).text(job.priority === "urgent" ? "URGENT ORDER" : "High priority", L, y); y += 15; }

  const table = (title, cols, rows) => {
    if (y + 60 > BOTTOM) { pdf.addPage(); y = 36; }
    pdf.fillColor(INK).font("Helvetica-Bold").fontSize(12).text(title, L, y); y = pdf.y + 5;
    const head = () => { pdf.rect(L, y, W, 18).fill(SOFT); let x = L; pdf.fillColor(MUTED).font("Helvetica-Bold").fontSize(8); for (const [h, w, a] of cols) { pdf.text(h, x + 5, y + 5, { width: w - 10, align: a }); x += w; } y += 20; };
    head();
    rows.forEach((r) => {
      if (y + 22 > BOTTOM) { pdf.addPage(); y = 36; head(); }
      let x = L;
      cols.forEach(([, w, a, box], i) => {
        if (box) pdf.rect(x + w / 2 - 6, y + 3, 12, 12).lineWidth(1).strokeColor(INK).stroke();
        else pdf.fillColor(r.color?.[i] || INK).font(r.bold?.[i] ? "Helvetica-Bold" : "Helvetica").fontSize(10).text(r.cells[i] ?? "", x + 5, y + 4, { width: w - 10, height: 13, align: a, ellipsis: true });
        x += w;
      });
      y += 20; pdf.moveTo(L, y - 1).lineTo(L + W, y - 1).strokeColor(LINE).lineWidth(0.5).stroke();
    });
    y += 10;
  };

  if (!ration) {
    const any = lines.some((l) => l.sent > 0);
    const cols = any ? [["#", 24, "left"], ["Item", W - 24 - 95 - 85 - 95 - 50, "left"], ["Order qty", 95, "right"], ["Sent", 85, "right"], ["To pack", 95, "right"], ["Done", 50, "center", true]]
      : [["#", 24, "left"], ["Item", W - 24 - 130 - 50, "left"], ["Qty to pack", 130, "right"], ["Done", 50, "center", true]];
    table("Items to pack", cols, lines.map((l, i) => any
      ? { cells: [String(i + 1), l.name, amount(l.qty, l.unit), amount(l.sent, l.unit), amount(l.left, l.unit), ""], bold: { 4: true }, color: l.left <= 0.001 ? { 4: MUTED } : null }
      : { cells: [String(i + 1), l.name, amount(l.qty, l.unit), ""], bold: { 2: true } }));
    if (job.delivery_location) { pdf.fillColor(INK).font("Helvetica-Bold").fontSize(11).text("Deliver to", L, y); pdf.font("Helvetica").fontSize(10).text(job.delivery_location, L, pdf.y + 2, { width: W }); y = pdf.y + 12; }
  }
  // 1. one bag
  if (ration) {
  const n = st.bags;
  const cols = [["#", 24, "left"], ["Item", W - 24 - 110 - 130 - 50, "left"], ["Per bag", 110, "right"], [`Total (${q(n)} bags)`, 130, "right"], ["Done", 50, "center", true]];
  table("What goes in one bag", cols,
    st.contents.map((c, i) => ({ cells: [String(i + 1), c.name, amount(c.per_bag, c.unit), amount(round2(c.per_bag * n), c.unit), ""], bold: { 2: true, 3: true } })));

  // 2. packing material
  if (st.materials.length) table("Packing material", cols,
    st.materials.map((m, i) => ({ cells: [String(i + 1), m.name, amount(m.per_bag, m.unit), amount(m.qty, m.unit), ""], bold: { 2: true, 3: true } })));

  // 3. where they go
  if (st.points.length) table("Delivery points", [["Point", 150, "left"], ["Address / contact", W - 150 - 70 - 70, "left"], ["Bags", 70, "right"], ["Sent", 70, "right"]],
    st.points.map((p) => ({ cells: [p.name, [p.address, [p.contact, p.phone].filter(Boolean).join(" · ")].filter(Boolean).join(" · "), p.bags ? q(p.bags) : "", q(p.sent)], bold: { 0: true, 2: true } })));
  else if (job.delivery_location) { pdf.fillColor(INK).font("Helvetica-Bold").fontSize(11).text("Deliver to", L, y); pdf.font("Helvetica").fontSize(10).text(job.delivery_location, L, pdf.y + 2, { width: W }); y = pdf.y + 12; }
  }

  // 4. instructions
  if (job.instructions) {
    if (y + 50 > BOTTOM) { pdf.addPage(); y = 36; }
    pdf.font("Helvetica").fontSize(10); pdf.roundedRect(L, y, W, 26 + pdf.heightOfString(job.instructions, { width: W - 20 }), 6).fillAndStroke(AMBER, LINE);
    pdf.fillColor(INK).font("Helvetica-Bold").fontSize(9).text("INSTRUCTIONS", L + 10, y + 6);
    pdf.font("Helvetica").fontSize(10).text(job.instructions, L + 10, pdf.y + 2, { width: W - 20 });
    y = pdf.y + 16;
  }

  // 5. sign-off
  if (y + 70 > BOTTOM) { pdf.addPage(); y = 36; }
  y += 6;
  const third = W / 3;
  [["Packed by", "Name / sign"], ["Checked by", "Name / sign"], ration ? ["Bags packed", "Count / date"] : ["Cartons packed", "Count / date"]].forEach(([t, s], i) => {
    const x = L + i * third;
    pdf.moveTo(x + 6, y + 34).lineTo(x + third - 12, y + 34).strokeColor(INK).lineWidth(0.8).stroke();
    pdf.fillColor(INK).font("Helvetica-Bold").fontSize(9).text(t, x + 6, y + 38);
    pdf.fillColor(MUTED).font("Helvetica").fontSize(8).text(s, x + 6, y + 50);
  });
  pdf.end();
  return done.then((buffer) => ({ buffer, filename: `Packing-sheet-${job.number}.pdf` }));
}
