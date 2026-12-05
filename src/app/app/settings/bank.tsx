"use client";

import * as React from "react";
import Script from "next/script";
import { useRouter } from "next/navigation";
import { Badge, Card, CardBody, CardHeader, CardTitle, Select } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { EXPENSE_CATEGORIES, EXPENSE_LABEL, type ExpenseCategory } from "@/lib/demo/model";
import { assignBankPayoutsAction, categoriseBankFeesAction, connectPlaidAction, createPlaidLinkTokenAction, disconnectPlaidAction, dismissBankRowsAction, syncPlaidAction } from "./plaid-actions";

export interface BankItemView {
  id: string;
  institution: string | null;
  status: "active" | "error" | "revoked";
  lastSyncedAt: string | null;
  lastError: string | null;
}
export interface BankReviewView {
  id: string;
  kind: "fee" | "payout";
  firm: string | null;
  description: string;
  amountCents: number;
  date: string;
}
export interface BankProps {
  available: boolean;
  sandbox: boolean;
  items: BankItemView[];
  review: BankReviewView[];
  counts: { fees: number; payouts: number };
  firms: string[];
}

type PlaidHandler = { open: () => void; destroy: () => void };
declare global {
  interface Window {
    Plaid?: { create: (cfg: { token: string; onSuccess: (publicToken: string) => void; onExit: () => void }) => PlaidHandler };
  }
}

const money = (c: number) => (Math.abs(c) / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "never");

export function Bank({ available, sandbox, items, review, counts, firms }: BankProps) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [message, setMessage] = React.useState<{ ok: boolean; text: string } | null>(null);
  const [scriptReady, setScriptReady] = React.useState(false);
  const connected = items.length > 0;
  const run = (fn: () => Promise<{ ok: boolean; message: string }>) =>
    start(async () => {
      const r = await fn();
      setMessage({ ok: r.ok, text: r.message });
      router.refresh();
    });

  function connect() {
    start(async () => {
      const t = await createPlaidLinkTokenAction();
      if (!t.ok || !t.token) return setMessage({ ok: false, text: t.message });
      if (!window.Plaid) return setMessage({ ok: false, text: "The bank sign-in window didn’t load. Refresh the page and try again." });
      const handler = window.Plaid.create({
        token: t.token,
        onSuccess: (publicToken) => {
          start(async () => {
            const r = await connectPlaidAction(publicToken);
            setMessage({ ok: r.ok, text: r.message });
            router.refresh();
          });
        },
        onExit: () => handler.destroy(),
      });
      handler.open();
    });
  }

  const feeGroups = React.useMemo(() => {
    const g = new Map<string, BankReviewView[]>();
    for (const r of review.filter((x) => x.kind === "fee")) g.set(r.firm ?? "Other", [...(g.get(r.firm ?? "Other") ?? []), r]);
    return [...g.entries()];
  }, [review]);
  const payoutRows = review.filter((r) => r.kind === "payout");

  return (
    <Card id="bank">
      {available ? <Script src="https://cdn.plaid.com/link/v2/stable/link-initialize.js" strategy="afterInteractive" onReady={() => setScriptReady(true)} /> : null}
      <CardHeader>
        <div>
          <CardTitle>Bank connection (read-only)</CardTitle>
          <p className="mt-1 max-w-2xl text-xs text-subtle">
            Connect the bank or card you pay prop firms with. FundedHQ reads what was charged and deposited, finds your prop firm fees, trading tools and payouts, and fills in Expenses
            with exact amounts, firm by firm. You sign in on Plaid’s own window: FundedHQ never sees your bank login, can’t move money, and ignores everything that isn’t trading.
          </p>
        </div>
        {sandbox && available ? <Badge tone="warn">Test mode: fake banks only</Badge> : null}
      </CardHeader>
      <CardBody className="space-y-4">
        {!available ? (
          <p className="text-sm text-muted">Bank connection isn’t switched on yet. In the meantime, forward your firm emails below.</p>
        ) : (
          <>
            {items.map((it) => (
              <div key={it.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-line px-3 py-2 text-sm">
                <div>
                  <span className="font-medium">{it.institution ?? "Your bank"}</span>{" "}
                  {it.status === "error" ? <Badge tone="warn">Needs attention</Badge> : <Badge tone="accent">Connected</Badge>}
                  <div className="text-[11px] text-subtle">{it.lastError ?? `Last read ${when(it.lastSyncedAt)}`}</div>
                </div>
              </div>
            ))}
            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={connect} disabled={pending || !scriptReady}>{connected ? "Connect another bank" : "Connect your bank"}</Button>
              {connected ? <Button variant="secondary" onClick={() => run(syncPlaidAction)} disabled={pending}>Sync now</Button> : null}
              {connected ? <Button variant="ghost" onClick={() => { if (window.confirm("Disconnect your bank? What was already added to Expenses is kept.")) run(disconnectPlaidAction); }} disabled={pending}>Disconnect</Button> : null}
            </div>
            {connected ? <p className="text-xs text-subtle">{counts.fees} fee{counts.fees === 1 ? "" : "s"} and {counts.payouts} payout{counts.payouts === 1 ? "" : "s"} added from your bank. Updated daily.</p> : null}
            {message ? <p role="status" className={message.ok ? "text-sm text-accent" : "text-sm text-loss"}>{message.text}</p> : null}

            {feeGroups.length ? (
              <div className="space-y-3">
                <h4 className="text-sm font-medium">What were these charges for?</h4>
                <p className="text-xs text-subtle">The bank shows the firm and amount but not what you bought. Choose once for each firm, or leave them out.</p>
                {feeGroups.map(([firm, rows]) => <FeeGroup key={firm} firm={firm} rows={rows} pending={pending} run={run} />)}
              </div>
            ) : null}

            {payoutRows.length ? (
              <div className="space-y-3">
                <h4 className="text-sm font-medium">Deposits that might be payouts</h4>
                <p className="text-xs text-subtle">These came through a payout service that doesn’t say which firm paid. Choose the firm, or say it isn’t a payout.</p>
                {payoutRows.map((r) => <PayoutRow key={r.id} row={r} firms={firms} pending={pending} run={run} />)}
              </div>
            ) : null}
          </>
        )}
      </CardBody>
    </Card>
  );
}

