import { cashPerPayout, splitScheduleOf, type Cents } from "@/lib/engine";
import type { DerivedAccount, Expense, ReceivedPayout } from "@/lib/demo/model";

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
  /** Payouts read from forwarded emails (cash received, not on an account). */
  emailPayouts: number;
  /** Payouts read from the connected bank. */
  bankPayouts: number;
  /** Cash received − total spent. */
  net: Cents;
}

/**
 * Lifetime spend and payouts per prop firm: payouts recorded on the trader's
 * accounts, cash received outside them (forwarded payout emails), fees linked to
 * an account, and fees tagged with a firm but no account. Costs tied to neither
 * are left out. Firms are sorted by total spent, largest first.
 */
export function firmLifetime(accounts: readonly DerivedAccount[], expenses: readonly Expense[], received: readonly ReceivedPayout[] = []): FirmLifetime[] {
  const firmOf = new Map(accounts.map((d) => [d.account.id, d.account.firm]));
  const out = new Map<string, FirmLifetime>();
  const get = (firm: string) => {
    let f = out.get(firm);
    if (!f) {
      f = { firm, accounts: 0, evaluationFees: 0, activationFees: 0, resetAndMonthlyFees: 0, otherCosts: 0, totalSpent: 0, payoutCount: 0, grossPayouts: 0, cashReceived: 0, estimatedPayouts: 0, unknownPayouts: 0, emailPayouts: 0, bankPayouts: 0, net: 0 };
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

  for (const r of received) {
    const f = get(r.firm);
    f.payoutCount++;
    f.grossPayouts += r.amount;
    f.cashReceived += r.amount;
    if (r.source === "email") f.emailPayouts++;
    if (r.source === "bank") f.bankPayouts++;
  }

  for (const e of expenses) {
    const firm = (e.accountId ? firmOf.get(e.accountId) : undefined) ?? e.firm ?? undefined;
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
