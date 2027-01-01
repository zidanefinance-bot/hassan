import React, { useState, useEffect } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, Badge, Field, fmtDate, KIND, label, Loading, Modal, money, num, PageHead, today, useAuth, useLoad, useToast, SHOW_AS_OPTIONS } from "../lib.jsx";
import { ItemName } from "../components/ItemHistory.jsx";
import ShareButton from "../components/ShareButton.jsx";
import { CompanyBadge, companyProfile } from "../components/Company.jsx";
import AccountSelect from "../components/AccountSelect.jsx";
import { AllocationTable, ApplyCreditsModal, RefundModal } from "./Payments.jsx";
import { PdcForm } from "./Pdcs.jsx";
import Attachments from "../components/Attachments.jsx";
import Comments from "../components/Comments.jsx";
import Activity from "../components/Activity.jsx";

const WRITE = { quote: ["sales.write"], invoice: ["sales.write"], dc: ["sales.write"], credit_note: ["sales.write"], po: ["ops.write", "buy"], bill: ["ops.write", "buy"], vendor_credit: ["ops.write"] };
const ATTACH_LABELS = { quote: ["Customer enquiry", "Customer PO"], invoice: ["Customer PO", "Submission receipt"], dc: ["Signed DC", "Gate pass"], credit_note: ["Return note"], po: ["Supplier quotation"], bill: ["Supplier bill photo", "Delivery note"], vendor_credit: ["Return note"] };

export function PaymentModal({ doc, onClose, onSaved }) {
  // the withholding this invoice expects fills the two tax boxes, and the cash box is the balance less them
  const wo = doc.kind === "invoice" && doc.wht_outstanding ? doc.wht_outstanding : { income: 0, sales: 0 };
  const [p, setP] = useState({ amount: Math.round(Math.max(0, doc.balance - wo.income - wo.sales) * 100) / 100, wht_income: wo.income || "", wht_sales: wo.sales || "", date: today(), mode: "bank", account_id: "", reference: "", notes: "" });
  const withheld = (Number(p.wht_income) || 0) + (Number(p.wht_sales) || 0);
  const settles = Math.round(((Number(p.amount) || 0) + withheld) * 100) / 100;
  // the customer kept some tax: what reaches the bank is the balance less that
  const setTax = (k, v) => setP((x) => {
    const next = { ...x, [k]: v };
    const w = (Number(next.wht_income) || 0) + (Number(next.wht_sales) || 0);
    return Number(x.amount) + ((Number(x.wht_income) || 0) + (Number(x.wht_sales) || 0)) === doc.balance ? { ...next, amount: Math.round((doc.balance - w) * 100) / 100 } : next;
  });
  const [err, setErr] = useState("");
  const save = async (e) => {
    e.preventDefault();
    try { await api("/payments", { method: "POST", body: { ...p, direction: doc.kind === "invoice" ? "in" : "out", document_id: doc.id } }); onSaved(); } catch (x) { setErr(x.message); }
  };
  const bind = (k) => ({ value: p[k], onChange: (e) => setP({ ...p, [k]: e.target.value }) });
  return (
    <Modal title={doc.kind === "invoice" ? `Receive payment · ${doc.number}` : `Pay supplier · ${doc.number}`} onClose={onClose}>
      <form className="form" onSubmit={save}>
        <p className="muted">Balance due: <b>{money(doc.balance)}</b>{settles > doc.balance && <><br /><span className="pos">{money(settles - doc.balance)} extra will be kept as {doc.kind === "invoice" ? "the customer's" : "an"} advance.</span></>}</p>
        <div className="row-2">
          <Field label={doc.kind === "invoice" ? "Income tax they withheld (Rs)" : "Income tax we withheld (Rs)"} hint="WHT deducted at source"><input type="number" step="0.01" min="0" value={p.wht_income} onChange={(e) => setTax("wht_income", e.target.value)} /></Field>
          <Field label={doc.kind === "invoice" ? "Sales tax they withheld (Rs)" : "Sales tax we withheld (Rs)"}><input type="number" step="0.01" min="0" value={p.wht_sales} onChange={(e) => setTax("wht_sales", e.target.value)} /></Field>
        </div>
        <div className="row-2"><Field label={withheld ? "Received in bank / cash (Rs)" : "Amount (Rs)"} hint={withheld ? `Settles ${money(settles)} of the invoice` : null}><input type="number" step="0.01" {...bind("amount")} required autoFocus /></Field><Field label="Date"><input type="date" {...bind("date")} /></Field></div>
        <div className="row-2">
          <Field label="Mode"><select {...bind("mode")}><option value="bank">Bank transfer</option><option value="cash">Cash</option><option value="cheque">Cheque</option><option value="online">Online / wallet</option></select></Field>
          <Field label={doc.kind === "invoice" ? "Received into *" : "Paid from *"}><AccountSelect value={p.account_id} mode={p.mode} onChange={(v) => setP((x) => ({ ...x, account_id: v }))} /></Field>
        </div>
        <div className="row-2"><Field label="Reference"><input {...bind("reference")} placeholder="Bank / cheque # / transaction ID" /></Field><Field label="Notes"><input {...bind("notes")} /></Field></div>
        {err && <div className="form-error">{err}</div>}
        <div className="form-actions"><button type="button" className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary">Record payment</button></div>
      </form>
    </Modal>
  );
}