function FeeGroup({ firm, rows, pending, run }: { firm: string; rows: BankReviewView[]; pending: boolean; run: (fn: () => Promise<{ ok: boolean; message: string }>) => void }) {
  const [category, setCategory] = React.useState<ExpenseCategory>("evaluation_fee");
  const ids = rows.map((r) => r.id);
  return (
    <div className="rounded-md border border-line p-3 text-sm">
      <div className="mb-2 font-medium">{firm}: {rows.length} charge{rows.length === 1 ? "" : "s"} · {money(rows.reduce((s, r) => s + r.amountCents, 0))}</div>
      <ul className="mb-2 max-h-32 space-y-0.5 overflow-y-auto text-[11px] text-subtle">
        {rows.map((r) => <li key={r.id}>{r.date} · {money(r.amountCents)} · {r.description}</li>)}
      </ul>
      <div className="flex flex-wrap items-center gap-2">
        <Select aria-label={`What the ${firm} charges were for`} value={category} onChange={(e) => setCategory(e.target.value as ExpenseCategory)} className="max-w-[220px]">
          {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{EXPENSE_LABEL[c]}</option>)}
        </Select>
        <Button size="sm" disabled={pending} onClick={() => run(() => categoriseBankFeesAction({ ids, category }))}>Add all {rows.length} as {EXPENSE_LABEL[category].toLowerCase()}</Button>
        <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => dismissBankRowsAction(ids))}>Not trading</Button>
      </div>
    </div>
  );
}

function PayoutRow({ row, firms, pending, run }: { row: BankReviewView; firms: string[]; pending: boolean; run: (fn: () => Promise<{ ok: boolean; message: string }>) => void }) {
  const [firm, setFirm] = React.useState("");
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md border border-line p-3 text-sm">
      <div className="min-w-[200px] flex-1">
        <div className="font-medium">{money(row.amountCents)} <span className="text-xs font-normal text-subtle">{row.date}</span></div>
        <div className="text-[11px] text-subtle">{row.description}</div>
      </div>
      <Select aria-label="Which firm paid this" value={firm} onChange={(e) => setFirm(e.target.value)} className="max-w-[200px]">
        <option value="">Which firm?</option>
        {firms.map((f) => <option key={f} value={f}>{f}</option>)}
      </Select>
      <Button size="sm" disabled={pending || !firm} onClick={() => run(() => assignBankPayoutsAction({ ids: [row.id], firm }))}>Add payout</Button>
      <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => dismissBankRowsAction([row.id]))}>Not a payout</Button>
    </div>
  );
}
