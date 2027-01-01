import React, { useEffect, useState } from "react";
import { api, Field, Loading, Modal, PageHead, useAuth, useLoad, useToast } from "../lib.jsx";

const ROLE_INFO = {
  director: "Everything: approvals, profit, all departments, users and settings",
  sales: "Customers, enquiries, quotes, Jobs, customer DCs and invoices. Can't see purchase costs, supplier bills or margins",
  operations: "Jobs to fulfil, procurement, suppliers, purchases, supplier bills, freight and direct costs. Can't see selling rates or customer invoices",
  purchaser: "What to buy today, mark bought / from stock, record purchases. No customer rates, no money",
  accounts: "Verify invoices and bills, receive payments, pay suppliers, expenses and financial reports. Doesn't re-enter Sales or Operations data",
  intern: "View & print only: opens Jobs, quotes, DCs and invoices to print, download or share. Can't create, change or delete anything. No payments, balances, costs, profit or reports",
};
const ROLE_LABEL = { director: "Director", sales: "Sales", operations: "Operations", purchaser: "Field Purchaser", accounts: "Accounts", intern: "Intern (view & print)" };

function Users() {
  const state = useLoad("/users");
  const { user } = useAuth();
  const [form, setForm] = useState(null);
  const toast = useToast();
  const save = async (e) => {
    e.preventDefault();
    try {
      form.id ? await api(`/users/${form.id}`, { method: "PUT", body: form }) : await api("/users", { method: "POST", body: form });
      toast(form.id ? "User updated" : "User added"); setForm(null); state.reload();
    } catch (x) { toast(x.message, "err"); }
  };
  return (
    <section className="card">
      <div className="card-head"><h3>Team</h3><button className="btn sm primary" onClick={() => setForm({ name: "", email: "", role: "sales", password: "" })}>+ Add user</button></div>
      <Loading state={state}>{(rows) => (
        <table className="table compact"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th /></tr></thead>
          <tbody>{rows.map((u) => <tr key={u.id}><td>{u.name}</td><td>{u.email}</td><td>{ROLE_LABEL[u.role]}</td><td>{u.active ? "Active" : <span className="muted">Disabled</span>}</td>
            <td className="r"><button className="btn sm ghost" onClick={() => setForm({ ...u, active: !!u.active, password: "" })}>Edit</button></td></tr>)}</tbody></table>
      )}</Loading>
      <dl className="kv small">{Object.entries(ROLE_INFO).map(([r, t]) => <React.Fragment key={r}><dt>{ROLE_LABEL[r]}</dt><dd className="muted">{t}</dd></React.Fragment>)}</dl>
      {form && (
        <Modal title={form.id ? `Edit ${form.name}` : "Add user"} onClose={() => setForm(null)}>
          <form className="form" onSubmit={save}>
            <div className="row-2"><Field label="Name"><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></Field>
              <Field label="Email"><input type="email" value={form.email} disabled={!!form.id} onChange={(e) => setForm({ ...form, email: e.target.value })} required /></Field></div>
            <div className="row-2"><Field label="Role"><select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>{Object.keys(ROLE_INFO).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select></Field>
              <Field label={form.id ? "New password (optional)" : "Password"} hint="At least 8 characters"><input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required={!form.id} /></Field></div>
            {form.id && form.id !== user.id && <label className="check"><input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} /> Active (can sign in)</label>}
            <div className="form-actions"><button type="button" className="btn ghost" onClick={() => setForm(null)}>Cancel</button><button className="btn primary">Save</button></div>
          </form>
        </Modal>
      )}
    </section>
  );
}

export function Password() {
  const [p, setP] = useState({ current: "", next: "" });
  const toast = useToast();
  return (
    <section className="card">
      <h3>Change my password</h3>
      <form className="form" onSubmit={async (e) => { e.preventDefault(); try { await api("/auth/password", { method: "POST", body: p }); toast("Password changed"); setP({ current: "", next: "" }); } catch (x) { toast(x.message, "err"); } }}>
        <div className="row-2"><Field label="Current password"><input type="password" value={p.current} onChange={(e) => setP({ ...p, current: e.target.value })} required /></Field>
          <Field label="New password"><input type="password" value={p.next} onChange={(e) => setP({ ...p, next: e.target.value })} required minLength={8} /></Field></div>
        <div className="form-actions"><button className="btn">Change password</button></div>
      </form>
    </section>
  );
}

