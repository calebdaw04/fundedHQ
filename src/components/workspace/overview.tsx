"use client";

import * as React from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { useWorkspace } from "@/lib/workspace/context";
import { portfolioMetrics, RANGE_LABEL, type RangeKey } from "@/lib/demo/metrics";
import { formatCents } from "@/lib/engine";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, CardTitle, Select } from "@/components/ui/primitives";
import { Kpi, PageHeader } from "@/components/app/page-header";
import { CumulativeChart, DailyPnlChart } from "@/components/app/charts";
import { AccountStatusBadge, AccountTypeBadge, DrawdownCell, Pnl, RiskBadge } from "@/components/app/status";
import { cn, shortDate } from "@/lib/utils";
import { FIRM_OPTIONS } from "@/lib/site";

export function OverviewView() {
  const { ready, derived, expenses, today, basePath } = useWorkspace();
  const [range, setRange] = React.useState<RangeKey>("30d");
  const [firm, setFirm] = React.useState<string>("");
  const firms = React.useMemo(() => [...new Set([...FIRM_OPTIONS, ...derived.map((d) => d.account.firm)])].sort(), [derived]);
  const m = React.useMemo(
    () => (ready ? portfolioMetrics(derived, expenses, today, range, firm || null) : null),
    [ready, derived, expenses, today, range, firm],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Overview"
        description="Simulated account balances are kept separate from the cash you actually receive and spend."
        actions={
          <>
            <Select aria-label="Filter by firm" value={firm} onChange={(e) => setFirm(e.target.value)} className="h-9 w-auto">
              <option value="">All firms</option>
              {firms.map((f) => <option key={f} value={f}>{f}</option>)}
            </Select>
            <Select aria-label="Date range" value={range} onChange={(e) => setRange(e.target.value as RangeKey)} className="h-9 w-auto">
              {(Object.keys(RANGE_LABEL) as RangeKey[]).map((k) => <option key={k} value={k}>{RANGE_LABEL[k]}</option>)}
            </Select>
            <Button asChild size="sm" className="h-9">
              <Link href={`${basePath}/accounts?add=1`}><Plus /> Add account</Link>
            </Button>
          </>
        }
      />

      {!m ? (
        <div className="h-96 animate-pulse rounded-lg bg-card" aria-label="Loading" />
      ) : (
        <>
          <section aria-label="Accounts">
            <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line md:grid-cols-4">
              <Kpi label="Active accounts" value={<span className="num">{m.activeAccounts}</span>} sub={`${m.funded} funded · ${m.evaluation} evaluation`} />
              <Kpi label="Funded accounts" value={<span className="num">{m.funded}</span>} sub="Simulated and live" />
              <Kpi label="Evaluation accounts" value={<span className="num">{m.evaluation}</span>} />
              <Kpi label="Live accounts" value={<span className="num">{m.live}</span>} />
            </div>
          </section>

          <section aria-label="Profit and loss">
            <h2 className="mb-2 flex items-center gap-2 text-xs font-medium text-subtle">
              <span className="size-1.5 rounded-full bg-warn" aria-hidden /> Simulated trading P&amp;L (account balances, not cash)
            </h2>
            <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line md:grid-cols-4">
              <Kpi tone="sim" label="Today" value={<Pnl cents={m.todayPnl} />} />
              <Kpi tone="sim" label="This week" value={<Pnl cents={m.weekPnl} />} />
              <Kpi tone="sim" label="This month" value={<Pnl cents={m.monthPnl} />} />
              <Kpi tone="sim" label={`Selected range · ${RANGE_LABEL[range]}`} value={<Pnl cents={m.rangePnl} />} />
            </div>
          </section>

          <section aria-label="Cash">
            <h2 className="mb-2 flex items-center gap-2 text-xs font-medium text-subtle">
              <span className="size-1.5 rounded-full bg-accent" aria-hidden /> Trading cashflow
            </h2>
            <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line md:grid-cols-4">
              <Kpi tone="cash" label="Realized payouts received" value={<span className="num">{formatCents(m.cashReceived, { whole: true })}</span>} sub={`${formatCents(m.payoutsGross, { whole: true })} withdrawn before split`} />
              <Kpi tone="cash" label="Fees and expenses" value={<span className="num">{formatCents(m.feesPaid + m.otherExpenses, { whole: true })}</span>} sub="Evaluations, activations, resets, subscriptions" />
              <Kpi tone="cash" label="Lifetime net cash profit" value={<Pnl cents={m.lifetimeNetCash} />} sub="Received − fees − expenses, incl. breached accounts" />
              <Kpi tone="cash" label="Estimated eligible payouts" value={<span className="num">{formatCents(m.eligibleTraderShare, { whole: true })}</span>} sub={`${m.eligibleCount} account(s) · what you receive after each firm’s split · estimate`} />
            </div>
          </section>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <Card>
              <CardHeader>
                <CardTitle>Portfolio performance</CardTitle>
                <span className="text-xs text-subtle">Cumulative simulated P&amp;L · {RANGE_LABEL[range]}</span>
              </CardHeader>
              <CardBody><CumulativeChart data={m.cumulative} height={240} /></CardBody>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Accounts approaching limits</CardTitle>
                <Link href={`${basePath}/risk`} className="text-xs text-muted hover:text-fg">Risk monitor</Link>
              </CardHeader>
              <ul className="divide-y divide-line">
                {m.approaching.length === 0 ? (
                  <li className="px-4 py-8 text-center text-sm text-muted">Every active account has more than half its loss allowance left.</li>
                ) : (
                  m.approaching.slice(0, 5).map((d) => (
                    <li key={d.account.id} className="flex items-center gap-3 px-4 py-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2"><span className="truncate text-sm font-medium">{d.account.nickname}</span><AccountTypeBadge type={d.account.type} /></div>
                        <div className="text-[11px] text-subtle">{d.account.firm}</div>
                      </div>
                      <RiskBadge status={d.drawdown.overallStatus} />
                      <div className="w-28"><DrawdownCell dd={d.drawdown} compact /></div>
                    </li>
                  ))
                )}
              </ul>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader><CardTitle>Daily P&amp;L</CardTitle><span className="text-xs text-subtle">All active accounts combined</span></CardHeader>
              <CardBody><DailyPnlChart data={m.daily} /></CardBody>
            </Card>
            <Card>
              <CardHeader><CardTitle>Account distribution</CardTitle></CardHeader>
              <CardBody className="space-y-3">
                {m.byFirm.map((f) => (
                  <div key={f.firm}>
                    <div className="flex justify-between text-sm"><span>{f.firm}</span><span className="num text-muted">{f.count}</span></div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-line">
                      <div className="h-full rounded-full bg-accent/70" style={{ width: `${(f.count / Math.max(1, m.activeAccounts)) * 100}%` }} />
                    </div>
                  </div>
                ))}
              </CardBody>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <Card>
              <CardHeader><CardTitle>Upcoming payout dates</CardTitle><span className="text-xs text-subtle">Earliest estimates</span></CardHeader>
              <ul className="divide-y divide-line">
                {m.upcomingPayouts.length === 0 ? (
                  <li className="px-4 py-6 text-sm text-muted">No estimated dates. Accounts may already be eligible or missing rules.</li>
                ) : m.upcomingPayouts.map(({ account: d, date }) => (
                  <li key={d.account.id} className="flex items-center justify-between px-4 py-3 text-sm">
                    <span className="flex min-w-0 items-center gap-2"><span className="truncate">{d.account.nickname}</span><AccountTypeBadge type={d.account.type} /></span>
                    <span className="num text-muted">{shortDate(date)}</span>
                  </li>
                ))}
              </ul>
            </Card>
            <Card>
              <CardHeader><CardTitle>Account health</CardTitle></CardHeader>
              <ul className="divide-y divide-line">
                {derived.filter((d) => !d.account.archived && !d.breached && (!firm || d.account.firm === firm)).map((d) => (
                  <li key={d.account.id} className="flex items-center justify-between gap-2 px-4 py-2.5 text-sm">
                    <span className="flex min-w-0 items-center gap-2"><span className="truncate">{d.account.nickname}</span><AccountTypeBadge type={d.account.type} /></span>
                    <AccountStatusBadge status={d.status} />
                  </li>
                ))}
              </ul>
            </Card>
            <Card>
              <CardHeader><CardTitle>Recent activity</CardTitle></CardHeader>
              <ul className="divide-y divide-line">
                {m.recent.map((r, i) => (
                  <li key={`${r.label}-${r.date}-${i}`} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                    <span className={cn("size-1.5 shrink-0 rounded-full", r.tone === "accent" ? "bg-accent" : r.tone === "loss" ? "bg-loss" : "bg-muted")} aria-hidden />
                    <span className="min-w-0 flex-1 truncate">{r.label} <span className="text-subtle">· {r.detail}</span></span>
                    <span className="num text-xs text-subtle">{shortDate(r.date)}</span>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
