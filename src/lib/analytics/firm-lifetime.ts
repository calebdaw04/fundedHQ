import { cashPerPayout, splitScheduleOf, type Cents } from "@/lib/engine";
import type { DerivedAccount, Expense } from "@/lib/demo/model";

/** Everything spent at and received from one prop firm, over all time. */
export interface FirmLifetime {
  firm: string;
  /** Accounts at this firm, including failed and archived ones. */
  accounts: number;
  evaluationFees: Cents;
  activationFees: Cents;
  /** Reset and monthly account fees. */
  resetAndMonthlyFees: Cents;
  /** Other costs linked to this firm's accounts (data, platforms, copiers…). */
  otherCosts: Cents;
  totalSpent: Cents;
  payoutCount: number;
  /** Before the profit split. */
  grossPayouts: Cents;
  /** Net amounts when recorded, otherwise gross × the account's split (an estimate). */
  cashReceived: Cents;
  /** Payouts whose cash amount was worked out from the split. */
  estimatedPayouts: number;
  /** Payouts with no recorded cash amount and no split on file (not counted). */
  unknownPayouts: number;
  /** Cash received − total spent. */
  net: Cents;
}

/**
 * Lifetime spend and payouts per prop firm, from the trader's accounts and the
 * expenses linked to them. Costs not linked to an account can't be tied to a firm,
 * so they're left out. Firms are sorted by total spent, largest first.
 */
export function firmLifetime(accounts: readonly DerivedAccount[], expenses: readonly Expense[]): FirmLifetime[] {
  const firmOf = new Map(accounts.map((d) => [d.account.id, d.account.firm]));
  const out = new Map<string, FirmLifetime>();
  const get = (firm: string) => {
    let f = out.get(firm);
    if (!f) {
      f = { firm, accounts: 0, evaluationFees: 0, activationFees: 0, resetAndMonthlyFees: 0, otherCosts: 0, totalSpent: 0, payoutCount: 0, grossPayouts: 0, cashReceived: 0, estimatedPayouts: 0, unknownPayouts: 0, net: 0 };
      out.set(firm, f);
    }
    return f;
  };

  for (const d of accounts) {
    const f = get(d.account.firm);
    f.accounts++;
    for (const p of cashPerPayout(d.account.ledger.payouts, splitScheduleOf(d.account.payoutRules))) {
      f.payoutCount++;
      f.grossPayouts += p.payout.grossAmount;
      if (p.cash === null) f.unknownPayouts++;
      else f.cashReceived += p.cash;
      if (p.estimated) f.estimatedPayouts++;
    }
  }

  for (const e of expenses) {
    const firm = e.accountId ? firmOf.get(e.accountId) : undefined;
    if (!firm) continue;
    const f = get(firm);
    if (e.category === "evaluation_fee") f.evaluationFees += e.amount;
    else if (e.category === "activation_fee") f.activationFees += e.amount;
    else if (e.category === "reset_fee" || e.category === "monthly_account_fee") f.resetAndMonthlyFees += e.amount;
    else f.otherCosts += e.amount;
  }

  for (const f of out.values()) {
    f.totalSpent = f.evaluationFees + f.activationFees + f.resetAndMonthlyFees + f.otherCosts;
    f.net = f.cashReceived - f.totalSpent;
  }
  return [...out.values()].sort((a, b) => b.totalSpent - a.totalSpent || a.firm.localeCompare(b.firm));
}
