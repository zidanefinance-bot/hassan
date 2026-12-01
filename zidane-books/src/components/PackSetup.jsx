// On an item: "this is a pack of …" (bulk item + size, shopper / pouch + how much, labour), its cost per pack,
// and merging a duplicate item into another.
import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, Field, Modal, money, num, useAuth, useLoad, useToast } from "../lib.jsx";
import Picker from "./Picker.jsx";
import { itemOptions } from "../pages/DocumentForm.jsx";

// 0.004 kg reads better as 4 g
const amount = (q, unit) => (/^kgs?$/i.test(unit || "") && q < 1 ? `${num(q * 1000)} g` : `${num(q)} ${unit || ""}`);

export function PackCard({ item, onSaved }) {
  const { can } = useAuth();
  const [edit, setEdit] = useState(false);
  const p = item.pack;
  return (
    <section className="card">
      <div className="row-between"><h3>Pack</h3>{can("items.write") && <button className="btn sm" onClick={() => setEdit(true)}>{p ? "Change" : "Make it a pack"}</button>}</div>
      {p ? (
        <>
          <p>1 {item.unit || "pack"} = <b>{amount(p.size, p.base.unit)} <Link to={`/items/${p.base.id}`}>{p.base.name}</Link></b>
            {p.material && <> + <b>{amount(p.material_qty, p.material.unit)} <Link to={`/items/${p.material.id}`}>{p.material.name}</Link></b></>}{p.labour ? <> + labour {money(p.labour)}</> : null}</p>
          {p.cost && <p className="muted small">Cost per pack now: goods {money(p.cost.goods)} + packing {money(p.cost.material)} + labour {money(p.cost.labour)} = <b>{money(p.cost.total)}</b></p>}
          <p className="muted small">No stock of its own: when it goes out, {p.base.name}{p.material ? ` and ${p.material.name}` : ""} go down. Buy {p.base.name} in {p.base.unit}.</p>
        </>
      ) : item.packs?.length ? (
        <p>Sold in packs: {item.packs.map((x, i) => <span key={x.id}>{i ? ", " : ""}<Link to={`/items/${x.id}`}>{x.name}</Link></span>)}</p>
      ) : <p className="muted small">Bought in bulk (kg) but sold as 500 g / 1 kg / 2 kg packs? Make each pack size its own item ("Sugar 1kg pack") and mark it here as a pack of the bulk item, with its shopper and labour.</p>}
      {edit && <PackForm item={item} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); onSaved(); }} />}
    </section>
  );
}

