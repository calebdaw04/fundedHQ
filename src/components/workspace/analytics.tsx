"use client";

import * as React from "react";
import Link from "next/link";
import { Download } from "lucide-react";
import { useWorkspace } from "@/lib/workspace/context";
import { cashflow, centsToCsv, combineDays, dayStats, filterAccounts, toCsv, type AccountFilter, type PeriodTotal } from "@/lib/analytics";
import { addDays, formatBps, formatCents, type IsoDate } from "@/lib/engine";
import { TYPE_SHORT } from "@/lib/demo/model";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, CardTitle, Select } from "@/components/ui/primitives";
import { EmptyState, Kpi, PageHeader } from "@/components/app/page-header";
import { CumulativeChart, DailyPnlChart } from "@/components/app/charts";
import { Pnl } from "@/components/app/status";
import { AccountFilters, downloadText } from "./filters";
import { shortDate } from "@/lib/utils";

type Range = "30d" | "90d" | "ytd" | "all";
const RANGE_LABEL: Record<Range, string> = { "30d": "30 days", "90d": "90 days", ytd: "This year", all: "All time" };
const rangeFrom = (today: IsoDate, r: Range): IsoDate | null =>
  r === "30d" ? addDays(today, -29) : r === "90d" ? addDays(today, -89) : r === "ytd" ? `${today.slice(0, 4)}-01-01` : null;

