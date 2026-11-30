import ShareButton from "../components/ShareButton.jsx";
import React, { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import Comments from "../components/Comments.jsx";
import Activity from "../components/Activity.jsx";
import { api, Badge, Field, fmtDate, KIND, Loading, Modal, money, PageHead, Search, useAuth, useForm, useLoad, useToast } from "../lib.jsx";

export function ContactForm({ type, initial, onClose, onSaved, presetName = "", preset = {} }) {
  const [f, bind] = useForm(initial ? { ...initial, payment_terms_days: initial.payment_terms_days ?? "", credit_limit: initial.credit_limit ?? "", wht_income_pct: initial.wht_income_pct ?? "", wht_sales_pct: initial.wht_sales_pct ?? "" } : { type, name: presetName, company: "", phone: "", email: "", address: "", ntn: "", notes: "", opening_balance: "", payment_terms_days: "", credit_limit: "", ...preset });
  const [err, setErr] = useState("");
  const toast = useToast();
  const save = async (e) => {
    e.preventDefault();
    try {
      const r = initial ? await api(`/contacts/${initial.id}`, { method: "PUT", body: f }) : await api("/contacts", { method: "POST", body: f });
      toast(initial ? "Saved" : `${type === "customer" ? "Customer" : "Supplier"} added`);
      onSaved(r.id || initial.id);
    } catch (x) { setErr(x.message); }
  };
  return (
    <Modal title={initial ? `Edit ${initial.name}` : `New ${type}`} onClose={onClose}>
      <form onSubmit={save} className="form">
        <div className="row-2"><Field label="Name *"><input {...bind("name")} required autoFocus /></Field><Field label="Contact person / dept"><input {...bind("company")} /></Field></div>
        <div className="row-2"><Field label="Phone / WhatsApp"><input {...bind("phone")} placeholder="03xx xxxxxxx" /></Field><Field label="Email"><input type="email" {...bind("email")} /></Field></div>
        <Field label="Address"><textarea rows={2} {...bind("address")} /></Field>
        <div className="row-2"><Field label="NTN / STRN"><input {...bind("ntn")} /></Field><Field label="Notes"><input {...bind("notes")} /></Field></div>
        <div className="row-3">
          <Field label="Payment terms (days)" hint="Due date on new invoices/bills. Empty = company default"><input type="number" min="0" {...bind("payment_terms_days")} /></Field>
          {type === "customer" && <Field label="Credit limit (Rs)" hint="Above this, only a director can issue invoices"><input type="number" min="0" step="0.01" {...bind("credit_limit")} /></Field>}
          {type === "customer" && <Field label="Income tax they withhold (%)" hint="e.g. 5.5 on supplies. New Job lines take it; change per line on the Job"><input type="number" min="0" max="100" step="0.01" {...bind("wht_income_pct")} /></Field>}
          {type === "customer" && <Field label="Sales tax they withhold (% of the tax)" hint="e.g. 20 (one fifth of GST). Empty = none"><input type="number" min="0" max="100" step="0.01" {...bind("wht_sales_pct")} /></Field>}
          <Field label="Opening balance (Rs)" hint={type === "customer" ? "What they owed when you started" : "What you owed when you started"}><input type="number" step="0.01" {...bind("opening_balance")} /></Field>
        </div>
        {err && <div className="form-error">{err}</div>}
        <div className="form-actions"><button type="button" className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary">Save</button></div>
      </form>
    </Modal>
  );
}

export default function Contacts({ type }) {
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const state = useLoad(`/contacts?type=${type}&q=${encodeURIComponent(q)}`);
  const nav = useNavigate();
  const { can } = useAuth();
  const canWrite = type === "customer" ? can("sales.write") : can("ops.write") || can("buy");
  const title = type === "customer" ? "Customers" : "Suppliers";
  return (
    <>
      <PageHead title={title} sub={type === "customer" ? "Companies, factories and NGOs you sell to." : "Who you buy stock from."}>
        <Search value={q} onChange={setQ} placeholder={`Search ${title.toLowerCase()}…`} />
        {canWrite && <button className="btn primary" onClick={() => setAdding(true)}>+ New</button>}
      </PageHead>
      <Loading state={state}>{(rows) => rows.length === 0 ? <div className="empty">No {title.toLowerCase()} yet. Add your first one.</div> : (
        <div className="card flush"><table className="table">
          <thead><tr><th>Name</th><th>Contact</th><th>Phone</th>{rows[0]?.outstanding !== undefined && <th className="r">{type === "customer" ? "Receivable" : "Payable"}</th>}</tr></thead>
          <tbody>{rows.map((c) => (
            <tr key={c.id} className="click" onClick={() => nav(`/contacts/${c.id}`)}>
              <td><b>{c.name}</b></td><td className="muted">{c.company}</td><td>{c.phone}</td>{c.outstanding !== undefined && <td className={`r ${c.outstanding > 0 ? "neg" : ""}`}>{money(c.outstanding)}</td>}
            </tr>
          ))}</tbody>
        </table></div>
      )}</Loading>
      {adding && <ContactForm type={type} onClose={() => setAdding(false)} onSaved={(id) => nav(`/contacts/${id}`)} />}
    </>
  );
}

// Statement of account: everything charged and paid, with a running balance, for any date range
function Statement({ contactId, isCust }) {
  const [range, setRange] = useState({ from: "", to: "" });
  const state = useLoad(`/contacts/${contactId}/statement?from=${range.from}&to=${range.to}`);
  return (
    <section className="card">
      <div className="stmt-head">
        <div><h3>Statement of account</h3><p className="muted small">{isCust ? "Positive balance = customer owes us. Negative = customer has advance with us." : "Positive balance = we owe the supplier. Negative = the supplier owes us (goods returned or paid in advance)."}</p></div>
        <div className="actions">
          <input type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} aria-label="From" /><span className="muted">to</span>
          <input type="date" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} aria-label="To" />
          <a className="btn" href={`/api/contacts/${contactId}/statement.pdf?from=${range.from}&to=${range.to}&download=1`}>⬇ PDF</a>
          <ShareButton url={`/api/contacts/${contactId}/statement.pdf?from=${range.from}&to=${range.to}`} title="Statement of account" text="Statement of account" />
        </div>
      </div>
      <Loading state={state}>{(st) => (
        <>
          {st.open?.items.length > 0 && (
            <div className="open-items">
              <h4>{isCust ? "Unpaid invoices" : "Unpaid bills"} <span className="muted small">· total {money(st.open.total)}{st.open.overdue > 0 && <> · <b className="neg">overdue {money(st.open.overdue)}</b></>}</span></h4>
              <div className="tablewrap"><table className="table compact">
                <thead><tr><th>{isCust ? "Invoice" : "Bill"}</th><th>Date</th><th>{isCust ? "Customer PO" : "Ref"}</th><th>Due</th><th>Status</th><th className="r">Amount</th><th className="r">Paid</th><th className="r">Balance</th></tr></thead>
                <tbody>{st.open.items.map((i) => (
                  <tr key={i.id} className={i.days_overdue > 0 ? "row-late" : ""}>
                    <td><Link to={`/${isCust ? "invoices" : "bills"}/${i.id}`}><b>{i.number}</b></Link>{i.job_number && <div className="muted small">{i.job_number}</div>}</td>
                    <td className="nowrap">{fmtDate(i.date)}</td><td>{i.po || "—"}</td><td className="nowrap">{i.due_date ? fmtDate(i.due_date) : "on receipt"}</td>
                    <td>{i.days_overdue > 0 ? <span className="badge red">{i.days_overdue} day{i.days_overdue === 1 ? "" : "s"} overdue</span> : i.due_in ? <span className="muted small">due in {i.due_in} day{i.due_in === 1 ? "" : "s"}</span> : <span className="badge amber">due today</span>}</td>
                    <td className="r">{money(i.total)}</td><td className="r">{i.paid ? money(i.paid) : "—"}</td><td className="r"><b>{money(i.balance)}</b></td>
                  </tr>
                ))}</tbody>
              </table></div>
              <div className="aging-strip">{[["Not due", "not_due"], ["1-30 days", "1-30"], ["31-60", "31-60"], ["61-90", "61-90"], ["90+", "90+"]].map(([l, k]) => (
                <div key={k} className={k !== "not_due" && st.open.aging[k] > 0 ? "late" : ""}><small>{l}</small><b>{money(st.open.aging[k])}</b></div>
              ))}</div>
            </div>
          )}
          <div className="stmt-sum">
            <div className="stat"><small>Opening</small><b>{money(st.opening)}</b></div>
            <div className="stat"><small>{isCust ? "Invoiced" : "Billed"}</small><b>{money(st.charges)}</b></div>
            <div className="stat"><small>{isCust ? "Received" : "Paid"}</small><b>{money(st.payments - (st.credits || 0))}</b></div>
            {st.credits > 0 && <div className="stat"><small>{isCust ? "Credit notes (returns)" : "Vendor credits (returns)"}</small><b>{money(st.credits)}</b></div>}
            <div className="stat"><small>Closing balance</small><b className={st.closing > 0 ? "neg" : st.closing < 0 ? "pos" : ""}>{money(st.closing)}</b><span className="muted">{st.closing < 0 ? (isCust ? "we owe them (credit / advance)" : "they owe us (return / advance)") : st.closing > 0 ? (isCust ? "receivable" : "payable") : "settled"}</span></div>
          </div>
          <div className="tablewrap"><table className="table compact">
            <thead><tr><th>Date</th><th>Transaction</th><th>Details</th><th className="r">{isCust ? "Invoice" : "Bill"}</th><th className="r">{isCust ? "Payment / credit" : "Paid / credit"}</th><th className="r">Balance</th></tr></thead>
            <tbody>
              <tr><td>{st.from && st.from !== "0000-01-01" ? fmtDate(st.from) : ""}</td><td colSpan={4}><i>Opening balance</i></td><td className="r">{money(st.opening)}</td></tr>
              {st.rows.map((r, i) => (
                <tr key={i}><td>{fmtDate(r.date)}</td><td>{r.type === "payment" || (r.type === "refund" && r.source === "payment") ? <Link to={`/payments/${r.id}`}>{r.number}</Link> : r.type === "refund" ? r.number : <Link to={`/${KIND[r.type].path}/${r.id}`}>{r.number}</Link>}</td><td className="muted">{r.details}</td>
                  <td className="r">{r.charge ? money(r.charge) : ""}</td><td className="r">{r.payment ? money(r.payment) : ""}</td><td className="r"><b>{money(r.balance)}</b></td></tr>
              ))}
            </tbody>
            <tfoot><tr><td colSpan={3}>Closing balance</td><td className="r">{money(st.charges)}</td><td className="r">{money(st.payments)}</td><td className="r">{money(st.closing)}</td></tr></tfoot>
          </table></div>
        </>
      )}</Loading>
    </section>
  );
}

