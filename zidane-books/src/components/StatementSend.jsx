// What to send a customer: just the overdue invoices, overdue + those due soon (a payment reminder), or the full
// statement of account. Download it or share it (WhatsApp…) from the phone.
import React, { useState } from "react";
import ShareButton from "./ShareButton.jsx";

export const SEND_OPTIONS = [
  ["overdue", "Overdue invoices only", "only=overdue"],
  ["due7", "Overdue + due in 7 days", "only=due&days=7"],
  ["due15", "Overdue + due in 15 days", "only=due&days=15"],
  ["due30", "Overdue + due in 30 days", "only=due&days=30"],
  ["full", "Full statement (ledger)", ""],
];

export default function StatementSend({ contactId, name = "", from = "", to = "", small = false, initial = "overdue" }) {
  const [what, setWhat] = useState(initial);
  const opt = SEND_OPTIONS.find((o) => o[0] === what) || SEND_OPTIONS[0];
  const qs = [opt[2], from && `from=${from}`, to && `to=${to}`].filter(Boolean).join("&");
  const url = `/api/contacts/${contactId}/statement.pdf${qs ? `?${qs}` : ""}`;
  const title = what === "full" ? `Statement of account${name ? ` · ${name}` : ""}` : `Payment reminder${name ? ` · ${name}` : ""}`;
  const cls = small ? "btn sm" : "btn";
  return (
    <span className="send-what">
      <select value={what} onChange={(e) => setWhat(e.target.value)} aria-label="What to send" className={small ? "sm" : ""}>
        {SEND_OPTIONS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>
      <a className={cls} href={`${url}${qs ? "&" : "?"}download=1`}>⬇ PDF</a>
      <ShareButton className={cls} url={url} title={title} text={title} />
    </span>
  );
}
