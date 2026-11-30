// Daily overdue report: one email (10:00 Karachi by default) with every customer's overdue invoices, customer by
// customer and invoice by invoice ("Rajby: Rs X in 5 invoices"), biggest first, plus what falls due in the next days.
import nodemailer from "nodemailer";
import { getSetting, openItems, setSetting } from "./books.js";

const TZ = "Asia/Karachi";
const rs = (n) => `Rs ${Math.round(Number(n) || 0).toLocaleString("en-PK")}`;
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const dd = (d) => (d ? new Date(`${String(d).slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }) : "");
const base = () => (process.env.APP_URL || "https://books.zidane.com.pk").replace(/\/$/, "");
const karachiNow = () => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
};

export function buildOverdue(db, { on = karachiNow().date, soonDays = 3 } = {}) {
  const ids = db.prepare("SELECT DISTINCT d.contact_id AS id, c.name FROM documents d JOIN contacts c ON c.id = d.contact_id WHERE d.kind = 'invoice' AND d.status = 'open'").all();
  const customers = [], soon = [];
  for (const { id, name } of ids) {
    const o = openItems(db, id, on);
    const late = o.items.filter((i) => i.days_overdue > 0);
    if (late.length) customers.push({ id, name, invoices: late.sort((a, b) => b.days_overdue - a.days_overdue), overdue: Math.round(late.reduce((s, i) => s + i.balance, 0) * 100) / 100, oldest: Math.max(...late.map((i) => i.days_overdue)), owed: o.total });
    for (const i of o.items) if (i.days_overdue === 0 && i.due_date && i.due_in <= soonDays) soon.push({ ...i, customer: name, customer_id: id });
  }
  customers.sort((a, b) => b.overdue - a.overdue);
  soon.sort((a, b) => a.due_in - b.due_in);
  const total = Math.round(customers.reduce((s, c) => s + c.overdue, 0) * 100) / 100;
  const buckets = { "1-30": 0, "31-60": 0, "61-90": 0, "90+": 0 };
  for (const c of customers) for (const i of c.invoices) { const k = i.days_overdue <= 30 ? "1-30" : i.days_overdue <= 60 ? "31-60" : i.days_overdue <= 90 ? "61-90" : "90+"; buckets[k] += i.balance; }
  return { date: on, customers, soon, soonDays, total, count: customers.reduce((s, c) => s + c.invoices.length, 0), buckets };
}

export function overdueHtml(r, { company = "Zidane Corporation" } = {}) {
  const url = base();
  const pretty = new Date(`${r.date}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const th = (t, right) => `<th style="text-align:${right ? "right" : "left"};font-size:11px;color:#6B7587;font-weight:700;padding:6px 8px;border-bottom:1px solid #E2E5EB;text-transform:uppercase">${t}</th>`;
  const td = (t, o = {}) => `<td style="padding:7px 8px;border-bottom:1px solid #F0F1F4;font-size:13px;${o.right ? "text-align:right;" : ""}${o.bold ? "font-weight:700;" : ""}${o.red ? "color:#B42318;" : "color:#1D2433;"}">${t}</td>`;
  const summary = r.customers.map((c) => `<tr>${td(`<a href="${url}/contacts/${c.id}" style="color:#1D2433;font-weight:700;text-decoration:none">${esc(c.name)}</a>`)}${td(c.invoices.length, { right: true })}${td(`${c.oldest} din`, { right: true, red: c.oldest > 30 })}${td(rs(c.overdue), { right: true, bold: true, red: true })}</tr>`).join("");
  const per = r.customers.map((c) => `
    <tr><td style="padding:20px 0 6px"><div style="font-size:16px;font-weight:800;color:#1D2433">${esc(c.name)} <span style="color:#B42318">· ${rs(c.overdue)} overdue</span> <span style="font-weight:600;color:#6B7587;font-size:13px">(${c.invoices.length} invoice${c.invoices.length > 1 ? "s" : ""}${c.owed > c.overdue + 1 ? ` · kul baqi ${rs(c.owed)}` : ""})</span></div></td></tr>
    <tr><td><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>${th("Invoice")}${th("PO")}${th("Date")}${th("Due")}${th("Late", 1)}${th("Baqi", 1)}</tr>
      ${c.invoices.map((i) => `<tr>${td(`<a href="${url}/invoices/${i.id}" style="color:#C22A2F;font-weight:700;text-decoration:none">${esc(i.number)}</a>`)}${td(esc(i.po || "—"))}${td(dd(i.date))}${td(dd(i.due_date))}${td(`${i.days_overdue} din`, { right: true, red: true, bold: i.days_overdue > 30 })}${td(rs(i.balance), { right: true, bold: true })}</tr>`).join("")}
    </table></td></tr>`).join("");
  const soon = r.soon.length ? `
    <tr><td style="padding:26px 0 6px"><div style="font-size:16px;font-weight:800;color:#B54708">⏳ Agle ${r.soonDays} din mein payment expected (${r.soon.length})</div><div style="font-size:13px;color:#6B7587">Abhi se customer ko yaad dila do.</div></td></tr>
    <tr><td><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>${th("Customer")}${th("Invoice")}${th("PO")}${th("Due")}${th("Baqi", 1)}</tr>
      ${r.soon.map((i) => `<tr>${td(esc(i.customer))}${td(`<a href="${url}/invoices/${i.id}" style="color:#1D2433;text-decoration:none;font-weight:700">${esc(i.number)}</a>`)}${td(esc(i.po || "—"))}${td(`${dd(i.due_date)} · ${i.due_in === 0 ? "aaj" : `${i.due_in} din`}`)}${td(rs(i.balance), { right: true, bold: true })}</tr>`).join("")}
    </table></td></tr>` : "";
  const box = (l, v, red) => `<td style="padding:10px 12px;background:${red ? "#FDECEC" : "#F6F7F9"};border-radius:8px"><div style="font-size:12px;color:#6B7587">${l}</div><div style="font-size:16px;font-weight:800;color:${red ? "#B42318" : "#1D2433"}">${v}</div></td>`;
  return `<!doctype html><html><body style="margin:0;background:#EEF0F3;font-family:Segoe UI,Roboto,Arial,sans-serif">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:20px 10px">
  <table role="presentation" width="680" cellpadding="0" cellspacing="0" style="max-width:680px;width:100%;background:#fff;border-radius:14px;padding:26px">
    <tr><td><div style="font-size:13px;color:#C22A2F;font-weight:800;letter-spacing:.08em">${esc(company.toUpperCase())} · OVERDUE INVOICES</div>
      <div style="font-size:24px;font-weight:800;color:#1D2433;margin-top:4px">${r.count ? `${rs(r.total)} overdue · ${r.customers.length} customer${r.customers.length > 1 ? "s" : ""} · ${r.count} invoice${r.count > 1 ? "s" : ""}` : "Koi invoice overdue nahi ✓"}</div>
      <div style="font-size:14px;color:#6B7587;margin-top:4px">${pretty}</div></td></tr>
    ${r.count ? `<tr><td style="padding-top:14px"><table role="presentation" width="100%" cellspacing="6" cellpadding="0"><tr>${box("1-30 din", rs(r.buckets["1-30"]))}${box("31-60 din", rs(r.buckets["31-60"]), r.buckets["31-60"] > 0)}${box("61-90 din", rs(r.buckets["61-90"]), r.buckets["61-90"] > 0)}${box("90+ din", rs(r.buckets["90+"]), r.buckets["90+"] > 0)}</tr></table></td></tr>
    <tr><td style="padding-top:16px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>${th("Customer")}${th("Invoices", 1)}${th("Sab se purani", 1)}${th("Overdue", 1)}</tr>${summary}
      <tr>${td("Total", { bold: true })}${td(r.count, { right: true, bold: true })}${td("")}${td(rs(r.total), { right: true, bold: true, red: true })}</tr></table></td></tr>${per}` : ""}
    ${soon}
    <tr><td style="padding-top:24px;font-size:12px;color:#9AA1AE">Customer ko bhejna ho: Books → Reports → Receivables → customer ke saath "Overdue invoices only" → Share. Yeh email roz khud aati hai (Settings → Overdue report).</td></tr>
  </table></td></tr></table></body></html>`;
}

export function overdueText(r) {
  const L = [`OVERDUE INVOICES · ${r.date}`, r.count ? `${rs(r.total)} overdue · ${r.customers.length} customers · ${r.count} invoices` : "Koi overdue nahi ✓"];
  for (const c of r.customers) { L.push("", `${c.name}: ${rs(c.overdue)} (${c.invoices.length})`); for (const i of c.invoices) L.push(`  ${i.number}${i.po ? ` · PO ${i.po}` : ""} · due ${dd(i.due_date)} · ${i.days_overdue} din late · ${rs(i.balance)}`); }
  if (r.soon.length) { L.push("", `Agle ${r.soonDays} din mein due:`); for (const i of r.soon) L.push(`  ${i.customer} · ${i.number} · ${dd(i.due_date)} · ${rs(i.balance)}`); }
  return L.join("\n");
}

let fake = null;
export const useOverdueTransport = (fn) => { fake = fn; };
const recipients = (db) => {
  const set = getSetting(db, "overdueReport") || {};
  const typed = String(set.to || getSetting(db, "morningBrief")?.to || "").split(/[,;\s]+/).filter((x) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x));
  return typed.length ? typed : db.prepare("SELECT email FROM users WHERE role = 'director' AND active = 1").all().map((u) => u.email);
};
export async function sendOverdue(db, { to } = {}) {
  if (!fake && !(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASSWORD)) throw Object.assign(new Error("Email is not set up yet: add the SMTP settings on the server"), { status: 503 });
  const set = getSetting(db, "overdueReport") || {};
  const r = buildOverdue(db, { soonDays: Number(set.soonDays ?? 3) });
  const co = getSetting(db, "company") || {};
  const addr = to ? [to] : recipients(db);
  if (!addr.length) throw Object.assign(new Error("No email to send to. Add one in Settings → Overdue report."), { status: 400 });
  const mail = { from: process.env.MAIL_FROM || `${co.name || "Zidane Books"} <${process.env.SMTP_USER}>`, to: addr.join(", "),
    subject: `⏰ Overdue invoices · ${r.count ? `${rs(r.total)} · ${r.customers.slice(0, 3).map((c) => `${c.name.split(" ")[0]} ${rs(c.overdue)}`).join(" · ")}` : "sab clear"} · ${r.date}`,
    html: overdueHtml(r, { company: co.name }), text: overdueText(r) };
  if (fake) await fake(mail);
  else await nodemailer.createTransport({ host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT) || 465, secure: (Number(process.env.SMTP_PORT) || 465) === 465, auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } }).sendMail(mail);
  return { to: mail.to, subject: mail.subject, count: r.count };
}

// every few minutes: once it's past the set time (10:00 Karachi by default) and today's hasn't gone, send it
export function startOverdueReport(db, log = console) {
  const tick = async () => {
    const set = getSetting(db, "overdueReport") || {};
    if (set.enabled === false) return;
    const now = karachiNow();
    if (now.time < (set.time || "10:00") || getSetting(db, "overdueReportLast") === now.date) return;
    setSetting(db, "overdueReportLast", now.date);
    try { const r = await sendOverdue(db); log.log(`Overdue report sent to ${r.to} (${r.count} invoices)`); } catch (e) { log.error("Overdue report failed:", e.message); }
  };
  setTimeout(tick, 25000);
  return setInterval(tick, 5 * 60000);
}
