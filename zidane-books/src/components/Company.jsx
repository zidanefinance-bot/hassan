// Two companies share these books: Zidane Corporation (the default) and Pak Supplies. A Job and its customer
// paperwork belong to one; the tag shows on lists and the split on money figures. Numbers stay in one series;
// Pak Supplies' carry PS after the prefix (INV-PS01043).
import React from "react";

export const companyNames = (settings) => ({ zidane: settings?.company?.name || "Zidane Corporation", pak: settings?.companies?.pak?.name || "Pak Supplies" });

// the letterhead a customer document carries: Pak Supplies' profile for its records, else Zidane's
export function companyProfile(settings, company) {
  return company === "pak" ? { name: "Pak Supplies", ...(settings?.companies?.pak || {}) } : settings?.company || {};
}

// "PS" next to a Pak Supplies record; Zidane's (the usual case) carry nothing
export function CompanyBadge({ company, always = false }) {
  if (company === "pak") return <span className="badge co-pak sm" title="Pak Supplies">PS</span>;
  return always ? <span className="badge co-zidane sm" title="Zidane Corporation">Zidane</span> : null;
}

// the two big buttons at the top of a new Job / document: whose order is it?
export function CompanyChoice({ value, onChange, names = companyNames(), read = false, disabled = false, hint }) {
  return (
    <div className={`company-choice${value ? "" : " unset"}`}>
      <span className="label">Whose order? *</span>
      {["zidane", "pak"].map((k) => (
        <button type="button" key={k} disabled={disabled} className={`btn ${value === k ? (k === "pak" ? "co-pak-on" : "primary") : ""}`} onClick={() => onChange(k)}>{names[k]}</button>
      ))}
      {read && <span className="muted small">✨ read from the PO</span>}
      {hint && <span className="muted small">{hint}</span>}
    </div>
  );
}

// All / Zidane / Pak Supplies, for lists and reports
export function CompanyFilter({ value, onChange, names = companyNames() }) {
  return (
    <select className="company-filter" value={value || ""} onChange={(e) => onChange(e.target.value)} title="Which company">
      <option value="">Both companies</option>
      <option value="zidane">{names.zidane}</option>
      <option value="pak">{names.pak}</option>
    </select>
  );
}

// "of which Pak Supplies Rs X" under a money figure
export function CompanySplit({ split, money, names = companyNames() }) {
  if (!split || !(split.pak > 0)) return null;
  return <span className="muted small">{names.zidane.split(" ")[0]} {money(split.zidane)} · {names.pak} {money(split.pak)}</span>;
}
