// One-off clean-ups of the live data, asked for by the director (Dec 2026). Each runs once (a settings flag), and only
// when the exact items are there under the exact names, so it never touches any other database.
import { getSetting, log, setSetting } from "./books.js";
import { tx } from "./db.js";
import { mergeItems, setPack } from "./packs.js";

const item = (db, id, name) => {
  const i = db.prepare("SELECT * FROM items WHERE id = ?").get(id);
  return i && i.active && i.name.trim().toLowerCase() === name.toLowerCase() ? i : null;
};

export function runDataFixes(db, logger = console) {
  const done = getSetting(db, "dataFixes") || {};
  const director = db.prepare("SELECT id FROM users WHERE role = 'director' AND active = 1 ORDER BY id LIMIT 1").get()?.id ?? null;

  // Sugar: one bulk item in kg; the 2 kg pack is 2 kg of it (packs made from the loose sugar no longer leave it minus)
  if (!done.sugar2026) {
    const sugar = item(db, 62, "Sugar 1KG"), pack = item(db, 122, "SUGAR 2 KGS PACK."), dup = item(db, 279, "Sugar 2kg Pack");
    if (sugar && pack) {
      try {
        tx(db, () => {
          db.prepare("UPDATE items SET name = 'Sugar' WHERE id = ?").run(sugar.id);
          log(db, director, "renamed", "item", sugar.id, "Sugar 1KG → Sugar (kg)");
          if (dup) mergeItems(db, director, dup.id, pack.id, 1);
          db.prepare("UPDATE items SET name = 'Sugar 2kg pack', unit = 'pack' WHERE id = ?").run(pack.id);
          setPack(db, director, pack.id, { pack_of: sugar.id, pack_size: 2 });
        });
        logger.log("Data fix: sugar items cleaned up");
      } catch (e) { logger.error("Data fix (sugar) failed:", e.message); }
    }
    done.sugar2026 = true;
  }

  // the same daal under two names
  if (!done.daals2026) {
    const pairs = [[74, "Daal Chana", 56, "Dal Chana", "Daal Chana"], [263, "Daal Monge", 57, "Daal Moong", null], [73, "Daal Masroor", 58, "Daal Masoor", null]];
    for (const [fromId, fromName, intoId, intoName, rename] of pairs) {
      const from = item(db, fromId, fromName), into = item(db, intoId, intoName);
      if (!from || !into) continue;
      try {
        tx(db, () => {
          mergeItems(db, director, from.id, into.id, 1);
          if (rename) db.prepare("UPDATE items SET name = ? WHERE id = ?").run(rename, into.id);
        });
        logger.log(`Data fix: ${fromName} merged into ${rename || intoName}`);
      } catch (e) { logger.error(`Data fix (${fromName}) failed:`, e.message); }
    }
    done.daals2026 = true;
  }
  // Atta: the customer orders "Super Fine Atta 15kg" but we buy 10kg bags, 5kg bags or 50kg sacks (repacked). One bulk
  // item in kg; the 15kg, 10kg, 5kg and 50kg items are packs of it, so any of them counts toward a 15kg Job line.
  if (!done.atta2026) {
    const a15 = item(db, 67, "Super Fine Atta 15kg"), dup = item(db, 70, "Super Fine Aata 15Kg");
    if (a15) {
      try {
        tx(db, () => {
          const find = (name) => db.prepare("SELECT * FROM items WHERE active = 1 AND lower(trim(name)) = lower(?)").get(name);
          const make = (name, unit, rate) => find(name)?.id ?? Number(db.prepare("INSERT INTO items (name, unit, category, purchase_rate, sale_rate, tax_rate, track_stock) VALUES (?, ?, ?, ?, 0, 0, 1)")
            .run(name, unit, a15.category, Math.round(rate * 100) / 100).lastInsertRowid);
          const perKg = (a15.purchase_rate || 0) / 15;
          const base = make("Super Fine Atta", "kg", perKg);
          if (dup) mergeItems(db, director, dup.id, a15.id, 1);
          setPack(db, director, a15.id, { pack_of: base, pack_size: 15 });
          for (const [name, unit, size] of [["Super Fine Atta 10kg", "bag", 10], ["Super Fine Atta 5kg", "bag", 5], ["Super Fine Atta 50kg bori", "bori", 50]]) {
            setPack(db, director, make(name, unit, perKg * size), { pack_of: base, pack_size: size });
          }
          log(db, director, "data fix", "item", base, "Super Fine Atta (kg) with 15kg / 10kg / 5kg / 50kg bori packs");
        });
        logger.log("Data fix: Super Fine Atta packs set up");
      } catch (e) { logger.error("Data fix (atta) failed:", e.message); }
    }
    done.atta2026 = true;
  }
  // Rajby's "Fine Atta" (kg) is the same atta: it becomes the bulk item, and the Super Fine Atta (kg) made above folds into it
  if (!done.attaFine2026) {
    const fine = item(db, 290, "Fine Atta");
    const sf = db.prepare("SELECT * FROM items WHERE active = 1 AND name = 'Super Fine Atta' AND pack_of IS NULL").get();
    if (fine && sf && !fine.pack_of) {
      try {
        tx(db, () => {
          db.prepare("UPDATE items SET pack_of = ? WHERE pack_of = ?").run(fine.id, sf.id);
          mergeItems(db, director, sf.id, fine.id, 1);
          if (!(fine.purchase_rate > 0) && sf.purchase_rate > 0) db.prepare("UPDATE items SET purchase_rate = ? WHERE id = ?").run(sf.purchase_rate, fine.id);
          log(db, director, "data fix", "item", fine.id, "Fine Atta (kg) is the bulk atta: 15kg / 10kg / 5kg / 50kg bori are packs of it");
        });
        logger.log("Data fix: Fine Atta is now the bulk atta");
      } catch (e) { logger.error("Data fix (fine atta) failed:", e.message); }
    }
    done.attaFine2026 = true;
  }
  setSetting(db, "dataFixes", done);
}
