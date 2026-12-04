// Packing sheet for a ration / hamper Job: what goes in one bag and how much in all, the packing material, how many
// bags, by when, where they go, and tick boxes + signatures for the packing team. No rates (it goes to the floor).
import PDFDocument from "pdfkit";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { getSetting, httpError, round2 } from "./books.js";
import * as RA from "./ration.js";

const LOGO = join(import.meta.dirname, "logo.png");
const RED = "#C22A2F", INK = "#1D2433", MUTED = "#6B7587", LINE = "#E2E5EB", SOFT = "#F5F6F8", AMBER = "#FFF6E0";
const q = (n) => Number(n || 0).toLocaleString("en-PK", { maximumFractionDigits: 3 });
const dt = (d) => (d ? new Date(d + "T00:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short", year: "numeric" }) : "");
// 0.5 kg reads better as 500 g on the floor
const amount = (n, unit) => (/^kgs?$/i.test(unit || "") && n > 0 && n < 1 ? `${q(n * 1000)} g` : `${q(n)} ${unit || ""}`.trim());

export function packingSheetPdf(db, jobId) {
  const job = db.prepare("SELECT j.*, c.name AS customer_name FROM jobs j JOIN contacts c ON c.id = j.customer_id WHERE j.id = ?").get(jobId);
  if (!job) throw httpError(404, "Job not found");
  if (!RA.isRation(job)) throw httpError(400, "A packing sheet is for ration / hamper Jobs (bags)");
  const st = RA.rationStatus(db, job);
  const stock = (id) => (id ? db.prepare("SELECT stock_qty, track_stock FROM items WHERE id = ?").get(id) : null);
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
  const boxes = [["TOTAL BAGS", q(st.bags), INK, SOFT], ["MAAL CHAHIYE (NEEDED BY)", job.required_date ? dt(job.required_date) : "—", RED, "#FDECEC"], ["PACK KARNE BAQI (TO PACK)", q(st.to_pack), INK, AMBER]];
  const bw = W / 3;
  boxes.forEach(([label, value, color, bg], i) => {
    const x = L + i * bw;
    pdf.roundedRect(x + 3, y, bw - 6, 50, 6).fillAndStroke(bg, LINE);
    pdf.fillColor(MUTED).font("Helvetica-Bold").fontSize(7.5).text(label, x + 12, y + 8, { width: bw - 24 });
    pdf.fillColor(color).font("Helvetica-Bold").fontSize(i === 1 ? 13 : 20).text(value, x + 12, y + (i === 1 ? 24 : 20), { width: bw - 24 });
  });
  y += 62;
  if (st.packed > 0) { pdf.fillColor(MUTED).font("Helvetica").fontSize(9).text(`Already packed: ${q(st.packed)} bags · sent: ${q(st.delivered)} bags`, L, y); y += 14; }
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

  // 1. one bag
  const n = st.bags;
  table(`Ek bag mein kya jayega (one bag)`, [["#", 24, "left"], ["Item", W - 24 - 95 - 110 - 95 - 40, "left"], ["Ek bag mein", 95, "right"], [`Kul (${q(n)} bags)`, 110, "right"], ["Stock mein", 95, "right"], ["Done", 40, "center", true]],
    st.contents.map((c, i) => {
      const s = stock(c.item_id), short = s?.track_stock && s.stock_qty < c.qty - 0.001;
      return { cells: [String(i + 1), c.name, amount(c.per_bag, c.unit), amount(round2(c.per_bag * n), c.unit), s?.track_stock ? amount(s.stock_qty, c.unit) : "", ""], bold: { 2: true, 3: true }, color: short ? { 4: RED } : null };
    }));

  if (st.contents.some((c) => { const s = stock(c.item_id); return s?.track_stock && s.stock_qty < c.qty - 0.001; })) {
    pdf.fillColor(RED).font("Helvetica").fontSize(8.5).text("Laal stock = itna maal store mein nahi hai, pehle mangwana hoga.", L, y - 6); y = pdf.y + 8;
  }
  // 2. packing material
  if (st.materials.length) table("Packing material", [["#", 24, "left"], ["Item", W - 24 - 95 - 110 - 95 - 40, "left"], ["Ek bag mein", 95, "right"], [`Kul (${q(n)} bags)`, 110, "right"], ["Stock mein", 95, "right"], ["Done", 40, "center", true]],
    st.materials.map((m, i) => { const s = stock(m.item_id); return { cells: [String(i + 1), m.name, amount(m.per_bag, m.unit), amount(m.qty, m.unit), s?.track_stock ? amount(s.stock_qty, m.unit) : "", ""], bold: { 2: true, 3: true } }; }));

  // 3. where they go
  if (st.points.length) table("Kahan bhejna hai (delivery points)", [["Point", 150, "left"], ["Address / contact", W - 150 - 70 - 70, "left"], ["Bags", 70, "right"], ["Bheje", 70, "right"]],
    st.points.map((p) => ({ cells: [p.name, [p.address, [p.contact, p.phone].filter(Boolean).join(" · ")].filter(Boolean).join(" · "), p.bags ? q(p.bags) : "", q(p.sent)], bold: { 0: true, 2: true } })));
  else if (job.delivery_location) { pdf.fillColor(INK).font("Helvetica-Bold").fontSize(11).text("Kahan bhejna hai", L, y); pdf.font("Helvetica").fontSize(10).text(job.delivery_location, L, pdf.y + 2, { width: W }); y = pdf.y + 12; }

  // 4. instructions
  if (job.instructions) {
    if (y + 50 > BOTTOM) { pdf.addPage(); y = 36; }
    pdf.font("Helvetica").fontSize(10); pdf.roundedRect(L, y, W, 26 + pdf.heightOfString(job.instructions, { width: W - 20 }), 6).fillAndStroke(AMBER, LINE);
    pdf.fillColor(INK).font("Helvetica-Bold").fontSize(9).text("HIDAYAT (INSTRUCTIONS)", L + 10, y + 6);
    pdf.font("Helvetica").fontSize(10).text(job.instructions, L + 10, pdf.y + 2, { width: W - 20 });
    y = pdf.y + 16;
  }

  // 5. sign-off
  if (y + 70 > BOTTOM) { pdf.addPage(); y = 36; }
  y += 6;
  const third = W / 3;
  [["Packed by", "Naam / sign"], ["Checked by", "Naam / sign"], ["Bags packed", "Ginti / date"]].forEach(([t, s], i) => {
    const x = L + i * third;
    pdf.moveTo(x + 6, y + 34).lineTo(x + third - 12, y + 34).strokeColor(INK).lineWidth(0.8).stroke();
    pdf.fillColor(INK).font("Helvetica-Bold").fontSize(9).text(t, x + 6, y + 38);
    pdf.fillColor(MUTED).font("Helvetica").fontSize(8).text(s, x + 6, y + 50);
  });
  pdf.end();
  return done.then((buffer) => ({ buffer, filename: `Packing-sheet-${job.number}.pdf` }));
}