// remove every record (Jobs, quotes, invoices, bills, payments, stock, inbox …) to begin real entries
// set open invoices' due dates as per the payment terms on their customer's PO (preview first)
function PoTerms() {
  const [r, setR] = useState(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const run = async (dry) => {
    setBusy(true);
    try { const x = await api("/admin/apply-po-terms", { method: "POST", body: { dry } }); setR(x); if (!dry) toast(`${x.changed.length} invoice due date(s) set as per PO`); } catch (e) { toast(e.message, "err"); } finally { setBusy(false); }
  };
  const d = (s) => (s ? new Date(s + "T00:00:00").toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "2-digit" }) : "—");
  return (
    <section className="card">
      <h3>Invoice due dates as per PO</h3>
      <p className="muted">Open invoices get the due date their customer PO's payment terms give (Immediate = the invoice date, 30 days = invoice date + 30). Invoices whose PO terms aren't known are left alone.</p>
      <div className="form-actions" style={{ justifyContent: "flex-start" }}>
        <button className="btn" disabled={busy} onClick={() => run(true)}>Preview</button>
        {r?.dry && r.changed.length > 0 && <button className="btn primary" disabled={busy} onClick={() => run(false)}>Apply to {r.changed.length} invoice(s)</button>}
      </div>
      {r && (
        <>
          <p className="small"><b>{r.dry ? "Would change" : "Changed"}: {r.changed.length}</b> · already right: {r.unchanged} · PO terms not known (left alone): {r.unknown.length}</p>
          {r.changed.length > 0 && <div className="card flush"><table className="table compact"><thead><tr><th>Invoice</th><th>Customer</th><th>PO</th><th>PO terms</th><th>Due was</th><th>Due now</th></tr></thead>
            <tbody>{r.changed.map((x) => <tr key={x.id}><td>{x.number}</td><td>{x.customer}</td><td>{x.po || "—"}</td><td>{x.terms}</td><td>{d(x.old_due)}</td><td><b>{d(x.new_due)}</b></td></tr>)}</tbody></table></div>}
          {r.unknown.length > 0 && <details className="mt"><summary className="small">Left alone ({r.unknown.length})</summary><p className="small muted">{r.unknown.map((x) => `${x.number} · ${x.customer}${x.po ? ` · PO ${x.po}` : ""}`).join("; ")}</p></details>}
        </>
      )}
    </section>
  );
}

function StartFresh() {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ confirm: "", keepContacts: false, keepItems: false });
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const run = async () => {
    setBusy(true);
    try {
      await api("/admin/start-fresh", { method: "POST", body: f });
      toast("All records removed. A backup was saved on the server first.");
      setTimeout(() => window.location.assign("/"), 1200);
    } catch (x) { toast(x.message, "err"); setBusy(false); }
  };
  return (
    <section className="card danger-zone">
      <h3>Start fresh</h3>
      <p className="muted">Delete all test entries and begin real ones: Jobs, enquiries, quotes, POs, DCs, invoices, bills, credit notes, payments, expenses, stock, orders inbox, comments and notifications. Numbers start again from 1.
        Users, logins and these settings stay. A full copy of the database is saved on the server first.</p>
      {!open ? <button className="btn danger" onClick={() => setOpen(true)}>Start fresh…</button> : (
        <div className="form">
          <label className="check"><input type="checkbox" checked={f.keepContacts} onChange={(e) => setF({ ...f, keepContacts: e.target.checked })} /> Keep customers & suppliers</label>
          <label className="check"><input type="checkbox" checked={f.keepItems} onChange={(e) => setF({ ...f, keepItems: e.target.checked })} /> Keep items (stock goes to 0)</label>
          <Field label="Type DELETE to confirm"><input value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} placeholder="DELETE" /></Field>
          <div className="form-actions"><button className="btn ghost" onClick={() => setOpen(false)}>Cancel</button>
            <button className="btn primary" disabled={busy || f.confirm !== "DELETE"} onClick={run}>{busy ? "Deleting…" : `Delete everything${f.keepContacts || f.keepItems ? " else" : ""}`}</button></div>
        </div>
      )}
    </section>
  );
}

