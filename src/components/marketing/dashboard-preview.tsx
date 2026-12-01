"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { DemoProvider, useDemo } from "@/lib/demo/store";
import { portfolioMetrics } from "@/lib/demo/metrics";
import { formatCents } from "@/lib/engine";
import { CumulativeChart } from "@/components/app/charts";
import { AccountStatusBadge, AccountTypeBadge, DrawdownCell, Pnl } from "@/components/app/status";
import { SimulatedLabel } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

export function DashboardPreview() {
  return (
    <DemoProvider>
      <Preview />
    </DemoProvider>
  );
}

function Preview() {
  const { ready, derived, expenses, today } = useDemo();
  const [firm, setFirm] = React.useState<string | null>(null);
  const firmNames = React.useMemo(() => [...new Set(derived.filter((d) => !d.breached).map((d) => d.account.firm))], [derived]);
  const m = React.useMemo(() => (ready ? portfolioMetrics(derived, expenses, today, "90d", firm) : null), [ready, derived, expenses, today, firm]);
  const rows = derived.filter((d) => !d.account.archived && !d.breached && (!firm || d.account.firm === firm)).slice(0, 5);

  return (
    <div className="overflow-hidden rounded-xl border border-line bg-bg-2 shadow-[0_30px_80px_-40px_rgba(52,211,153,0.25)]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="flex gap-1.5" aria-hidden>
            <span className="size-2.5 rounded-full bg-line-strong" />
            <span className="size-2.5 rounded-full bg-line-strong" />
            <span className="size-2.5 rounded-full bg-line-strong" />
          </div>
          <span className="text-xs text-muted">Overview</span>
          <SimulatedLabel>Simulated data · fictional accounts</SimulatedLabel>
        </div>
        <div className="flex flex-wrap gap-1" role="group" aria-label="Filter by firm">
          {[null, ...firmNames].map((f) => (
            <button
              key={f ?? "all"}
              type="button"
              onClick={() => setFirm(f)}
              aria-pressed={firm === f}
              className={cn(
                "rounded-md px-2 py-1 text-[11px] transition-colors",
                firm === f ? "bg-card text-fg ring-1 ring-line-strong" : "text-subtle hover:text-fg",
              )}
            >
              {f ?? "All firms"}
            </button>
          ))}
        </div>
      </div>

      {!m ? (
        <div className="h-[420px] animate-pulse bg-bg-2" aria-label="Loading preview" />
      ) : (
        <div className="grid gap-px bg-line lg:grid-cols-[1.25fr_1fr]">
          <div className="bg-bg-2 p-4">
            <div className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-line bg-line sm:grid-cols-4">
              <Stat label="Simulated P&L · 90d" value={<Pnl cents={m.rangePnl} />} />
              <Stat label="Cash payouts received" value={<span className="num">{formatCents(m.cashReceived, { whole: true })}</span>} />
              <Stat label="Est. eligible (your share)" value={<span className="num">{formatCents(m.eligibleTraderShare, { whole: true })}</span>} />
              <Stat label="Accounts at risk" value={<span className={cn("num", m.approaching.length ? "text-warn" : "")}>{m.approaching.length}</span>} />
            </div>
            <div className="mt-4">
              <div className="mb-2 text-xs text-muted">Combined simulated P&amp;L across active accounts</div>
              <CumulativeChart data={m.cumulative} height={230} />
            </div>
          </div>
          <div className="bg-bg-2">
            <ul className="divide-y divide-line">
              {rows.map((d) => (
                <li key={d.account.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-medium">{d.account.nickname}</span>
                      <AccountTypeBadge type={d.account.type} />
                      <AccountStatusBadge status={d.status} />
                    </div>
                    <div className="mt-0.5 truncate text-[11px] text-subtle">
                      {d.account.firm} · <span className="num">{formatCents(d.drawdown.balance, { whole: true })}</span> · <Pnl cents={d.accountPnl} />
                    </div>
                  </div>
                  <div className="w-32 shrink-0">
                    <DrawdownCell dd={d.drawdown} compact />
                  </div>
                </li>
              ))}
            </ul>
            <Link href="/demo" className="flex items-center justify-center gap-1 border-t border-line px-4 py-3 text-xs text-muted hover:text-fg">
              Open the full interactive demo <ArrowUpRight className="size-3.5" />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="bg-card px-3 py-2.5">
      <div className="text-[11px] text-subtle">{label}</div>
      <div className="mt-1 text-lg font-semibold tracking-tight">{value}</div>
    </div>
  );
}
