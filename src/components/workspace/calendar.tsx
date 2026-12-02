"use client";

import * as React from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Upload } from "lucide-react";
import { useWorkspace } from "@/lib/workspace/context";
import { calendarEvents, calendarMonth, combineDays, filterAccounts, monthLabel, shiftMonth, type AccountFilter, type CalendarCell, type CalendarEventKind } from "@/lib/analytics";
import { formatCents } from "@/lib/engine";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/primitives";
import { Kpi, PageHeader } from "@/components/app/page-header";
import { Pnl } from "@/components/app/status";
import { AccountFilters } from "./filters";
import { cn } from "@/lib/utils";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const EVENT_STYLE: Record<CalendarEventKind, { dot: string; label: string }> = {
  payout: { dot: "bg-accent", label: "Payout" },
  payout_estimate: { dot: "bg-accent/50", label: "Estimated payout eligibility" },
  activation: { dot: "bg-sky-400", label: "Activation" },
  purchase: { dot: "bg-violet-400", label: "Purchase" },
  fee: { dot: "bg-warn", label: "Fee" },
  renewal: { dot: "bg-orange-400", label: "Subscription charge" },
};

const SOURCE_LABEL: Record<string, string> = { manual: "Manual", csv_import: "CSV import", integration: "Connected platform", demo: "Demo data" };

