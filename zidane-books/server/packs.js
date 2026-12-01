// Bulk goods sold in packs, and duplicate items.
// A pack item ("Sugar 2kg pack") is a pack of a bulk item ("Sugar", in kg): pack_size of it, plus packing material
// (a shopper / pouch, bought by kg or by piece) and packing labour per pack. A pack holds no stock of its own:
// when it goes out (DC, or an invoice with no DC) the bulk item and the material go down; buying is done in the
// bulk item (bills in kg). Its cost = bulk cost × size + material + labour.
// Merge: two items that are the same thing ("Dal Chana" / "Daal Chana") become one, with all their history.
import { httpError, log, round2 } from "./books.js";
import { tx } from "./db.js";

export function setupPacks(db) {
  const has = (c) => db.prepare("SELECT 1 FROM pragma_table_info('items') WHERE name = ?").get(c);
  if (!has("pack_of")) db.exec("ALTER TABLE items ADD COLUMN pack_of INTEGER REFERENCES items(id)");
  if (!has("pack_size")) db.exec("ALTER TABLE items ADD COLUMN pack_size REAL");
  if (!has("pack_material_id")) db.exec("ALTER TABLE items ADD COLUMN pack_material_id INTEGER REFERENCES items(id)");
  if (!has("pack_material_qty")) db.exec("ALTER TABLE items ADD COLUMN pack_material_qty REAL");
  if (!has("pack_labour")) db.exec("ALTER TABLE items ADD COLUMN pack_labour REAL");
}

// the pack an item is (or null)
export function packOf(db, itemId) {
  if (!itemId) return null;
  const i = db.prepare("SELECT id, pack_of, pack_size, pack_material_id, pack_material_qty, pack_labour FROM items WHERE id = ?").get(itemId);
  if (!i?.pack_of || !(i.pack_size > 0)) return null;
  return { base_id: i.pack_of, size: i.pack_size, material_id: i.pack_material_id || null, material_qty: i.pack_material_qty || 0, labour: i.pack_labour || 0 };
}

// cost of one pack now: bulk item's cost × size + material + labour
export function packUnitCost(db, itemId) {
  const p = packOf(db, itemId);
  if (!p) return null;
  const rate = (id) => db.prepare("SELECT purchase_rate FROM items WHERE id = ?").get(id)?.purchase_rate || 0;
  const material = p.material_id ? rate(p.material_id) * p.material_qty : 0;
  return { goods: round2(rate(p.base_id) * p.size), material: round2(material), labour: round2(p.labour), total: round2(rate(p.base_id) * p.size + material + p.labour) };
}

// stock lines a document line really moves: a pack moves its bulk item and its material instead of itself
export function stockLines(db, l) {
  const p = packOf(db, l.item_id);
  if (!p) return [{ item_id: l.item_id, qty: l.qty }];
  return [{ item_id: p.base_id, qty: l.qty * p.size }, ...(p.material_id && p.material_qty ? [{ item_id: p.material_id, qty: l.qty * p.material_qty }] : [])];
}

export function setPack(db, userId, itemId, input) {
  const item = db.prepare("SELECT * FROM items WHERE id = ?").get(itemId);
  if (!item) throw httpError(404, "Item not found");
  if (!input.pack_of) {
    db.prepare("UPDATE items SET pack_of = NULL, pack_size = NULL, pack_material_id = NULL, pack_material_qty = NULL, pack_labour = NULL WHERE id = ?").run(itemId);
    log(db, userId, "no longer a pack", "item", itemId, item.name);
    return;
  }
  const base = db.prepare("SELECT * FROM items WHERE id = ?").get(Number(input.pack_of));
  if (!base || base.id === item.id) throw httpError(400, "Pick the bulk item this is a pack of");
  if (base.pack_of) throw httpError(400, `${base.name} is itself a pack. Pick the bulk item.`);
  const size = Number(input.pack_size);
  if (!(size > 0)) throw httpError(400, `How much ${base.unit || ""} of ${base.name} is in one pack?`);
  const mat = input.pack_material_id ? db.prepare("SELECT * FROM items WHERE id = ?").get(Number(input.pack_material_id)) : null;
  if (input.pack_material_id && (!mat || mat.id === item.id || mat.id === base.id)) throw httpError(400, "Pick the packing material (shopper / pouch)");
  const mq = mat ? Number(input.pack_material_qty) : 0;
  if (mat && !(mq > 0)) throw httpError(400, `How much ${mat.unit || ""} of ${mat.name} goes in one pack?`);
  tx(db, () => {
    // whatever stock the pack item held moves into the bulk item (packs hold none of their own)
    if (Math.abs(item.stock_qty || 0) > 0.0001 && input.move_stock !== false) {
      const kg = round2(item.stock_qty * size);
      db.prepare("INSERT INTO stock_moves (item_id, qty, reason) VALUES (?, ?, ?)").run(item.id, -item.stock_qty, `made a pack of ${base.name}`);
      db.prepare("INSERT INTO stock_moves (item_id, qty, reason) VALUES (?, ?, ?)").run(base.id, kg, `${item.stock_qty} × ${item.name} moved in`);
      db.prepare("UPDATE items SET stock_qty = 0 WHERE id = ?").run(item.id);
      db.prepare("UPDATE items SET stock_qty = stock_qty + ? WHERE id = ?").run(kg, base.id);
    }
    db.prepare("UPDATE items SET pack_of = ?, pack_size = ?, pack_material_id = ?, pack_material_qty = ?, pack_labour = ?, track_stock = 0 WHERE id = ?")
      .run(base.id, size, mat?.id || null, mat ? mq : null, Number(input.pack_labour) || 0, item.id);
    log(db, userId, "made a pack", "item", itemId, `${item.name} = ${size} ${base.unit || ""} ${base.name}${mat ? ` + ${mq} ${mat.unit || ""} ${mat.name}` : ""}${Number(input.pack_labour) ? ` + labour ${input.pack_labour}` : ""}`);
  });
}