export function AnalyticsView() {
  const { ready, derived, expenses, today, basePath } = useWorkspace();
  const [range, setRange] = React.useState<Range>("90d");
  const [filter, setFilter] = React.useState<AccountFilter>({});

  const data = React.useMemo(() => {
    if (!ready) return null;
    const from = rangeFrom(today, range);
    const accounts = filterAccounts(derived, filter);
    const days = combineDays(accounts, from, today);
    const stats = dayStats(days);
    let running = 0;
    const cumulative = days.map((d) => ({ date: d.date, value: (running += d.pnl) }));
    const perAccount = accounts
      .map((d) => ({ d, s: dayStats(combineDays([d], from, today)) }))
      .filter((x) => x.s.tradingDays > 0)
      .sort((a, b) => b.s.totalPnl - a.s.totalPnl);
    const firms = new Map<string, { pnl: number; days: number; winDays: number; accounts: number }>();
    for (const { d, s } of perAccount) {
      const f = firms.get(d.account.firm) ?? { pnl: 0, days: 0, winDays: 0, accounts: 0 };
      firms.set(d.account.firm, { pnl: f.pnl + s.totalPnl, days: f.days + s.tradingDays, winDays: f.winDays + s.winDays, accounts: f.accounts + 1 });
    }
    const scoped = Boolean(filter.firm || filter.accountId || filter.type);
    const cash = cashflow(accounts, expenses, { from, to: today, includeUnlinkedCosts: !scoped });
    return { from, days, stats, cumulative, perAccount, firms: [...firms.entries()].sort((a, b) => b[1].pnl - a[1].pnl), cash, scoped };
  }, [ready, derived, expenses, today, range, filter]);

  function exportDays() {
    if (!data) return;
    const rows = [
      ["Date", "Account", "Firm", "Net P&L (USD)", "Trades", "Winning trades", "Source"],
      ...data.days.flatMap((d) => d.accounts.map((a) => [d.date, a.nickname, a.firm, centsToCsv(a.pnl), a.trades ?? "", a.winningTrades ?? "", a.source])),
    ];
    downloadText(`fundedhq-daily-pnl-${today}.csv`, toCsv(rows));
  }

  const s = data?.stats;
  return (
    <div className="space-y-6">
      <PageHeader
        title="Analytics"
        description="Performance from your recorded trading days. P&L figures are simulated account P&L; the cash section uses real payouts and costs."
        actions={
          <>
            <AccountFilters derived={derived} value={filter} onChange={setFilter} />
            <Select aria-label="Date range" value={range} onChange={(e) => setRange(e.target.value as Range)} className="h-9 w-auto">
              {(Object.keys(RANGE_LABEL) as Range[]).map((r) => <option key={r} value={r}>{RANGE_LABEL[r]}</option>)}
            </Select>
          </>
        }
      />

      {!data || !s ? <div className="h-96 animate-pulse rounded-lg bg-card" aria-label="Loading" /> : s.tradingDays === 0 ? (
        <EmptyState
          title="No trading days in this range"
          body="Log days from My Accounts or import a CSV, then come back for win rates, profit factor, streaks and more."
          action={<Button asChild variant="secondary"><Link href={`${basePath}/import`}>Import a CSV</Link></Button>}
        />
      ) : (
        <>
          <section aria-label="Performance">
            <h2 className="mb-2 flex items-center gap-2 text-xs font-medium text-subtle"><span className="size-1.5 rounded-full bg-warn" aria-hidden /> Simulated trading performance · {RANGE_LABEL[range]}</h2>
            <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line md:grid-cols-4">
              <Kpi tone="sim" label="Net P&L" value={<Pnl cents={s.totalPnl} />} sub={`${s.tradingDays} trading days · avg ${formatCents(s.avgDay ?? 0, { whole: true })}/day`} />
              <Kpi tone="sim" label="Day win rate" value={<span className="num">{s.dayWinRateBps === null ? "—" : formatBps(s.dayWinRateBps, 0)}</span>} sub={`${s.winDays} won · ${s.lossDays} lost · ${s.breakevenDays} break-even`} />
              <Kpi tone="sim" label="Profit factor" value={<span className="num">{s.profitFactor === null ? "—" : s.profitFactor.toFixed(2)}</span>} sub={s.profitFactor === null ? "No losing days" : "Profit on winning days ÷ loss on losing days"} />
              <Kpi tone="sim" label="Average win / loss day" value={<span className="num text-base">{s.avgWinDay === null ? "—" : formatCents(s.avgWinDay, { whole: true })} / {s.avgLossDay === null ? "—" : formatCents(s.avgLossDay, { whole: true })}</span>} />
              <Kpi tone="sim" label="Best day" value={s.bestDay ? <Pnl cents={s.bestDay.pnl} /> : "—"} sub={s.bestDay ? shortDate(s.bestDay.date) : undefined} />
              <Kpi tone="sim" label="Worst day" value={s.worstDay ? <Pnl cents={s.worstDay.pnl} /> : "—"} sub={s.worstDay ? shortDate(s.worstDay.date) : undefined} />
              <Kpi tone="sim" label="Largest drawdown" value={<span className="num">{formatCents(-s.maxDrawdown, { whole: true })}</span>} sub="Biggest fall from a peak in combined P&L" />
              <Kpi tone="sim" label="Longest streaks" value={<span className="num">{s.longestWinStreak}W / {s.longestLossStreak}L</span>} sub="Consecutive winning / losing days" />
            </div>
            <p className="mt-2 text-xs text-subtle">
              {s.trades === null
                ? "No trade counts recorded in this range, so trade-level stats aren’t shown. Imports from trade-level CSVs include them."
                : `${s.trades} trades${s.tradeWinRateBps !== null ? ` · ${formatBps(s.tradeWinRateBps, 0)} of trades won` : ""} · from ${s.daysWithTradeCounts} of ${s.tradingDays} days with trade counts.`}
            </p>
          </section>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader><CardTitle>Cumulative P&amp;L</CardTitle><span className="text-xs text-subtle">Simulated</span></CardHeader>
              <CardBody><CumulativeChart data={data.cumulative} height={220} /></CardBody>
            </Card>
            <Card>
              <CardHeader><CardTitle>Daily P&amp;L</CardTitle><span className="text-xs text-subtle">Simulated</span></CardHeader>
              <CardBody><DailyPnlChart data={data.days.map((d) => ({ date: d.date, pnl: d.pnl }))} height={220} /></CardBody>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader><CardTitle>By weekday</CardTitle></CardHeader>
              <CardBody><PeriodBars rows={s.byWeekday} /></CardBody>
            </Card>
            <Card>
              <CardHeader><CardTitle>By month</CardTitle></CardHeader>
              <CardBody><PeriodBars rows={s.byMonth} /></CardBody>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
            <Card>
              <CardHeader><CardTitle>By firm</CardTitle></CardHeader>
              <table className="w-full text-sm">
                <thead className="text-[11px] text-subtle"><tr className="border-b border-line"><th scope="col" className="px-4 py-2 text-left font-medium">Firm</th><th scope="col" className="px-2 py-2 text-right font-medium">Days</th><th scope="col" className="px-2 py-2 text-right font-medium">Win rate</th><th scope="col" className="px-4 py-2 text-right font-medium">P&amp;L</th></tr></thead>
                <tbody className="divide-y divide-line">
                  {data.firms.map(([firm, f]) => (
                    <tr key={firm}>
                      <td className="px-4 py-2">{firm}<div className="text-[11px] text-subtle">{f.accounts} account{f.accounts === 1 ? "" : "s"}</div></td>
                      <td className="num px-2 py-2 text-right text-muted">{f.days}</td>
                      <td className="num px-2 py-2 text-right text-muted">{f.days ? formatBps(Math.round((f.winDays * 10_000) / f.days), 0) : "—"}</td>
                      <td className="px-4 py-2 text-right"><Pnl cents={f.pnl} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>By account</CardTitle>
                <Button variant="secondary" size="sm" onClick={exportDays}><Download /> Daily P&amp;L CSV</Button>
              </CardHeader>
              <div className="relative overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-[11px] text-subtle"><tr className="border-b border-line"><th scope="col" className="px-4 py-2 text-left font-medium">Account</th><th scope="col" className="px-2 py-2 text-right font-medium">Days</th><th scope="col" className="px-2 py-2 text-right font-medium">Win rate</th><th scope="col" className="px-2 py-2 text-right font-medium">Profit factor</th><th scope="col" className="px-4 py-2 text-right font-medium">P&amp;L</th></tr></thead>
                  <tbody className="divide-y divide-line">
                    {data.perAccount.map(({ d, s: a }) => (
                      <tr key={d.account.id}>
                        <td className="px-4 py-2">{d.account.nickname}<div className="text-[11px] text-subtle">{d.account.firm} · {TYPE_SHORT[d.account.type]}{d.breached ? " · breached" : ""}</div></td>
                        <td className="num px-2 py-2 text-right text-muted">{a.tradingDays}</td>
                        <td className="num px-2 py-2 text-right text-muted">{a.dayWinRateBps === null ? "—" : formatBps(a.dayWinRateBps, 0)}</td>
                        <td className="num px-2 py-2 text-right text-muted">{a.profitFactor === null ? "—" : a.profitFactor.toFixed(2)}</td>
                        <td className="px-4 py-2 text-right"><Pnl cents={a.totalPnl} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>

          <section aria-label="Cash">
            <h2 className="mb-2 flex items-center gap-2 text-xs font-medium text-subtle"><span className="size-1.5 rounded-full bg-accent" aria-hidden /> Trading cashflow · {RANGE_LABEL[range]}</h2>
            <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line md:grid-cols-4">
              <Kpi tone="cash" label="Cash received" value={<span className="num">{formatCents(data.cash.cashReceived, { whole: true })}</span>} sub={`${formatCents(data.cash.grossPayouts, { whole: true })} withdrawn before split`} />
              <Kpi tone="cash" label="Fees and expenses" value={<span className="num">{formatCents(data.cash.totalCosts, { whole: true })}</span>} sub={data.scoped ? "Costs linked to these accounts" : "All costs"} />
              <Kpi tone="cash" label="Net cash profit" value={<Pnl cents={data.cash.netCash} />} />
              <Kpi tone="cash" label="Return on costs" value={<span className="num">{data.cash.returnOnCostsBps === null ? "—" : formatBps(data.cash.returnOnCostsBps, 0)}</span>} sub={<Link href={`${basePath}/expenses`} className="underline">See expenses</Link>} />
            </div>
          </section>
        </>
      )}
    </div>
  );
}

function PeriodBars({ rows }: { rows: PeriodTotal[] }) {
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.pnl)));
  return (
    <ul className="space-y-2 text-sm">
      {rows.map((r) => (
        <li key={r.key} className="grid grid-cols-[6rem_1fr_6rem] items-center gap-3">
          <span className="truncate text-muted">{r.label}</span>
          <span className="relative h-2 rounded bg-bg" aria-hidden>
            <span className={`absolute inset-y-0 left-0 rounded ${r.pnl >= 0 ? "bg-accent/70" : "bg-loss/70"}`} style={{ width: `${r.days ? Math.max(2, Math.round((Math.abs(r.pnl) / max) * 100)) : 0}%` }} />
          </span>
          <span className="text-right">{r.days ? <Pnl cents={r.pnl} /> : <span className="text-subtle">—</span>}</span>
        </li>
      ))}
    </ul>
  );
}