function SignModal({ doc, onClose, onSaved }) {
  const [s, setS] = useState({ name: "", date: today() });
  const [err, setErr] = useState("");
  return (
    <Modal title={`Signed receiving · ${doc.number}`} onClose={onClose}>
      <form className="form" onSubmit={async (e) => { e.preventDefault(); try { await api(`/documents/${doc.id}/sign`, { method: "POST", body: s }); onSaved(); } catch (x) { setErr(x.message); } }}>
        <p className="muted">Record who received the goods at {doc.contact.name}. Keep the signed/stamped copy on file.</p>
        <div className="row-2"><Field label="Received by (name / designation)"><input value={s.name} onChange={(e) => setS({ ...s, name: e.target.value })} required autoFocus /></Field>
          <Field label="Date received"><input type="date" value={s.date} onChange={(e) => setS({ ...s, date: e.target.value })} /></Field></div>
        {err && <div className="form-error">{err}</div>}
        <div className="form-actions"><button type="button" className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary">Mark signed</button></div>
      </form>
    </Modal>
  );
}

function JobBagsModal({ doc, onClose, onCreated }) {
  const [bags, setBags] = useState(doc.bags || 1);
  const [err, setErr] = useState("");
  const submit = async (e) => {
    e.preventDefault();
    try { onCreated(await api(`/documents/${doc.id}/job`, { method: "POST", body: { bags: Number(bags) } })); }
    catch (x) { setErr(x.message); }
  };
  return (
    <Modal title={`Create Job · ${doc.number}`} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <p className="muted">This quote was priced per bag ({doc.kit_name || "ration kit"}). How many bags did the customer confirm?</p>
        <Field label="Bags"><input type="number" min="1" step="1" value={bags} onChange={(e) => setBags(e.target.value)} required autoFocus /></Field>
        {err && <div className="form-error">{err}</div>}
        <div className="form-actions"><button type="button" className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!(Number(bags) > 0)}>Create Job</button></div>
      </form>
    </Modal>
  );
}

// a ration document shown as bags: one line for N bags, then what one bag holds (same rule as server/ration.js bagView)
export function bagView(d) {
  if (!(d.bags > 0) || d.show_as === "items" || ["po", "bill", "vendor_credit"].includes(d.kind)) return null;
  const r2 = (n) => Math.round(n * 100) / 100;
  const net = r2(d.lines.reduce((s, l) => s + l.amount, 0));
  return { bags: d.bags, kit_name: d.kit_name || "Ration bag", rate_per_bag: r2(net / d.bags), amount: net, item_rates: !["bags_total", "bag_only"].includes(d.show_as), show_contents: d.show_as !== "bag_only",
    contents: d.lines.map((l) => ({ ...l, per_bag: r2(l.qty / d.bags), amount_per_bag: r2(l.amount / d.bags) })) };
}

function waText(d, company) {
  const isDc = d.kind === "dc";
  const bag = bagView(d);
  const lines = bag
    ? `${bag.kit_name}: ${num(bag.bags)} bags${isDc ? "" : ` × ${money(bag.rate_per_bag)} = ${money(bag.amount)}`}${bag.show_contents ? `\nEach bag contains:\n${bag.contents.map((l) => `• ${l.item_name || l.description} × ${num(l.per_bag)}${isDc || !bag.item_rates ? ` ${l.unit || ""}` : ` @ ${money(l.rate)}`}`).join("\n")}` : ""}`
    : d.lines.map((l) => `• ${l.item_name || l.description} × ${num(l.qty)}${isDc ? ` ${l.unit || ""}` : ` = ${money(l.amount)}`}`).join("\n");
  const head = `Assalam o Alaikum ${d.contact.name},\n\n${KIND[d.kind].label} ${d.number} from ${company.name}\nDate: ${fmtDate(d.date)}${d.due_date ? `\nDue: ${fmtDate(d.due_date)}` : ""}${d.job?.customer_po_number ? `\nCustomer PO: ${d.job.customer_po_number}` : ""}${d.linked_numbers?.length ? `\n${d.kind === "dc" ? "Invoice" : "DC"}: ${d.linked_numbers.join(", ")}` : ""}`;
  const credited = (d.payments || []).filter((p) => p.source === "credit").reduce((t, p) => t + p.amount, 0);
  const cashPaid = Math.round(((d.paid || 0) - credited) * 100) / 100;
  const tail = isDc ? "" : `\n\nTotal: ${money(d.total)}${d.paid ? `${credited ? `\nLess ${d.kind === "bill" ? "vendor credit" : "credit note"}: ${money(credited)}` : ""}${cashPaid > 0.004 ? `\nPaid: ${money(cashPaid)}` : ""}\nBalance: ${money(d.balance)}` : ""}`;
  return `${head}\n\n${lines}${tail}\n\n${[company.phone, company.website].filter(Boolean).join(" · ")}`;
}

