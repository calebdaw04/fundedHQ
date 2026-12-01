import { addDays, compareDates, type Cents, type IsoDate } from "@/lib/engine";
import { isAccountFee, type Expense } from "./model";
import type { DerivedAccount } from "./model";

export type RangeKey = "7d" | "30d" | "90d" | "all";
export const RANGE_LABEL: Record<RangeKey, string> = { "7d": "7 days", "30d": "30 days", "90d": "90 days", all: "All time" };

function rangeStart(today: IsoDate, range: RangeKey): IsoDate | null {
  if (range === "all") return null;
  return addDays(today, -({ "7d": 6, "30d": 29, "90d": 89 } as const)[range]);
}

function weekStart(today: IsoDate): IsoDate {
  const dow = new Date(`${today}T00:00:00Z`).getUTCDay();
  return addDays(today, -((dow + 6) % 7));
}

export interface ActivityItem {
  date: IsoDate;
  label: string;
  detail: string;
  tone: "accent" | "loss" | "neutral";
}

export interface PortfolioMetrics {
  activeAccounts: number;
  funded: number;
  evaluation: number;
  live: number;
  todayPnl: Cents;
  weekPnl: Cents;
  monthPnl: Cents;
  rangePnl: Cents;
  /** Gross amount withdrawn from accounts (before split). */
  payoutsGross: Cents;
  /** Cash actually received by the trader. */
  cashReceived: Cents;
  feesPaid: Cents;
  otherExpenses: Cents;
  /** Cash received minus fees and expenses: the real trading-business result. */
  lifetimeNetCash: Cents;
  eligibleGross: Cents;
  eligibleTraderShare: Cents;
  eligibleCount: number;
  approaching: DerivedAccount[];
  cumulative: { date: IsoDate; value: Cents }[];
  daily: { date: IsoDate; pnl: Cents }[];
  byFirm: { firm: string; count: number; pnl: Cents }[];
  upcomingPayouts: { account: DerivedAccount; date: IsoDate }[];
  recent: ActivityItem[];
}

export function portfolioMetrics(
  all: DerivedAccount[],
  expenses: Expense[],
  today: IsoDate,
  range: RangeKey = "30d",
  firm: string | null = null,
): PortfolioMetrics {
  const scoped = firm ? all.filter((d) => d.account.firm === firm) : all;
  const active = scoped.filter((d) => !d.account.archived && !d.breached);
  const start = rangeStart(today, range);
  const wk = weekStart(today);
  const month = `${today.slice(0, 8)}01`;

  const sumDays = (from: IsoDate | null, list = active) =>
    list.reduce((s, d) => s + d.account.ledger.days.filter((x) => (from === null || x.date >= from) && x.date <= today).reduce((a, x) => a + x.netPnl, 0), 0);

  const byDate = new Map<IsoDate, Cents>();
  for (const d of active) for (const day of d.account.ledger.days) {
    if (start !== null && day.date < start) continue;
    byDate.set(day.date, (byDate.get(day.date) ?? 0) + day.netPnl);
  }
  const dates = [...byDate.keys()].sort(compareDates);
  let running = 0;
  const cumulative = dates.map((date) => ({ date, value: (running += byDate.get(date)!) }));
  const daily = dates.map((date) => ({ date, pnl: byDate.get(date)! }));

  const firms = new Map<string, { count: number; pnl: Cents }>();
  for (const d of active) {
    const f = firms.get(d.account.firm) ?? { count: 0, pnl: 0 };
    firms.set(d.account.firm, { count: f.count + 1, pnl: f.pnl + d.accountPnl });
  }

  const eligible = active.filter((d) => d.payout?.status === "eligible_estimate");
  const payoutsGross = scoped.reduce((s, d) => s + d.account.ledger.payouts.reduce((a, p) => a + p.grossAmount, 0), 0);
  const cashReceived = scoped.reduce((s, d) => s + d.cashReceived, 0);
  const feesPaid = scoped.reduce((s, d) => s + d.account.feesPaid, 0);
  // Account fees are already in each account's fees paid; count everything else once.
  const accountIds = new Set(all.map((d) => d.account.id));
  const otherExpenses = firm ? 0 : expenses.filter((e) => !isAccountFee(e, accountIds)).reduce((s, e) => s + e.amount, 0);

  const upcomingPayouts = active
    .filter((d) => d.payout && d.payout.status === "not_yet_eligible" && d.payout.earliestEstimatedDate)
    .map((d) => ({ account: d, date: d.payout!.earliestEstimatedDate! }))
    .sort((a, b) => compareDates(a.date, b.date))
    .slice(0, 5);

  const recent: ActivityItem[] = [];
  for (const d of active) {
    const last = d.account.ledger.days.at(-1);
    if (last) recent.push({ date: last.date, label: d.account.nickname, detail: "Trading day logged", tone: last.netPnl >= 0 ? "accent" : "loss" });
    for (const p of d.account.ledger.payouts) recent.push({ date: p.date, label: d.account.nickname, detail: "Payout recorded", tone: "accent" });
  }
  recent.sort((a, b) => compareDates(b.date, a.date));

  return {
    activeAccounts: active.length,
    funded: active.filter((d) => d.account.type !== "evaluation").length,
    evaluation: active.filter((d) => d.account.type === "evaluation").length,
    live: active.filter((d) => d.account.type === "live_funded").length,
    todayPnl: sumDays(today),
    weekPnl: sumDays(wk),
    monthPnl: sumDays(month),
    rangePnl: sumDays(start),
    payoutsGross,
    cashReceived,
    feesPaid,
    otherExpenses,
    lifetimeNetCash: cashReceived - feesPaid - otherExpenses,
    eligibleGross: eligible.reduce((s, d) => s + (d.payout?.maxWithdrawableNow ?? 0), 0),
    eligibleTraderShare: eligible.reduce((s, d) => s + (d.payout?.estimatedTraderShare ?? 0), 0),
    eligibleCount: eligible.length,
    approaching: active
      .filter((d) => d.drawdown.overallStatus !== "healthy")
      .sort((a, b) => a.drawdown.remainingShareBps - b.drawdown.remainingShareBps),
    cumulative,
    daily,
    byFirm: [...firms.entries()].map(([f, v]) => ({ firm: f, ...v })).sort((a, b) => b.count - a.count),
    upcomingPayouts,
    recent: recent.slice(0, 8),
  };
}