export function CalendarView() {
  const { ready, derived, expenses, today, basePath } = useWorkspace();
  const [month, setMonth] = React.useState<string | null>(null);
  const [selected, setSelected] = React.useState<string | null>(null);
  const [filter, setFilter] = React.useState<AccountFilter>({});
  const current = month ?? today.slice(0, 7);

  const data = React.useMemo(() => {
    if (!ready) return null;
    const accounts = filterAccounts(derived, filter);
    const scoped = Boolean(filter.firm || filter.accountId || filter.type);
    const days = combineDays(accounts);
    const events = calendarEvents(accounts, expenses, !scoped);
    return { month: calendarMonth(current, days, events), days };
  }, [ready, derived, expenses, filter, current]);

  const selectedCell = React.useMemo(() => {
    if (!data || !selected) return null;
    for (const w of data.month.weeks) for (const c of w.cells) if (c.date === selected && c.inMonth) return c;
    return null;
  }, [data, selected]);

  const go = (by: number) => {
    setMonth(shiftMonth(current, by));
    setSelected(null);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Trading Calendar"
        description="Daily P&L across your accounts, with payouts, activations, fees and subscription charges. P&L is simulated account P&L, not cash."
        actions={
          <>
            <AccountFilters derived={derived} value={filter} onChange={(f) => { setFilter(f); setSelected(null); }} />
            <Button asChild variant="secondary" size="sm" className="h-9"><Link href={`${basePath}/import`}><Upload /> Import CSV</Link></Button>
          </>
        }
      />

      {!data ? (
        <div className="h-96 animate-pulse rounded-lg bg-card" aria-label="Loading" />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="icon" aria-label="Previous month" onClick={() => go(-1)}><ChevronLeft /></Button>
              <h2 className="min-w-36 text-center text-lg font-semibold" aria-live="polite">{monthLabel(current)}</h2>
              <Button variant="ghost" size="icon" aria-label="Next month" onClick={() => go(1)}><ChevronRight /></Button>
              {current !== today.slice(0, 7) ? <Button variant="secondary" size="sm" onClick={() => { setMonth(null); setSelected(null); }}>This month</Button> : null}
            </div>
            <Legend />
          </div>

          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line md:grid-cols-4">
            <Kpi tone="sim" label="Month P&L" value={<Pnl cents={data.month.pnl} />} />
            <Kpi label="Trading days" value={<span className="num">{data.month.tradingDays}</span>} />
            <Kpi label="Win / loss / break-even days" value={<span className="num">{data.month.winDays} / {data.month.lossDays} / {data.month.breakevenDays}</span>} />
            <Kpi label="Trades" value={<span className="num">{data.month.trades ?? "—"}</span>} sub={data.month.trades === null ? "No trade counts recorded" : undefined} />
          </div>

          <Card className="relative overflow-x-auto">
            <table className="w-full min-w-[760px] table-fixed border-collapse text-sm">
              <caption className="sr-only">Daily P&amp;L for {monthLabel(current)}</caption>
              <thead>
                <tr className="text-[11px] text-subtle">
                  {WEEKDAYS.map((d) => <th key={d} scope="col" className="border-b border-line px-2 py-2 text-left font-medium">{d}</th>)}
                  <th scope="col" className="w-28 border-b border-line px-2 py-2 text-right font-medium">Week</th>
                </tr>
              </thead>
              <tbody>
                {data.month.weeks.map((w, i) => (
                  <tr key={i}>
                    {w.cells.map((c) => <DayCell key={c.date} cell={c} today={today} selected={selected === c.date} onSelect={() => setSelected(selected === c.date ? null : c.date)} />)}
                    <td className="border-b border-line px-2 py-2 text-right align-top">
                      {w.tradingDays ? (
                        <>
                          <Pnl cents={w.pnl} className="text-sm" />
                          <div className="text-[11px] text-subtle">{w.tradingDays} day{w.tradingDays === 1 ? "" : "s"}</div>
                        </>
                      ) : <span className="text-subtle">—</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          {selectedCell ? <DayDetail cell={selectedCell} /> : (
            <p className="text-xs text-subtle">Select a day to see each account’s P&amp;L and what happened that day.</p>
          )}

          {data.days.length === 0 ? (
            <p className="text-sm text-muted">
              No trading days recorded yet. Log a day from <Link href={`${basePath}/accounts`} className="underline">My Accounts</Link> or <Link href={`${basePath}/import`} className="underline">import a CSV</Link>.
            </p>
          ) : null}
        </>
      )}
    </div>
  );
}

function DayCell({ cell, today, selected, onSelect }: { cell: CalendarCell; today: string; selected: boolean; onSelect: () => void }) {
  if (!cell.inMonth) return <td className="h-24 border-b border-r border-line bg-bg/40" aria-hidden />;
  const d = cell.day;
  const tone = cell.outcome === "win" ? "bg-accent/10" : cell.outcome === "loss" ? "bg-loss/10" : cell.outcome === "breakeven" ? "bg-card" : "";
  const label = `${cell.date}${d ? `, P&L ${formatCents(d.pnl)}` : ", no trading"}${cell.events.length ? `, ${cell.events.length} event${cell.events.length > 1 ? "s" : ""}` : ""}`;
  return (
    <td className={cn("h-24 border-b border-r border-line p-0 align-top", tone)}>
      <button
        type="button"
        onClick={onSelect}
        aria-pressed={selected}
        aria-label={label}
        className={cn("flex h-full w-full flex-col items-start gap-0.5 p-2 text-left hover:bg-card-hover focus-visible:outline-2", selected && "ring-2 ring-inset ring-accent")}
      >
        <span className={cn("text-[11px] text-subtle", cell.date === today && "rounded bg-accent px-1 font-semibold text-bg")}>{Number(cell.date.slice(8))}</span>
        {d ? (
          <>
            <Pnl cents={d.pnl} className="text-sm font-medium" />
            {d.trades !== null ? <span className="text-[11px] text-subtle">{d.trades} trade{d.trades === 1 ? "" : "s"}</span> : null}
          </>
        ) : null}
        {cell.events.length ? (
          <span className="mt-auto flex flex-wrap gap-1" aria-hidden>
            {cell.events.slice(0, 5).map((e, i) => <span key={i} className={cn("size-1.5 rounded-full", EVENT_STYLE[e.kind].dot)} />)}
          </span>
        ) : null}
      </button>
    </td>
  );
}

function DayDetail({ cell }: { cell: CalendarCell }) {
  const d = cell.day;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{new Date(`${cell.date}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" })}</CardTitle>
        {d ? <Pnl cents={d.pnl} /> : null}
      </CardHeader>
      <CardBody className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div>
          <h3 className="mb-2 text-xs font-medium text-subtle">Accounts</h3>
          {d ? (
            <ul className="divide-y divide-line text-sm">
              {d.accounts.map((a) => (
                <li key={a.accountId} className="flex items-center justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <div className="truncate font-medium">{a.nickname}</div>
                    <div className="text-[11px] text-subtle">{a.firm} · {SOURCE_LABEL[a.source] ?? a.source}{a.trades !== null ? ` · ${a.trades} trades${a.winningTrades !== null ? `, ${a.winningTrades} winning` : ""}` : ""}</div>
                  </div>
                  <Pnl cents={a.pnl} />
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted">No trading recorded.</p>}
        </div>
        <div>
          <h3 className="mb-2 text-xs font-medium text-subtle">Events</h3>
          {cell.events.length ? (
            <ul className="space-y-2 text-sm">
              {cell.events.map((e, i) => (
                <li key={i} className="flex items-center gap-2">
                  <span className={cn("size-2 shrink-0 rounded-full", EVENT_STYLE[e.kind].dot)} aria-hidden />
                  <span className="flex-1">{e.label}</span>
                  {e.amount !== null ? <span className="num text-muted">{formatCents(e.amount)}</span> : null}
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted">Nothing else recorded.</p>}
        </div>
      </CardBody>
    </Card>
  );
}

function Legend() {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-subtle" aria-label="Legend">
      <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-accent/30" aria-hidden /> Winning day</li>
      <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-loss/30" aria-hidden /> Losing day</li>
      {(Object.keys(EVENT_STYLE) as CalendarEventKind[]).map((k) => (
        <li key={k} className="flex items-center gap-1.5"><span className={cn("size-2 rounded-full", EVENT_STYLE[k].dot)} aria-hidden /> {EVENT_STYLE[k].label}</li>
      ))}
    </ul>
  );
}