function EmailModal({ doc, onClose, onSent }) {
  const [to, setTo] = useState(doc.contact?.email || "");
  const [message, setMessage] = useState("");
  const [withDc, setWithDc] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const setup = useLoad("/setup-status");
  // an invoice made from a Job can carry that Job's issued DC in the same email
  const jobDocs = useLoad(doc.job_id && doc.kind === "invoice" ? `/jobs/${doc.job_id}` : null);
  const dcs = (jobDocs.data?.documents || []).filter((x) => x.kind === "dc" && ["issued", "signed"].includes(x.status));
  const send = async (e) => {
    e.preventDefault(); setBusy(true); setErr("");
    try { onSent(await api(`/documents/${doc.id}/email`, { method: "POST", body: { to, message: message || undefined, with: withDc ? dcs.map((x) => x.id) : [] } })); }
    catch (x) { setErr(x.message); setBusy(false); }
  };
  return (
    <Modal title={`Email ${doc.number}`} onClose={onClose}>
      {setup.data && !setup.data.email_out ? <div className="form"><p>Email isn't set up on the server yet. A director can add the SMTP settings (see SETUP-AI-EMAIL.md). Until then use Print / PDF or WhatsApp.</p><div className="form-actions"><button className="btn" onClick={onClose}>Close</button></div></div> : (
        <form className="form" onSubmit={send}>
          <Field label="To" hint="Separate several addresses with commas"><input value={to} onChange={(e) => setTo(e.target.value)} required placeholder="accounts@customer.com" /></Field>
          <Field label="Message (optional)" hint="Leave empty for a standard message with the amount and due date"><textarea rows={3} value={message} onChange={(e) => setMessage(e.target.value)} /></Field>
          {dcs.length > 0 && <label className="check"><input type="checkbox" checked={withDc} onChange={(e) => setWithDc(e.target.checked)} /> Also attach {dcs.map((x) => x.number).join(", ")}</label>}
          <p className="muted small">The {doc.kind === "dc" ? "challan" : "document"} goes as a PDF attachment.{doc.kind === "invoice" && !doc.submitted_date ? " The invoice will be marked as submitted to the customer." : ""}</p>
          {err && <div className="form-error">{err}</div>}
          <div className="form-actions"><button type="button" className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" disabled={busy}>{busy ? "Sending…" : "Send"}</button></div>
        </form>
      )}
    </Modal>
  );
}