// what the server's nightly backup (deploy/backup.sh) last did
function BackupStatus() {
  const st = useLoad("/setup-status");
  const b = st.data?.backup;
  if (st.loading) return null;
  if (!b) return <p className="neg">No automatic backup has run on the server yet. See deploy/BACKUP.md.</p>;
  const hours = Math.round((Date.now() - Date.parse(b.at)) / 36e5);
  const stale = hours > 30;
  const when = new Date(b.at).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
  return (
    <p className={!b.ok || stale ? "neg" : b.offsite === "done" ? "pos" : ""}>
      {b.ok ? "✓" : "✕"} Last automatic backup: {when} ({hours < 1 ? "just now" : `${hours} h ago`}), {Math.round(b.size / 1024)} KB, {b.offsite === "done" ? "copied off-site" : "on this server only"}.
      {!b.ok && ` Problem: ${b.message}.`}{stale && " It hasn't run in over a day."}{b.ok && b.offsite !== "done" && " Set up an off-site copy (deploy/BACKUP.md) so a server failure can't take the backups with it."}
    </p>
  );
}

// the director's morning email: what is stuck, as plain questions, every day at the time set here
function MorningBrief({ s, setS }) {
  const toast = useToast();
  const mb = { enabled: true, to: "", time: "08:00", ...(s.morningBrief || {}) };
  const set = (k, v) => setS({ ...s, morningBrief: { ...mb, [k]: v } });
  const [busy, setBusy] = useState(false);
  const test = async () => {
    setBusy(true);
    try { const r = await api("/morning-brief/send", { method: "POST", body: {} }); toast(`Sent to ${r.to} · ${r.count} items`); } catch (e) { toast(e.message, "err"); }
    setBusy(false);
  };
  return (
    <section className="card form">
      <h3>Morning brief (email)</h3>
      <p className="muted small">Every morning: overdue invoices, DCs with no invoice, unsigned DCs, goods bought but not delivered, "bought" with no supplier bill, late Jobs, what's still to order, supplier payments due, quotes with no reply, approvals and the orders inbox. Each as a question with a link.</p>
      <label className="check"><input type="checkbox" checked={mb.enabled !== false} onChange={(e) => set("enabled", e.target.checked)} /> Send it every morning</label>
      <div className="row-2">
        <Field label="Send to" hint="Your Gmail. Several: separate with commas. Empty = directors' login emails"><input value={mb.to} onChange={(e) => set("to", e.target.value)} placeholder="you@gmail.com" /></Field>
        <Field label="Time (Karachi)"><input type="time" value={mb.time} onChange={(e) => set("time", e.target.value)} /></Field>
      </div>
      <div className="form-actions" style={{ justifyContent: "flex-start" }}>
        <a className="btn ghost" href="/api/morning-brief/preview" target="_blank" rel="noreferrer">Preview today's</a>
        <button type="button" className="btn" disabled={busy} onClick={test}>{busy ? "Sending…" : "Send it now"}</button>
      </div>
      <p className="muted small">Save settings first if you changed the email. It goes from the company mailbox (the same one that emails invoices).</p>
    </section>
  );
}

