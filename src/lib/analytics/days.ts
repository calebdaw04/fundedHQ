import { compareDates, type Cents, type DataSource, type IsoDate } from "@/lib/engine";
import type { DerivedAccount } from "@/lib/demo/model";

/** Which accounts feed a calendar or analytics view. */
export interface AccountFilter {
  firm?: string | null;
  accountId?: string | null;
  type?: "evaluation" | "funded" | null;
  /** Breached and archived accounts are left out unless this is true. */
  includeInactive?: boolean;
}

export function filterAccounts(all: readonly DerivedAccount[], f: AccountFilter = {}): DerivedAccount[] {
  return all.filter((d) => {
    if (f.accountId) return d.account.id === f.accountId;
    if (!f.includeInactive && (d.breached || d.account.archived)) return false;
    if (f.firm && d.account.firm !== f.firm) return false;
    if (f.type === "evaluation" && d.account.type !== "evaluation") return false;
    if (f.type === "funded" && d.account.type === "evaluation") return false;
    return true;
  });
}

export interface AccountDay {
  accountId: string;
  nickname: string;
  firm: string;
  pnl: Cents;
  trades: number | null;
  winningTrades: number | null;
  source: DataSource;
}

/** All accounts' P&L for one date. Trade counts are null when no account reported them. */
export interface CombinedDay {
  date: IsoDate;
  pnl: Cents;
  trades: number | null;
  winningTrades: number | null;
  accounts: AccountDay[];
}

/** Each date's P&L summed across the given accounts, oldest first. */
export function combineDays(accounts: readonly DerivedAccount[], from: IsoDate | null = null, to: IsoDate | null = null): CombinedDay[] {
  const byDate = new Map<IsoDate, CombinedDay>();
  for (const d of accounts) {
    for (const day of d.account.ledger.days) {
      if ((from && day.date < from) || (to && day.date > to)) continue;
      const c = byDate.get(day.date) ?? { date: day.date, pnl: 0, trades: null, winningTrades: null, accounts: [] };
      c.pnl += day.netPnl;
      if (day.trades != null) c.trades = (c.trades ?? 0) + day.trades;
      if (day.winningTrades != null) c.winningTrades = (c.winningTrades ?? 0) + day.winningTrades;
      c.accounts.push({
        accountId: d.account.id,
        nickname: d.account.nickname,
        firm: d.account.firm,
        pnl: day.netPnl,
        trades: day.trades ?? null,
        winningTrades: day.winningTrades ?? null,
        source: day.source ?? "manual",
      });
      byDate.set(day.date, c);
    }
  }
  return [...byDate.values()].sort((a, b) => compareDates(a.date, b.date));
}

export type DayOutcome = "win" | "loss" | "breakeven";

export function outcomeOf(pnl: Cents): DayOutcome {
  return pnl > 0 ? "win" : pnl < 0 ? "loss" : "breakeven";
}
