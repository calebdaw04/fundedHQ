import { cashPerPayout, splitScheduleOf, type Bps, type Cents, type IsoDate } from "@/lib/engine";
import { ACCOUNT_FEE_CATEGORIES, EXPENSE_CATEGORIES, type DerivedAccount, type Expense, type ExpenseCategory, type ReceivedPayout } from "@/lib/demo/model";
import { monthLabel } from "./stats";

export interface CashflowGroup {
  key: string;
  label: string;
  grossPayouts: Cents;
  cashReceived: Cents;
  costs: Cents;
  /** Cash received − costs. */
  net: Cents;
}

export interface Cashflow {
  grossPayouts: Cents;
  /** Cash received, where it is known (recorded or worked out from the split). */
  cashReceived: Cents;
  payoutCount: number;
  /** Payouts whose cash was worked out from the profit split rather than recorded. */
  estimatedPayouts: number;
  /** Payouts with no recorded cash and no split on file: left out of cash received. */
  unknownPayouts: number;
  accountFees: Cents;
  otherCosts: Cents;
  totalCosts: Cents;
  netCash: Cents;
  /** Net cash ÷ total costs. Null when there are no costs. */
  returnOnCostsBps: Bps | null;
  byMonth: CashflowGroup[];
  byFirm: CashflowGroup[];
  byAccount: CashflowGroup[];
  byCategory: { category: ExpenseCategory; amount: Cents }[];
}

export interface CashflowOptions {
  from?: IsoDate | null;
  to?: IsoDate | null;
  /** Count costs not linked to any account (subscriptions, education…). True for whole-business views. */
  includeUnlinkedCosts: boolean;
  /** Cash received outside account ledgers (forwarded payout emails); whole-business views only. */
  receivedPayouts?: readonly ReceivedPayout[];
}

export const UNLINKED = "Not linked to an account";

/**
 * Real money in and out: cash received from payouts against fees and expenses.
 * Simulated account balances never enter this.
 */
export function cashflow(accounts: readonly DerivedAccount[], expenses: readonly Expense[], opts: CashflowOptions): Cashflow {
  const inRange = (d: IsoDate) => (!opts.from || d >= opts.from) && (!opts.to || d <= opts.to);
  const byId = new Map(accounts.map((d) => [d.account.id, d.account]));
  const month = new Map<string, CashflowGroup>();
  const firm = new Map<string, CashflowGroup>();
  const account = new Map<string, CashflowGroup>();
  const group = (map: Map<string, CashflowGroup>, key: string, label: string) => {
    let g = map.get(key);
    if (!g) map.set(key, (g = { key, label, grossPayouts: 0, cashReceived: 0, costs: 0, net: 0 }));
    return g;
  };
  const add = (key: { month: string; firm: string; accountId: string | null; accountLabel: string }, gross: Cents, cash: Cents, cost: Cents) => {
    for (const g of [
      group(month, key.month, monthLabel(key.month)),
      group(firm, key.firm, key.firm),
      group(account, key.accountId ?? UNLINKED, key.accountLabel),
    ]) {
      g.grossPayouts += gross;
      g.cashReceived += cash;
      g.costs += cost;
      g.net += cash - cost;
    }
  };

  let gross = 0, cash = 0, count = 0, estimated = 0, unknown = 0;
  for (const d of accounts) {
    const a = d.account;
    for (const p of cashPerPayout(a.ledger.payouts, splitScheduleOf(a.payoutRules))) {
      if (!inRange(p.payout.date)) continue;
      count++;
      gross += p.payout.grossAmount;
      if (p.cash === null) unknown++;
      else cash += p.cash;
      if (p.estimated) estimated++;
      add({ month: p.payout.date.slice(0, 7), firm: a.firm, accountId: a.id, accountLabel: a.nickname }, p.payout.grossAmount, p.cash ?? 0, 0);
    }
  }

  for (const r of opts.receivedPayouts ?? []) {
    if (!inRange(r.date)) continue;
    count++;
    gross += r.amount;
    cash += r.amount;
    add({ month: r.date.slice(0, 7), firm: r.firm, accountId: null, accountLabel: UNLINKED }, r.amount, r.amount, 0);
  }

  let fees = 0, other = 0;
  const category = new Map<ExpenseCategory, Cents>();
  for (const e of expenses) {
    if (!inRange(e.date)) continue;
    const a = e.accountId ? byId.get(e.accountId) : undefined;
    if (!a && !opts.includeUnlinkedCosts) continue;
    if (a && ACCOUNT_FEE_CATEGORIES.includes(e.category)) fees += e.amount;
    else other += e.amount;
    category.set(e.category, (category.get(e.category) ?? 0) + e.amount);
    add({ month: e.date.slice(0, 7), firm: a?.firm ?? e.firm ?? UNLINKED, accountId: a?.id ?? null, accountLabel: a?.nickname ?? UNLINKED }, 0, 0, e.amount);
  }

  const totalCosts = fees + other;
  const net = cash - totalCosts;
  const sortNet = (m: Map<string, CashflowGroup>) => [...m.values()].sort((x, y) => y.net - x.net);
  return {
    grossPayouts: gross,
    cashReceived: cash,
    payoutCount: count,
    estimatedPayouts: estimated,
    unknownPayouts: unknown,
    accountFees: fees,
    otherCosts: other,
    totalCosts,
    netCash: net,
    returnOnCostsBps: totalCosts > 0 ? Math.round((net * 10_000) / totalCosts) : null,
    byMonth: [...month.values()].sort((x, y) => (x.key < y.key ? -1 : 1)),
    byFirm: sortNet(firm),
    byAccount: sortNet(account),
    byCategory: EXPENSE_CATEGORIES.filter((c) => category.has(c)).map((c) => ({ category: c, amount: category.get(c)! })),
  };
}