// every day at 10:00: each customer's overdue invoices, invoice by invoice
function OverdueReport({ s, setS }) {
  const toast = useToast();
  const o = { enabled: true, to: "", time: "10:00", soonDays: 3, ...(s.overdueReport || {}) };
  const set = (k, v) => setS({ ...s, overdueReport: { ...o, [k]: v } });
  const [busy, setBusy] = useState(false);
  const test = async () => {
    setBusy(true);
    try { const r = await api("/overdue-report/send", { method: "POST", body: {} }); toast(`Sent to ${r.to} · ${r.count} overdue invoices`); } catch (e) { toast(e.message, "err"); }
    setBusy(false);
  };
  return (
    <section className="card form">
      <h3>Overdue report (email)</h3>
      <p className="muted small">Every day: how much each customer is overdue (e.g. Rajby Rs … in 5 invoices), then invoice by invoice with PO, due date and days late, and what falls due in the next days.</p>
      <label className="check"><input type="checkbox" checked={o.enabled !== false} onChange={(e) => set("enabled", e.target.checked)} /> Send it every day</label>
      <div className="row-3">
        <Field label="Send to" hint="Empty = same as the morning brief"><input value={o.to} onChange={(e) => set("to", e.target.value)} placeholder="you@gmail.com" /></Field>
        <Field label="Time (Karachi)"><input type="time" value={o.time} onChange={(e) => set("time", e.target.value)} /></Field>
        <Field label="Also payments expected in the next (days)"><input type="number" min="0" max="60" value={o.soonDays} onChange={(e) => set("soonDays", Number(e.target.value))} /></Field>
      </div>
      <div className="form-actions" style={{ justifyContent: "flex-start" }}>
        <a className="btn ghost" href="/api/overdue-report/preview" target="_blank" rel="noreferrer">Preview today's</a>
        <button type="button" className="btn" disabled={busy} onClick={test}>{busy ? "Sending…" : "Send it now"}</button>
      </div>
    </section>
  );
}

// a logo usually comes with a wide white / empty border (Zoho's is 500×500 with the logo in a thin strip):
// cut it away so the logo prints at its real size
function trimLogo(dataUrl) {
  return new Promise((ok) => {
    const img = new Image();
    img.onload = () => {
      try {
        const c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
        const g = c.getContext("2d"); g.drawImage(img, 0, 0);
        const { data } = g.getImageData(0, 0, c.width, c.height);
        let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
        for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
          const i = (y * c.width + x) * 4;
          if (data[i + 3] > 20 && (data[i] < 235 || data[i + 1] < 235 || data[i + 2] < 235)) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        }
        if (x1 < 0) return ok(dataUrl);
        const pad = 6; x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(c.width - 1, x1 + pad); y1 = Math.min(c.height - 1, y1 + pad);
        const o = document.createElement("canvas"); o.width = x1 - x0 + 1; o.height = y1 - y0 + 1;
        o.getContext("2d").drawImage(c, x0, y0, o.width, o.height, 0, 0, o.width, o.height);
        ok(o.toDataURL("image/png"));
      } catch { ok(dataUrl); }
    };
    img.onerror = () => ok(dataUrl);
    img.src = dataUrl;
  });
}

