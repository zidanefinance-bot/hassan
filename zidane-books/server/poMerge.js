// An invoice printed together with the customer's PO: the invoice PDF first, then every file labelled "Customer PO"
// on the invoice itself, its Job or the Job's quote (PDF pages as they are, photos fitted on A4 pages).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

export function customerPoFiles(db, doc) {
  if (!doc || doc.kind !== "invoice") return [];
  const job = doc.job_id ? db.prepare("SELECT id, quote_id FROM jobs WHERE id = ?").get(doc.job_id) : null;
  const docIds = [doc.id, job?.quote_id].filter(Boolean);
  return db.prepare(`SELECT * FROM attachments WHERE label = 'Customer PO' AND (
      (entity = 'document' AND entity_id IN (${docIds.map(() => "?").join(",")})) OR (entity = 'job' AND entity_id = ?)
    ) ORDER BY created_at, id`).all(...docIds, job?.id ?? 0)
    // the same file attached in two places (Job and quote) goes in once
    .filter((a, i, all) => all.findIndex((b) => b.path === a.path) === i);
}

const A4 = [595.28, 841.89];

export async function invoiceWithPo(db, uploadDir, doc, invoiceBuffer) {
  const out = await PDFDocument.load(invoiceBuffer);
  const font = await out.embedFont(StandardFonts.Helvetica);
  const note = (text) => {
    const page = out.addPage(A4);
    page.drawText(text, { x: 48, y: A4[1] - 80, size: 11, font, color: rgb(0.3, 0.33, 0.4), maxWidth: A4[0] - 96, lineHeight: 15 });
  };
  for (const a of customerPoFiles(db, doc)) {
    try {
      const bytes = readFileSync(join(uploadDir, a.path));
      if (a.mime === "application/pdf") {
        const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
        for (const p of await out.copyPages(src, src.getPageIndices())) out.addPage(p);
      } else if (a.mime === "image/jpeg" || a.mime === "image/png") {
        const img = a.mime === "image/png" ? await out.embedPng(bytes) : await out.embedJpg(bytes);
        const page = out.addPage(A4);
        const m = 28, s = Math.min((A4[0] - 2 * m) / img.width, (A4[1] - 2 * m) / img.height);
        const w = img.width * s, h = img.height * s;
        page.drawImage(img, { x: (A4[0] - w) / 2, y: (A4[1] - h) / 2, width: w, height: h });
      } else {
        note(`Customer PO file "${a.filename}" (${a.mime}) can't be placed in a PDF. Open it from the attachments to print it.`);
      }
    } catch {
      note(`Customer PO file "${a.filename}" could not be read. Open it from the attachments to print it.`);
    }
  }
  return Buffer.from(await out.save());
}