export default function DocumentView({ kind }) {
  const K = KIND[kind];
  const { id } = useParams();
  const { can } = useAuth();
  const state = useLoad(`/documents/${id}`);
  const settings = useLoad("/settings");
  const [modal, setModal] = useState(null);
  const [allocDocs, setAllocDocs] = useState(null);
  const [allocValues, setAllocValues] = useState({});
  const nav = useNavigate();
  const toast = useToast();
  const act = async (fn, msg) => { try { const r = await fn(); if (msg) toast(msg); state.reload(); return r; } catch (x) { toast(x.message, "err"); } };
  const post = (path, body, msg) => act(() => api(`/documents/${id}${path}`, { method: "POST", body }), msg);
  const writer = WRITE[kind].some(can);
  // the browser's own "Print / PDF" (window.print) names the saved file after document.title, which this
  // app otherwise hardcodes to "Zidane Books" (see Notifications.jsx) -- so every downloaded quote/invoice/DC/bill
  // PDF came out named "Zidane Books.pdf" with no way to tell them apart. Swap it to the document number while
  // this page is open, and put the app's title back on the way out.
  useEffect(() => {
    if (!state.data) return;
    const prev = document.title;
    document.title = state.data.number;
    window.__docTitleLock = true; // tell Notifications.jsx's 45s poll to leave the title alone for now
    return () => { window.__docTitleLock = false; document.title = prev; };
  }, [state.data?.number]);


  return (
    <Loading state={state}>{(d) => {
      const company = companyProfile(settings.data, d.company), isPak = d.company === "pak";
      const isMoney = ["invoice", "bill"].includes(kind);
      const isCredit = ["credit_note", "vendor_credit"].includes(kind);
      const isDc = kind === "dc";
      const bag = bagView(d);
      const editable = writer && !["void", "converted", "billed", "signed"].includes(d.status) && (!d.verified_at || can("admin"));
      const phone = d.contact.phone?.replace(/\D/g, "").replace(/^0/, "92");
      return (
        <>
          <PageHead title={<>{d.number}<CompanyBadge company={d.company} />{K.contact === "customer" && (d.job?.customer_po_number || (d.reference && d.reference !== d.job?.number && d.reference)) && <span className="po-tag">PO {d.job?.customer_po_number || d.reference}</span>} <Badge status={d.display_status} />{d.verified_at && <span className="badge green">verified</span>}{d.submitted_date && <span className="badge blue">submitted</span>}{isCredit && d.status === "open" && d.balance > 0 && <span className="badge green">{money(d.balance)} unused</span>}</>}
            sub={`${K.label} · ${d.contact.name}${d.job ? ` · ${d.job.number}` : ""}`}>
            {writer && kind === "quote" && d.status === "enquiry" && <button className="btn primary" onClick={() => post("/status", { status: "sent" }, "Marked sent")}>Rates added, mark sent</button>}
            {writer && kind === "quote" && d.status === "sent" && <><button className="btn" onClick={() => post("/status", { status: "accepted" }, "Customer confirmed")}>Customer confirmed</button><button className="btn" onClick={() => post("/status", { status: "declined" }, "Marked declined")}>Declined</button></>}
            {writer && kind === "quote" && ["sent", "accepted", "draft"].includes(d.status) && <button className="btn primary" onClick={async () => { if (d.bags > 0) { setModal("job-bags"); return; } const r = await post("/job", {}, "Job created and sent to Operations"); if (r) nav(`/jobs/${r.id}`); }}>Create Job</button>}
            {writer && d.status === "draft" && kind !== "quote" && <button className="btn primary" onClick={() => post("/status", { status: { invoice: "open", bill: "open", po: "issued", dc: "issued", credit_note: "open", vendor_credit: "open" }[kind] }, "Issued")}>Issue</button>}
            {can("money") && isCredit && d.status === "open" && d.balance > 0 && <button className="btn primary" onClick={() => api(`/contacts/${d.contact_id}/open-documents`).then(setAllocDocs)}>Apply to {kind === "credit_note" ? "invoices" : "bills"}</button>}
            {can("money") && isCredit && d.status === "open" && d.balance > 0 && <button className="btn" onClick={() => setModal("refund")}>Refund</button>}
            {kind === "invoice" && d.status === "open" && can("sales.write") && <Link className="btn" to={`/credit-notes/new?from=${id}`}>Credit note</Link>}
            {kind === "bill" && d.status === "open" && can("ops.write") && <Link className="btn" to={`/vendor-credits/new?from=${id}`}>Vendor credit</Link>}
            {writer && isDc && d.status === "issued" && <button className="btn primary" onClick={() => setModal("sign")}>Mark signed / received</button>}
            {writer && kind === "invoice" && d.status === "open" && !d.submitted_date && <button className="btn" onClick={() => post("/submit", { date: today() }, "Marked submitted to customer")}>Mark submitted</button>}
            {can("verify") && isMoney && d.status === "open" && !d.verified_at && <button className="btn primary" onClick={() => post("/verify", {}, "Verified")}>Verify</button>}
            {can("money") && isMoney && d.status === "open" && d.balance > 0 && <button className="btn primary" onClick={() => setModal("pay")}>{kind === "invoice" ? "Receive payment" : "Pay supplier"}</button>}
            {can("money") && isMoney && d.status === "open" && d.balance > 0 && d.credits.length > 0 && <button className="btn" onClick={() => setModal("credits")}>Apply credits ({money(d.credits.reduce((a, c) => a + c.unused, 0))})</button>}
            {writer && kind === "po" && d.status === "issued" && <button className="btn primary" onClick={async () => { const r = await post("/convert", {}, "Bill created"); if (r) nav(`/bills/${r.id}`); }}>Convert to bill</button>}
            {writer && kind === "po" && ["draft", "issued"].includes(d.status) && <button className="btn ghost danger" onClick={() => confirm(`Cancel ${d.number}? Its items go back to "not on PO yet" in What to buy. Tell the supplier too.`) && post("/status", { status: "cancelled" }, "PO cancelled")}>Cancel PO</button>}
            {writer && kind === "po" && d.status === "cancelled" && <button className="btn ghost" onClick={() => post("/status", { status: "draft" }, "Opened again as a draft")}>Open again</button>}
            {editable && <Link className="btn" to={`/${K.path}/${id}/edit`}>Edit</Link>}
            {writer && <button className="btn" onClick={async () => { const r = await post("/clone", {}, "Copied as a new draft"); if (r) nav(`/${K.path}/${r.id}/edit`); }}>Copy</button>}
            {d.bags > 0 && writer && !["po", "bill", "vendor_credit"].includes(kind) && (
              <select className="show-as" value={d.show_as || "bags"} title="How the customer sees it" onChange={(e) => act(() => api(`/documents/${d.id}/show-as`, { method: "POST", body: { show_as: e.target.value } }), "Customer view changed")}>
                {SHOW_AS_OPTIONS(isDc).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            )}
            {kind === "bill" && can("money") && d.status === "open" && d.balance > 0 && <button className="btn" onClick={() => setModal("pdc")}>Give PDC cheque</button>}
            <button className="btn" onClick={() => window.print()}>Print / PDF</button>
            {kind === "po" && d.status !== "cancelled" && <a className="btn" href={`/api/documents/${d.id}/receiving-slip.pdf`} target="_blank" rel="noreferrer" title="For the store: items and quantities to expect, no rates">🖨 Receiving slip</a>}
            {kind === "po" && d.status !== "cancelled" && <ShareButton url={`/api/documents/${d.id}/receiving-slip.pdf`} title={`Receiving slip ${d.number}`} text={`Goods coming: ${d.number} · ${d.contact?.name || ""}`} label="Share slip" />}
            {kind === "invoice" && d.customer_po_files > 0 && <a className="btn" href={`/api/documents/${d.id}/pdf?with_po=1`} target="_blank" rel="noreferrer" title="One PDF: the invoice, then the customer's PO, to print both together">🖨 Invoice + Customer PO</a>}
            <ShareButton url={`/api/documents/${d.id}/pdf`} title={`${KIND[kind].label} ${d.number}`} text={`${KIND[kind].label} ${d.number} · ${d.contact?.name || ""}`} />
            {writer && !["draft", "void", "enquiry"].includes(d.status) && <button className="btn" onClick={() => setModal("email")}>Email</button>}
            {phone && <a className="btn wa-btn" href={`https://wa.me/${phone}?text=${encodeURIComponent(waText(d, company))}`} target="_blank" rel="noreferrer">WhatsApp</a>}
            {writer && ["open", "issued"].includes(d.status) && !(d.paid > 0) && (!d.verified_at || can("admin")) && ["invoice", "bill", "dc", "credit_note", "vendor_credit"].includes(kind) && (!isCredit || d.balance === undefined || d.balance === d.total) && <button className="btn ghost danger" onClick={() => confirm(`Void ${d.number}?${isDc || kind === "bill" ? " Stock will be reversed." : ""}`) && post("/status", { status: "void" }, "Voided")}>Void</button>}
            {writer && !(d.paid > 0) && d.status !== "converted" && d.status !== "billed" && ((!d.verified_at && d.status !== "signed") || can("admin")) && <button className="btn ghost danger" onClick={async () => { if (confirm(`Delete ${d.number}?`)) { if (await act(() => api(`/documents/${id}`, { method: "DELETE" }), "Deleted")) nav(`/${K.path}`); } }}>Delete</button>}
          </PageHead>
          {d.credit_status?.over && <div className="form-error no-print">Over credit limit: customer owes {money(d.credit_status.owed)}, limit {money(d.credit_status.limit)}. Only a director can issue this invoice.</div>}
          <p className="muted links">
            {(() => {
              // a PO / bill bought for several Jobs: name every Job, not just the document's own
              const more = [...new Map((d.lines || []).filter((l) => l.job_id && l.job_number && l.job_id !== d.job?.id).map((l) => [l.job_id, l.job_number])).entries()];
              if (!d.job && !more.length) return null;
              const all = [...(d.job ? [[d.job.id, d.job.number]] : []), ...more];
              return <>{all.length > 1 ? "Jobs" : "Job"} {all.map(([jid, n], i) => <React.Fragment key={jid}>{i > 0 && ", "}<Link to={`/jobs/${jid}`}>{n}</Link></React.Fragment>)}{d.job?.customer_po_number && !["po", "bill", "vendor_credit"].includes(kind) ? ` (PO ${d.job.customer_po_number})` : ""}. </>;
            })()}
            {d.related?.length > 0 && <>Same Job: {d.related.map((r, i) => <React.Fragment key={r.id}>{i > 0 && ", "}<Link to={`/${KIND[r.kind].path}/${r.id}`}>{r.number}</Link> <span className="small">({label(r.status)})</span></React.Fragment>)}. </>}
            {d.source && <>Created from <Link to={`/${KIND[d.source.kind].path}/${d.source.id}`}>{d.source.number}</Link>. </>}
            {d.children.map((c) => <span key={c.id}>Converted to <Link to={`/${KIND[c.kind].path}/${c.id}`}>{c.number}</Link>. </span>)}
            {d.verified_at && <>Verified by {d.verified_by_name}. </>}
            {d.submitted_date && <>Submitted to customer on {fmtDate(d.submitted_date)}. </>}
            {d.signed_at && <>Received by {d.signed_by_name} on {fmtDate(d.signed_at)}. </>}
          </p>

          {d.pdcs?.length > 0 && <div className="pdc-on-bill no-print">✎ PDC given: {d.pdcs.map((p) => <Link key={p.id} to={`/pdcs?open=${p.id}`} style={{ marginRight: 12 }}>cheque {p.cheque_no} · {money(p.amount)} · dated {fmtDate(p.cheque_date)}</Link>)} Don't pay this bill again.</div>}
          <article className="paper">
            <header className="paper-head">
              <div>{isPak ? (company.logo ? <img src={company.logo} alt="" className="paper-logo" style={{ height: "auto", maxHeight: 64, maxWidth: 200 }} /> : <h2 className="paper-co" style={{ color: company.color || "#007A3F" }}>{company.name}</h2>) : <img src="/logo.svg" alt="" className="paper-logo" />}<div className="muted small">{company.address}{company.address && <br />}{[company.phone, company.email].filter(Boolean).join(" · ")}{company.ntn && <><br />NTN {company.ntn}{company.strn && ` · STRN ${company.strn}`}</>}</div></div>
              <div className="r"><h2 style={isPak ? { color: company.color || "#007A3F" } : undefined}>{(kind === "quote" && d.status === "enquiry" ? "Enquiry" : K.label).toUpperCase()}</h2><b>{d.number}</b>
                <div className="muted small">Date: {fmtDate(d.date)}{d.kind === "invoice" && !d.submitted_date && d.credit_days != null ? <><br />Payment: {d.credit_days ? `${d.credit_days} days from receipt` : "on receipt"}</> : d.due_date && <><br />Due: {fmtDate(d.due_date)}{d.kind === "invoice" && d.credit_days != null && <span className="no-print muted"> ({d.credit_days} days from submission)</span>}</>}{d.reference && d.reference !== d.job?.customer_po_number && <><br />Ref: {d.reference}</>}{d.job?.customer_po_number && <><br />Customer PO: {d.job.customer_po_number}</>}{d.linked_numbers?.length > 0 && <><br />{kind === "dc" ? "Invoice" : "DC"}: {d.linked_numbers.join(", ")}</>}</div></div>
            </header>
            <div className="paper-to"><small className="muted">{K.contact === "customer" ? (isDc ? "Deliver to" : "Bill to") : "Supplier"}</small><b>{d.contact.name}</b>
              {K.contact === "customer" && !d.contact.address && <Link className="no-print small neg" to={`/contacts/${d.contact.id}`}>⚠ Is customer ka address Books mein nahi hai: yahan add karein, phir invoice pe aayega</Link>}
              <div className="muted small">{d.contact.company}{(d.deliver_to || d.job?.delivery_location || d.contact.address) && <><br /><span className="pre">{isDc && (d.deliver_to || d.job?.delivery_location) ? `At: ${d.deliver_to || d.job.delivery_location}` : d.contact.address}</span></>}{(d.contact.phone || (!isDc && d.contact.email)) && <><br />{[d.contact.phone, !isDc && d.contact.email].filter(Boolean).join(" · ")}</>}{(d.contact.ntn || (!isDc && d.contact.strn)) && <><br />{[d.contact.ntn && `NTN ${d.contact.ntn}`, !isDc && d.contact.strn && `STRN ${d.contact.strn}`].filter(Boolean).join(" · ")}</>}</div></div>
            {bag ? (
              <>
                <table className="table paper-lines">
                  <thead><tr><th>#</th><th>Item</th><th className="r">Qty</th>{!isDc && <><th className="r">Rate per bag</th><th className="r">Amount</th></>}</tr></thead>
                  <tbody><tr><td>1</td><td><b>{bag.kit_name}</b></td><td className="r">{num(bag.bags)} bags</td>{!isDc && <><td className="r">{money(bag.rate_per_bag)}</td><td className="r">{money(bag.amount)}</td></>}</tr></tbody>
                </table>
                {bag.show_contents && <>
                <h4 className="bag-sub">Each bag contains</h4>
                <table className="table compact paper-lines bag-contents">
                  <thead><tr><th>Item</th><th className="r">Per bag</th>{isDc ? <th className="r">Total</th> : bag.item_rates && <><th className="r">Rate</th><th className="r">Amount / bag</th></>}</tr></thead>
                  <tbody>{bag.contents.map((l) => <tr key={l.id}><td><ItemName id={l.item_id} name={l.item_name || l.description} /></td><td className="r">{num(l.per_bag)} {l.unit || ""}</td>{isDc ? <td className="r">{num(l.qty)} {l.unit || ""}</td> : bag.item_rates && <><td className="r">{money(l.rate)}</td><td className="r">{money(l.amount_per_bag)}</td></>}</tr>)}</tbody>
                  {!isDc && <tfoot><tr><td colSpan={bag.item_rates ? 3 : 1}>{bag.item_rates ? "One bag" : "Rate per bag"}</td><td className="r">{money(bag.rate_per_bag)}</td></tr></tfoot>}
                </table>
                </>}
              </>
            ) : (
            <table className="table paper-lines">
              <thead><tr><th>#</th><th>Item</th><th className="r">Qty</th>{!isDc && <><th className="r">Rate</th><th className="r">Disc</th><th className="r">Tax</th><th className="r">Amount</th></>}</tr></thead>
              <tbody>{d.lines.map((l, i) => (
                <tr key={l.id}><td>{i + 1}</td><td><ItemName id={l.item_id} name={l.item_name || l.description} />{l.job_number && <div className="small no-print"><Link to={`/jobs/${l.job_id}`}>for {l.job_number}</Link></div>}</td><td className="r">{num(l.qty)} {l.unit || ""}</td>
                  {!isDc && <><td className="r">{l.rate ? money(l.rate) : <span className="neg">pending</span>}</td><td className="r">{l.discount_pct ? `${l.discount_pct}%` : "—"}</td><td className="r">{l.tax_rate}%</td><td className="r">{money(l.amount)}</td></>}</tr>
              ))}</tbody>
            </table>
            )}
            {isDc ? (
              <div className="sign-row">
                <div><div className="sign-line" />Delivered by (Zidane)</div>
                <div><div className="sign-line">{d.signed_by_name}</div>Received by: name, sign & stamp</div>
              </div>
            ) : (
              <div className="doc-bottom">
                <div className="notes small">{d.notes && <p><b>Notes</b><br />{d.notes}</p>}{d.terms && <p><b>Terms</b><br />{d.terms}</p>}</div>
                <dl className="totals">
                  <dt>Subtotal</dt><dd>{money(d.subtotal)}</dd>
                  {d.discount_total > 0 && <><dt>Line discounts</dt><dd>− {money(d.discount_total)}</dd></>}
                  <dt>Tax</dt><dd>{money(d.tax_total)}</dd>
                  {d.doc_discount > 0 && <><dt>Discount</dt><dd>− {money(d.doc_discount)}</dd></>}
                  {d.charges > 0 && <><dt>{d.charges_label || "Charges"}</dt><dd>{money(d.charges)}</dd></>}
                  {d.adjustment !== 0 && <><dt>Round off</dt><dd>{d.adjustment > 0 ? "" : "− "}{money(Math.abs(d.adjustment))}</dd></>}
                  <dt className="grand">Total</dt><dd className="grand">{money(d.total)}</dd>
                  {isCredit && <><dt>Unused</dt><dd>{money(d.balance)}</dd></>}
                  {/* a credit note / vendor credit used here lowers what's owed; it is not money paid, so it gets its own line */}
                  {isMoney && d.paid > 0 && <>
                    {d.payments.filter((p) => p.source === "credit").map((p) => <React.Fragment key={p.allocation_id}><dt>Less: {kind === "bill" ? "vendor credit" : "credit note"} {p.number}</dt><dd>− {money(p.amount)}</dd></React.Fragment>)}
                    {(() => { const cash = Math.round((d.paid - d.payments.filter((p) => p.source === "credit").reduce((t, p) => t + p.amount, 0)) * 100) / 100; return cash > 0.004 ? <><dt>Paid</dt><dd>− {money(cash)}</dd></> : null; })()}
                    <dt className="grand">Balance due</dt><dd className="grand">{money(d.balance)}</dd></>}
                  {/* what the customer will keep as tax at source: the cash to expect is less than the balance */}
                  {kind === "invoice" && d.wht_outstanding && d.balance > 0 && (d.wht_outstanding.income + d.wht_outstanding.sales) > 0 && <>
                    {d.wht_outstanding.income > 0 && <><dt className="no-print">Less: income tax they'll withhold</dt><dd className="no-print">− {money(d.wht_outstanding.income)}</dd></>}
                    {d.wht_outstanding.sales > 0 && <><dt className="no-print">Less: sales tax they'll withhold</dt><dd className="no-print">− {money(d.wht_outstanding.sales)}</dd></>}
                    <dt className="no-print">Cash expected</dt><dd className="no-print"><b>{money(Math.max(0, d.balance - d.wht_outstanding.income - d.wht_outstanding.sales))}</b></dd></>}
                </dl>
              </div>
            )}
            {isDc && d.notes && <p className="small">{d.notes}</p>}
            {kind === "po" && settings.data?.poDeliveryNote && <p className="small" style={{ whiteSpace: "pre-line" }}><b>Delivery instructions</b><br />{settings.data.poDeliveryNote}</p>}
            {kind === "invoice" && <p className="computer-note small">This is a computer-generated document and does not require a signature.</p>}
            <footer className="paper-foot muted small">{settings.data?.invoiceFooter}</footer>
          </article>

          {isMoney && d.payments.length > 0 && (
            <section className="card flush no-print">
              <h3 className="pad">Payments &amp; credits</h3>
              <table className="table"><thead><tr><th>Payment</th><th>Paid on</th><th>Mode</th><th>Reference</th><th className="r">Applied here</th><th /></tr></thead>
                <tbody>{d.payments.map((p) => (
                  <tr key={p.allocation_id}><td>{p.source === "credit" ? <Link to={`/${KIND[p.credit_kind].path}/${p.id}`}>{p.number}</Link> : can("money") ? <Link to={`/payments/${p.id}`}>{p.number}</Link> : p.number}</td><td>{fmtDate(p.date)}</td><td>{p.mode}</td><td>{p.reference}</td><td className="r">{money(p.amount)}</td>
                    <td className="r">{can("money") && <button className="btn sm ghost danger" onClick={async () => { if (confirm("Unapply this payment? The amount goes back to the contact's advance.")) await act(() => api(`/allocations/${p.allocation_id}`, { method: "DELETE" }), "Unapplied"); }}>Unapply</button>}</td></tr>
                ))}</tbody></table>
            </section>
          )}
          {modal === "pay" && <PaymentModal doc={d} onClose={() => setModal(null)} onSaved={() => { setModal(null); toast("Payment recorded"); state.reload(); }} />}
          {isCredit && (d.applications.length > 0 || d.refunds.length > 0) && (
            <section className="card flush no-print">
              <h3 className="pad">Where this credit went</h3>
              <table className="table"><thead><tr><th>Used for</th><th>Date</th><th className="r">Amount</th><th /></tr></thead>
                <tbody>
                  {d.applications.map((a) => <tr key={`a${a.id}`}><td>Applied to <Link to={`/${KIND[a.kind].path}/${a.document_id}`}>{a.number}</Link></td><td>{fmtDate(a.date)}</td><td className="r">{money(a.amount)}</td>
                    <td className="r">{can("money") && <button className="btn sm ghost danger" onClick={() => act(() => api(`/allocations/${a.id}`, { method: "DELETE" }), "Unapplied")}>Unapply</button>}</td></tr>)}
                  {d.refunds.map((r) => <tr key={`r${r.id}`}><td>Refund {r.number} · {r.mode}{r.reference ? ` · ${r.reference}` : ""}</td><td>{fmtDate(r.date)}</td><td className="r">{money(r.amount)}</td>
                    <td className="r">{can("money") && <button className="btn sm ghost danger" onClick={() => confirm(`Delete refund ${r.number}?`) && act(() => api(`/refunds/${r.id}`, { method: "DELETE" }), "Refund deleted")}>Delete</button>}</td></tr>)}
                </tbody></table>
            </section>
          )}
          {allocDocs && (
            <section className="card form no-print">
              <AllocationTable docs={allocDocs} values={allocValues} setValues={setAllocValues} max={d.balance} />
              <div className="form-actions"><button className="btn ghost" onClick={() => { setAllocDocs(null); setAllocValues({}); }}>Cancel</button>
                <button className="btn primary" onClick={async () => { await act(() => api(`/documents/${id}/allocate`, { method: "POST", body: { allocations: Object.entries(allocValues).filter(([, v]) => Number(v) > 0).map(([document_id, amount]) => ({ document_id: Number(document_id), amount: Number(amount) })) } }), "Credit applied"); setAllocDocs(null); setAllocValues({}); }}>Apply</button></div>
            </section>
          )}
          <Attachments entity="document" id={d.id} labels={ATTACH_LABELS[kind] || []} />
          <Comments entity="document" id={d.id} />
          <Activity entity="document" id={d.id} />
          {modal === "refund" && <RefundModal source={{ credit_id: d.id }} number={d.number} unused={d.balance} onClose={() => setModal(null)} onSaved={() => { setModal(null); toast("Refund recorded"); state.reload(); }} />}
          {modal === "pdc" && <PdcForm preset={{ contact_id: d.contact_id, bill_id: d.id, amount: d.balance }} onClose={() => setModal(null)} onSaved={(pid) => { setModal(null); nav(`/pdcs?open=${pid}`); }} />}
          {modal === "credits" && <ApplyCreditsModal doc={d} onClose={() => setModal(null)} onSaved={() => { setModal(null); toast("Credits applied"); state.reload(); }} />}
          {modal === "email" && <EmailModal doc={d} onClose={() => setModal(null)} onSent={(r) => { setModal(null); toast(`Emailed to ${r.to}`); state.reload(); }} />}
          {modal === "sign" && <SignModal doc={d} onClose={() => setModal(null)} onSaved={() => { setModal(null); toast("Signed DC recorded. Job marked delivered."); state.reload(); }} />}
          {modal === "job-bags" && <JobBagsModal doc={d} onClose={() => setModal(null)} onCreated={(r) => { setModal(null); toast("Job created and sent to Operations"); nav(`/jobs/${r.id}`); }} />}
        </>
      );
    }}</Loading>
  );
}