export default function Settings() {
  const state = useLoad("/settings");
  const [s, setS] = useState(null);
  const toast = useToast();
  useEffect(() => { if (state.data) setS(state.data); }, [state.data]);
  const save = async () => {
    try { await api("/settings", { method: "PUT", body: { ...s, expenseCategories: s.expenseCategories.map((x) => x.trim()).filter(Boolean), jobExpenseCategories: (s.jobExpenseCategories || []).map((x) => x.trim()).filter(Boolean), itemCategories: (s.itemCategories || []).map((x) => x.trim()).filter(Boolean) } }); toast("Settings saved"); state.reload(); } catch (x) { toast(x.message, "err"); }
  };
  const co = (k) => ({ value: s.company[k] || "", onChange: (e) => setS({ ...s, company: { ...s.company, [k]: e.target.value } }) });
  // Pak Supplies: the other company in these books (its letterhead on its Jobs' quotes, DCs and invoices)
  const pak = s?.companies?.pak || {};
  const setPak = (patch) => setS({ ...s, companies: { ...(s.companies || {}), pak: { ...pak, ...patch } } });
  const ps = (k) => ({ value: pak[k] || "", onChange: (e) => setPak({ [k]: e.target.value }) });
  const pickLogo = (file) => {
    if (!file) return;
    if (!/^image\/(png|jpe?g)$/.test(file.type)) return toast("Pick a PNG or JPG picture", "err");
    if (file.size > 500 * 1024) return toast("Keep the logo under 500 KB", "err");
    const r = new FileReader();
    r.onload = () => trimLogo(r.result).then((logo) => setPak({ logo }));
    r.readAsDataURL(file);
  };
  return (
    <>
      <PageHead title="Settings"><button className="btn primary" onClick={save} disabled={!s}>Save settings</button></PageHead>
      {!s ? <div className="empty">Loading…</div> : (
        <div className="grid-2">
          <section className="card form">
            <h3>Company (shown on invoices)</h3>
            <Field label="Business name"><input {...co("name")} /></Field>
            <Field label="Address"><textarea rows={2} {...co("address")} /></Field>
            <div className="row-2"><Field label="Phone"><input {...co("phone")} /></Field><Field label="Email"><input {...co("email")} /></Field></div>
            <div className="row-3"><Field label="Website"><input {...co("website")} /></Field><Field label="NTN"><input {...co("ntn")} /></Field><Field label="STRN"><input {...co("strn")} /></Field></div>
            <Field label="Invoice footer"><input value={s.invoiceFooter || ""} onChange={(e) => setS({ ...s, invoiceFooter: e.target.value })} /></Field>
            <Field label="Purchase order delivery instructions (printed on every PO)"><textarea rows={3} value={s.poDeliveryNote || ""} onChange={(e) => setS({ ...s, poDeliveryNote: e.target.value })} /></Field>
          </section>
          <section className="card form">
            <h3>Pak Supplies (second company)</h3>
            <p className="muted small">A Job marked Pak Supplies prints its quotes, DCs and invoices on this letterhead. Numbers stay in the same series as Zidane's, with PS after the prefix (INV-PS01043, DC-PS…, JOB-PS…).</p>
            <Field label="Business name"><input {...ps("name")} /></Field>
            <Field label="Address"><textarea rows={2} {...ps("address")} /></Field>
            <div className="row-2"><Field label="Phone"><input {...ps("phone")} /></Field><Field label="Email"><input {...ps("email")} /></Field></div>
            <div className="row-3"><Field label="Website"><input {...ps("website")} /></Field><Field label="NTN"><input {...ps("ntn")} /></Field><Field label="STRN"><input {...ps("strn")} /></Field></div>
            <Field label="Logo (PNG / JPG, under 500 KB)" hint="Without a logo the name is printed in green">
              <div className="with-btn">{pak.logo && <img src={pak.logo} alt="Pak Supplies logo" style={{ maxHeight: 48, maxWidth: 160, marginRight: 8 }} />}
                <input type="file" accept="image/png,image/jpeg" onChange={(e) => pickLogo(e.target.files?.[0])} />
                {pak.logo && <button type="button" className="btn ghost sm" onClick={() => setPak({ logo: "" })}>Remove</button>}</div>
            </Field>
          </section>
          <section className="card form">
            <h3>Numbering & terms</h3>
            {["job", "quote", "dc", "invoice", "credit_note", "po", "bill", "vendor_credit", "receipt", "payment", "refund"].map((k) => (
              <div className="row-2" key={k}>
                <Field label={`${{ job: "Job", quote: "Quote", dc: "Delivery challan", invoice: "Invoice", credit_note: "Credit note", po: "Purchase order", bill: "Supplier bill", vendor_credit: "Vendor credit", receipt: "Customer receipt", payment: "Supplier payment", refund: "Refund" }[k]} prefix`}><input value={s.prefixes[k] ?? ""} onChange={(e) => setS({ ...s, prefixes: { ...s.prefixes, [k]: e.target.value } })} /></Field>
                <Field label="Next number"><input type="number" min={1} value={s.nextNumbers[k] ?? 1} onChange={(e) => setS({ ...s, nextNumbers: { ...s.nextNumbers, [k]: Number(e.target.value) } })} /></Field>
              </div>
            ))}
            <Field label="Default payment terms (days)"><input type="number" min={0} value={s.paymentTermsDays} onChange={(e) => setS({ ...s, paymentTermsDays: Number(e.target.value) })} /></Field>
          </section>
          <section className="card form">
            <h3>Tax rates</h3>
            {s.taxes.map((t, i) => (
              <div className="row-3" key={i}>
                <Field label="Name"><input value={t.name} onChange={(e) => setS({ ...s, taxes: s.taxes.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} /></Field>
                <Field label="Rate %"><input type="number" step="0.01" value={t.rate} onChange={(e) => setS({ ...s, taxes: s.taxes.map((x, j) => (j === i ? { ...x, rate: Number(e.target.value) } : x)) })} /></Field>
                <button className="btn ghost danger sm self-end" onClick={() => setS({ ...s, taxes: s.taxes.filter((_, j) => j !== i) })}>Remove</button>
              </div>
            ))}
            <button className="btn ghost sm" onClick={() => setS({ ...s, taxes: [...s.taxes, { name: "New tax", rate: 0 }] })}>+ Add tax rate</button>
          </section>
          <section className="card form">
            <h3>Orders inbox</h3>
            <label className="check"><input type="checkbox" checked={s.autoJobFromPo !== false} onChange={(e) => setS({ ...s, autoJobFromPo: e.target.checked })} /> Make the Job by itself when a PO is certain</label>
            <p className="muted small">Certain = a customer we have, a PO number, and every item already one of ours (e.g. Texmark's second PO onwards). Sales and Operations are told. Anything new or unclear waits in the Orders Inbox. The same PO sent again never makes a second Job.</p>
          </section>
          <section className="card form">
            <h3>Item categories</h3>
            <Field label="One per line. Every item must be in one; the Items page opens by category" hint="Renaming one here doesn't move its items: open them and pick the new name"><textarea rows={9} value={(s.itemCategories || []).join("\n")} onChange={(e) => setS({ ...s, itemCategories: e.target.value.split("\n") })} /></Field>
          </section>
          <section className="card form">
            <h3>Expense categories</h3>
            <Field label="Company expenses (Accounts), one per line"><textarea rows={8} value={s.expenseCategories.join("\n")} onChange={(e) => setS({ ...s, expenseCategories: e.target.value.split("\n") })} /></Field>
            <Field label="Job direct costs (Operations), one per line"><textarea rows={6} value={(s.jobExpenseCategories || []).join("\n")} onChange={(e) => setS({ ...s, jobExpenseCategories: e.target.value.split("\n") })} /></Field>
          </section>
          <section className="card form">
            <h3>Targets & alerts (dashboard)</h3>
            <div className="row-2">
              <Field label="Monthly sales target (Rs, excl. tax)" hint="0 = don't show"><input type="number" min={0} value={s.salesTargetMonthly ?? 0} onChange={(e) => setS({ ...s, salesTargetMonthly: Number(e.target.value) })} /></Field>
              <Field label="Warn when a Job's margin is below (%)"><input type="number" step="0.5" value={s.lowMarginPct ?? 8} onChange={(e) => setS({ ...s, lowMarginPct: Number(e.target.value) })} /></Field>
            </div>
            <Field label="Chase an unsigned delivery challan after (days)"><input type="number" min={1} value={s.dcSignDays ?? 3} onChange={(e) => setS({ ...s, dcSignDays: Number(e.target.value) })} /></Field>
            <h4>Monthly expense budget</h4>
            <p className="muted small">Leave 0 for no budget. The dashboard turns amber at 80% and red when it goes over.</p>
            <div className="budget-grid">
              {s.expenseCategories.filter((c) => c.trim()).map((c) => (
                <Field key={c} label={c}><input type="number" min={0} value={(s.expenseBudgets || {})[c] ?? 0} onChange={(e) => setS({ ...s, expenseBudgets: { ...(s.expenseBudgets || {}), [c]: Number(e.target.value) } })} /></Field>
              ))}
            </div>
          </section>
          <MorningBrief s={s} setS={setS} />
          <OverdueReport s={s} setS={setS} />
          <Users />
          <Password />
          <section className="card">
            <h3>Backup</h3>
            <BackupStatus />
            <p className="muted">Download a full copy of all your data (one file). Keep it somewhere safe, for example Google Drive, at least once a week.</p>
            <a className="btn" href="/api/admin/backup">Download backup</a>
          </section>
          <PoTerms />
          <StartFresh />
        </div>
      )}
    </>
  );
}
