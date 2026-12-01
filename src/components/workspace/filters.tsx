"use client";

import * as React from "react";
import type { AccountFilter } from "@/lib/analytics";
import type { DerivedAccount } from "@/lib/demo/model";
import { Select } from "@/components/ui/primitives";

/** Firm, account and type filters shared by the calendar and analytics. */
export function AccountFilters({ derived, value, onChange, showInactive = true }: { derived: DerivedAccount[]; value: AccountFilter; onChange: (f: AccountFilter) => void; showInactive?: boolean }) {
  const firms = React.useMemo(() => [...new Set(derived.map((d) => d.account.firm))].sort(), [derived]);
  const accounts = React.useMemo(
    () => derived.filter((d) => value.includeInactive || (!d.breached && !d.account.archived)).filter((d) => !value.firm || d.account.firm === value.firm),
    [derived, value.firm, value.includeInactive],
  );
  return (
    <>
      <Select aria-label="Filter by firm" value={value.firm ?? ""} onChange={(e) => onChange({ ...value, firm: e.target.value || null, accountId: null })} className="h-9 w-auto">
        <option value="">All firms</option>
        {firms.map((f) => <option key={f} value={f}>{f}</option>)}
      </Select>
      <Select aria-label="Filter by account" value={value.accountId ?? ""} onChange={(e) => onChange({ ...value, accountId: e.target.value || null })} className="h-9 w-auto max-w-48">
        <option value="">All accounts</option>
        {accounts.map((d) => <option key={d.account.id} value={d.account.id}>{d.account.nickname}</option>)}
      </Select>
      <Select aria-label="Filter by account type" value={value.type ?? ""} onChange={(e) => onChange({ ...value, type: (e.target.value || null) as AccountFilter["type"] })} className="h-9 w-auto">
        <option value="">All types</option>
        <option value="evaluation">Evaluations</option>
        <option value="funded">Funded</option>
      </Select>
      {showInactive ? (
        <label className="flex h-9 items-center gap-2 text-xs text-muted">
          <input type="checkbox" checked={Boolean(value.includeInactive)} onChange={(e) => onChange({ ...value, includeInactive: e.target.checked, accountId: null })} className="accent-[var(--color-accent)]" />
          Include breached and archived
        </label>
      ) : null}
    </>
  );
}

/** Save text as a file in the browser. */
export function downloadText(fileName: string, text: string, type = "text/csv;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}