function PackForm({ item, onClose, onSaved }) {
  const items = useLoad("/items");
  const toast = useToast();
  const p = item.pack || {};
  const [f, setF] = useState({ pack_of: p.base?.id || "", pack_size: p.size || "", pack_material_id: p.material?.id || "", pack_material_qty: p.material_qty || "", pack_labour: p.labour || "" });
  const [err, setErr] = useState("");
  const list = (items.data || []).filter((x) => x.id !== item.id);
  const base = list.find((x) => String(x.id) === String(f.pack_of)), mat = list.find((x) => String(x.id) === String(f.pack_material_id));
  const save = async (e) => { e.preventDefault(); try { await api(`/items/${item.id}/pack`, { method: "PUT", body: f }); toast("Saved"); onSaved(); } catch (x) { setErr(x.message); } };
  const off = async () => { try { await api(`/items/${item.id}/pack`, { method: "PUT", body: {} }); toast("No longer a pack"); onSaved(); } catch (x) { setErr(x.message); } };
  return (
    <Modal title={`${item.name}: a pack of…`} onClose={onClose} wide>
      <form className="form" onSubmit={save}>
        <div className="row-2">
          <Field label="Bulk item (the quality you buy)" hint="e.g. Sugar, Rice Sela, Rice Basmati: bought in kg"><Picker options={itemOptions(list.filter((x) => !x.pack_of))} value={f.pack_of} onChange={(v) => setF({ ...f, pack_of: v || "" })} placeholder="Type item name…" /></Field>
          <Field label={`How much ${base?.unit || ""} in one pack`} hint="500 g = 0.5 · 1 kg = 1 · 2 kg = 2"><input type="number" step="0.001" min="0" value={f.pack_size} onChange={(e) => setF({ ...f, pack_size: e.target.value })} required /></Field>
        </div>
        <div className="row-3">
          <Field label="Shopper / pouch (optional)" hint="The packing material item"><Picker options={itemOptions(list)} value={f.pack_material_id} onChange={(v) => setF({ ...f, pack_material_id: v || "" })} placeholder="e.g. Shopper 1kg" /></Field>
          <Field label={`How much ${mat?.unit || ""} per pack`} hint={mat?.unit && /kg/i.test(mat.unit) ? "In kg: 4 grams = 0.004" : "e.g. 1 piece"}><input type="number" step="0.0001" min="0" value={f.pack_material_qty} onChange={(e) => setF({ ...f, pack_material_qty: e.target.value })} /></Field>
          <Field label="Packing labour per pack (Rs)" hint="Or put the day's labour on the Job as a direct cost"><input type="number" step="0.01" min="0" value={f.pack_labour} onChange={(e) => setF({ ...f, pack_labour: e.target.value })} /></Field>
        </div>
        {item.stock_qty ? <p className="muted small">Its {num(item.stock_qty)} {item.unit} in stock move into {base?.name || "the bulk item"} as {base && f.pack_size ? num(item.stock_qty * f.pack_size) : "…"} {base?.unit || ""}.</p> : null}
        {err && <div className="form-error">{err}</div>}
        <div className="form-actions">{item.pack && <button type="button" className="btn ghost danger" onClick={off}>Not a pack</button>}<button type="button" className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary">Save</button></div>
      </form>
    </Modal>
  );
}

export function MergeButton({ item }) {
  const { can } = useAuth();
  const [open, setOpen] = useState(false);
  const items = useLoad(open ? "/items" : null, [open]);
  const [into, setInto] = useState(""), [factor, setFactor] = useState(1), [err, setErr] = useState("");
  const nav = useNavigate(), toast = useToast();
  if (!can("admin")) return null;
  const target = (items.data || []).find((x) => String(x.id) === String(into));
  const go = async () => {
    if (!confirm(`Merge "${item.name}" into "${target.name}"? All its bills, invoices, DCs, Jobs and stock move there. This can't be undone.`)) return;
    try { const r = await api(`/items/${item.id}/merge`, { method: "POST", body: { into_id: Number(into), factor: Number(factor) || 1 } }); toast(`Merged: ${r.lines} document lines, ${r.jobs} Job lines moved`); nav(`/items/${into}`); } catch (x) { setErr(x.message); }
  };
  return (<>
    <button className="btn ghost" onClick={() => setOpen(true)} title="Same thing under two names? Merge it">Merge…</button>
    {open && (
      <Modal title={`Merge "${item.name}" into…`} onClose={() => setOpen(false)}>
        <div className="form">
          <p className="muted small">For duplicates ("Dal Chana" and "Daal Chana"). Everything of this item moves to the one you pick, and this one is hidden.</p>
          <Field label="Keep this item"><Picker options={itemOptions((items.data || []).filter((x) => x.id !== item.id))} value={into} onChange={(v) => setInto(v || "")} placeholder="Type item name…" /></Field>
          {target && target.unit !== item.unit && <Field label={`1 ${item.unit || "unit"} of ${item.name} = how many ${target.unit || "units"} of ${target.name}?`} hint="Units differ: quantities and rates are converted"><input type="number" step="0.001" min="0" value={factor} onChange={(e) => setFactor(e.target.value)} /></Field>}
          {err && <div className="form-error">{err}</div>}
          <div className="form-actions"><button className="btn ghost" onClick={() => setOpen(false)}>Cancel</button><button className="btn primary danger" disabled={!target} onClick={go}>Merge</button></div>
        </div>
      </Modal>
    )}
  </>);
}