export function ContactView() {
  const { id } = useParams();
  const state = useLoad(`/contacts/${id}`);
  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useState("transactions");
  const nav = useNavigate();
  const toast = useToast();
  const { can } = useAuth();
  const del = async (c) => {
    if (!confirm(`Delete ${c.name}?`)) return;
    try { await api(`/contacts/${c.id}`, { method: "DELETE" }); toast("Deleted"); nav(c.type === "customer" ? "/customers" : "/suppliers"); } catch (x) { toast(x.message, "err"); }
  };
  return (
    <Loading state={state}>{(c) => {
      const isCust = c.type === "customer";
      const outstanding = c.documents.filter((d) => ["invoice", "bill"].includes(d.kind) && d.status === "open").reduce((a, d) => a + d.total - d.paid, 0);
      return (
        <>
          <PageHead title={c.name} sub={`${isCust ? "Customer" : "Supplier"}${c.company ? " · " + c.company : ""}`}>
            {isCust && can("sales.write") && <Link className="btn primary" to={`/quotes/new?enquiry=1&contact=${c.id}`}>+ Enquiry</Link>}
            {isCust && can("sales.write") && <Link className="btn" to={`/jobs/new?customer=${c.id}`}>+ Job</Link>}
            {!isCust && can("buy") && <Link className="btn primary" to={`/bills/new?contact=${c.id}`}>+ Supplier bill</Link>}
            {can("money") && <Link className="btn primary" to={`/payments/new?direction=${isCust ? "in" : "out"}&contact=${c.id}`}>{isCust ? "Receive payment / advance" : "Pay supplier / advance"}</Link>}
            {can(isCust ? "sales.write" : "ops.write") && <button className="btn" onClick={() => setEditing(true)}>Edit</button>}
            {can(isCust ? "sales.write" : "ops.write") && <button className="btn ghost danger" onClick={() => del(c)}>Delete</button>}
          </PageHead>
          <div className="grid-2">
            <section className="card">
              <dl className="kv">
                <dt>Phone</dt><dd>{c.phone || "—"}{c.phone && <a className="wa" href={`https://wa.me/${c.phone.replace(/\D/g, "").replace(/^0/, "92")}`} target="_blank" rel="noreferrer">WhatsApp</a>}</dd>
                <dt>Email</dt><dd>{c.email || "—"}</dd><dt>Address</dt><dd>{c.address || "—"}</dd><dt>NTN</dt><dd>{c.ntn || "—"}</dd><dt>Notes</dt><dd>{c.notes || "—"}</dd>
              </dl>
            </section>
            {!c.money_hidden && <section className="card stat big"><small>{isCust ? "They owe you" : "You owe them"}</small><b className={outstanding > 0 ? "neg" : ""}>{money(outstanding)}</b>
              {c.credits > 0 && <span className="pos">{isCust ? "Customer's credit / advance with us (unused):" : "Supplier owes us (returns / advance, not yet refunded or adjusted):"} <b>{money(c.credits)}</b></span>}
              {c.credits > 0 && outstanding > 0 && <span className="muted small">Open an {isCust ? "invoice" : "bill"} and use "Apply credits" to adjust it.</span>}
              {c.credit && <span className={c.credit.over ? "neg small" : "muted small"}>Credit limit {money(c.credit.limit)} · used {money(c.credit.owed)}</span>}
              {(c.payment_terms_days ?? null) !== null && <span className="muted small">Terms: {c.payment_terms_days} days</span>}</section>}
          </div>
          <div className="tabs">{[["transactions", "Transactions"], ...(c.money_hidden ? [] : [["statement", "Statement / ledger"]]), ...(c.payments.length ? [["payments", `Payments (${c.payments.length})`]] : [])].map(([k, l]) => <button key={k} className={tab === k ? "active" : ""} onClick={() => setTab(k)}>{l}</button>)}</div>
          {tab === "statement" && <Statement contactId={c.id} isCust={isCust} />}
          {tab === "payments" && (
            <section className="card flush"><table className="table">
              <thead><tr><th>Date</th><th>Number</th><th>Mode</th><th>Reference</th><th className="r">Amount</th><th className="r">Unused</th></tr></thead>
              <tbody>{c.payments.map((p) => <tr key={p.id} className={can("money") ? "click" : ""} onClick={() => can("money") && nav(`/payments/${p.id}`)}><td>{fmtDate(p.date)}</td><td><b>{p.number}</b></td><td>{p.mode}</td><td className="muted">{p.reference}</td><td className="r">{money(p.amount)}</td><td className={`r ${p.unused > 0 ? "pos" : "muted"}`}>{p.unused > 0 ? money(p.unused) : "—"}</td></tr>)}</tbody>
            </table></section>
          )}
          {tab === "transactions" && c.jobs.length > 0 && (
            <section className="card flush"><h3 className="pad">Jobs</h3>
              <table className="table"><tbody>{c.jobs.map((j) => <tr key={j.id} className="click" onClick={() => nav(`/jobs/${j.id}`)}><td><b>{j.number}</b></td><td><Badge status={j.ops_status} /></td><td>{fmtDate(j.required_date)}</td><td className="muted">{j.closed ? "closed" : ""}</td></tr>)}</tbody></table>
            </section>
          )}
          {tab === "transactions" && <section className="card flush">
            <h3 className="pad">Documents</h3>
            {c.documents.length === 0 ? <p className="muted pad">No transactions yet.</p> : (
              <table className="table"><thead><tr><th>Date</th><th>Type</th><th>Number</th><th>Status</th><th className="r">Total</th><th className="r">Balance</th></tr></thead>
                <tbody>{c.documents.map((d) => (
                  <tr key={d.id} className="click" onClick={() => nav(`/${KIND[d.kind].path}/${d.id}`)}>
                    <td>{fmtDate(d.date)}</td><td>{KIND[d.kind].label}</td><td>{d.number}</td><td><Badge status={d.display_status} /></td><td className="r">{d.kind === "dc" ? "" : money(d.total)}</td>
                    <td className="r">{["invoice", "bill"].includes(d.kind) && d.status === "open" && d.paid !== undefined ? money(d.total - d.paid) : ""}</td>
                  </tr>
                ))}</tbody></table>
            )}
          </section>}
          <Comments entity="contact" id={c.id} />
          <Activity entity="contact" id={c.id} />
          {editing && <ContactForm type={c.type} initial={c} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); state.reload(); }} />}
        </>
      );
    }}</Loading>
  );
}
