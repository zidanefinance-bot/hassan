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
  setSetting(db, "dataFixes", done);
}