// "Dal Chana" is "Daal Chana": every line, Job, stock move and alias moves to the item kept. factor = how many of the
// kept item's unit one unit of the merged item is (1 when the units are the same; 50 for "Sugar sack 50kg" → "Sugar (kg)").
export function mergeItems(db, userId, fromId, intoId, factor = 1) {
  const from = db.prepare("SELECT * FROM items WHERE id = ?").get(fromId), into = db.prepare("SELECT * FROM items WHERE id = ?").get(intoId);
  if (!from || !into) throw httpError(404, "Item not found");
  if (from.id === into.id) throw httpError(400, "Pick a different item to merge into");
  const f = Number(factor) || 1;
  if (!(f > 0)) throw httpError(400, "The conversion must be more than zero");
  if (db.prepare("SELECT 1 FROM items WHERE pack_of = ? OR pack_material_id = ?").get(from.id, from.id)) throw httpError(400, `Packs are linked to ${from.name}. Link them to ${into.name} first.`);
  return tx(db, () => {
    const n = {};
    n.lines = db.prepare("UPDATE document_lines SET item_id = ?, qty = qty * ?, rate = rate / ?, cost_rate = cost_rate / ? WHERE item_id = ?").run(into.id, f, f, f, from.id).changes;
    n.jobs = db.prepare("UPDATE job_items SET item_id = ?, qty = qty * ?, sale_rate = sale_rate / ? WHERE item_id = ?").run(into.id, f, f, from.id).changes;
    db.prepare("UPDATE job_items SET stock_rate = stock_rate / ? WHERE item_id = ? AND stock_rate IS NOT NULL").run(f, into.id);
    n.moves = db.prepare("UPDATE stock_moves SET item_id = ?, qty = qty * ? WHERE item_id = ?").run(into.id, f, from.id).changes;
    db.prepare("UPDATE kit_items SET item_id = ?, qty = qty * ?, rate = rate / ? WHERE item_id = ?").run(into.id, f, f, from.id);
    for (const a of db.prepare("SELECT id, contact_id, name_norm FROM item_aliases WHERE item_id = ?").all(from.id)) {
      if (db.prepare("SELECT 1 FROM item_aliases WHERE contact_id = ? AND name_norm = ? AND item_id = ?").get(a.contact_id, a.name_norm, into.id)) db.prepare("DELETE FROM item_aliases WHERE id = ?").run(a.id);
      else db.prepare("UPDATE item_aliases SET item_id = ? WHERE id = ?").run(into.id, a.id);
    }
    db.prepare("UPDATE items SET stock_qty = stock_qty + ? WHERE id = ?").run(round2((from.stock_qty || 0) * f), into.id);
    db.prepare("UPDATE items SET stock_qty = 0, active = 0, name = ? WHERE id = ?").run(`${from.name} (merged into ${into.name})`, from.id);
    log(db, userId, "merged item", "item", into.id, `${from.name} → ${into.name}${f !== 1 ? ` (1 ${from.unit || ""} = ${f} ${into.unit || ""})` : ""} · ${n.lines} document lines, ${n.jobs} Job lines`);
    return n;
  });
}
