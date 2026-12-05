import {
  cashReceivedFromPayouts,
  computeDrawdown,
  splitScheduleOf,
  evaluatePayout,
  type AccountLedger,
  type ConsistencyRuleSet,
  type AccountType,
  type Cents,
  type DataSource,
  type DrawdownResult,
  type DrawdownRuleSet,
  type IsoDate,
  type PayoutEvaluation,
  type PayoutRuleSet,
  type WarningLevels,
} from "@/lib/engine";

export type DisplayStatus =
  | "active"
  | "evaluation_passed"
  | "funded"
  | "payout_eligible"
  | "at_risk"
  | "failed"
  | "archived";

export const STATUS_LABEL: Record<DisplayStatus, string> = {
  active: "Active",
  evaluation_passed: "Evaluation passed",
  funded: "Active",
  payout_eligible: "Payout eligible",
  at_risk: "At risk",
  failed: "Breached",
  archived: "Archived",
};

export const TYPE_LABEL: Record<AccountType, string> = {
  evaluation: "Evaluation",
  sim_funded: "Simulated funded",
  live_funded: "Live funded",
};

export type ExpenseCategory =
  | "evaluation_fee"
  | "activation_fee"
  | "reset_fee"
  | "monthly_account_fee"
  | "platform_subscription"
  | "market_data"
  | "trade_copier"
  | "education"
  | "other";

export const EXPENSE_LABEL: Record<ExpenseCategory, string> = {
  evaluation_fee: "Evaluation fees",
  activation_fee: "Activation fees",
  reset_fee: "Reset fees",
  monthly_account_fee: "Monthly account fees",
  platform_subscription: "Trading platform subscriptions",
  market_data: "Market data",
  trade_copier: "Trade copier subscriptions",
  education: "Educational expenses",
  other: "Other expenses",
};

export const EXPENSE_CATEGORIES = Object.keys(EXPENSE_LABEL) as ExpenseCategory[];

/** Fee categories that belong to one account; they make up that account's fees paid. */
export const ACCOUNT_FEE_CATEGORIES: readonly ExpenseCategory[] = ["evaluation_fee", "activation_fee", "reset_fee", "monthly_account_fee"];

/** A business cost. Account fees are expenses linked to an account. */
export interface Expense {
  id: string;
  date: IsoDate;
  category: ExpenseCategory;
  description: string;
  amount: Cents;
  /** The account this cost belongs to, if any. */
  accountId: string | null;
  /** The prop firm this cost belongs to when it isn't linked to an account. */
  firm?: string | null;
  /** "email" when it was read from a forwarded firm email. */
  source?: "manual" | "email" | "bank";
}

/** Cash received from a firm that isn't recorded on an account (e.g. read from a payout email). */
export interface ReceivedPayout {
  id: string;
  date: IsoDate;
  firm: string;
  amount: Cents;
  source: "manual" | "email" | "bank";
  note: string;
}

/** True when the expense is one of an existing account's fees (counted in that account's fees paid). */
export function isAccountFee(e: Expense, accountIds: ReadonlySet<string>): boolean {
  return e.accountId !== null && accountIds.has(e.accountId) && ACCOUNT_FEE_CATEGORIES.includes(e.category);
}

/** Each account's fees paid, from its fee expenses. */
export function feesByAccount(expenses: readonly Expense[], accountIds: ReadonlySet<string>): Map<string, Cents> {
  const out = new Map<string, Cents>();
  for (const e of expenses) if (isAccountFee(e, accountIds)) out.set(e.accountId!, (out.get(e.accountId!) ?? 0) + e.amount);
  return out;
}

/** Labels shown next to account names. */
export const TYPE_SHORT: Record<AccountType, string> = {
  evaluation: "Evaluation",
  sim_funded: "Funded",
  live_funded: "Live",
};

export interface Account {
  id: string;
  nickname: string;
  identifier: string;
  firm: string;
  plan: string;
  type: AccountType;
  platform: string;
  purchaseDate: IsoDate;
  activationDate: IsoDate | null;
  accountSize: Cents;
  ledger: AccountLedger;
  drawdownRules: DrawdownRuleSet;
  payoutRules: PayoutRuleSet | null;
  profitTarget: Cents | null;
  minTradingDaysToPass: number | null;
  /** Evaluation consistency rule: a rule, "none" when the firm has none, or null/absent when unknown. */
  evaluationConsistency?: ConsistencyRuleSet | "none" | null;
  /** Evaluation, activation, reset and monthly fees paid for this account (from its fee expenses). */
  feesPaid: Cents;
  /** The rule template version this account was set up from (kept unless the trader applies a newer one). */
  ruleVersionId: string | null;
  failed: boolean;
  archived: boolean;
  notes: string;
  dataSource: DataSource;
  updatedAt: string;
}

export interface DerivedAccount {
  account: Account;
  drawdown: DrawdownResult;
  payout: PayoutEvaluation | null;
  status: DisplayStatus;
  /**
   * Breached accounts are no longer applicable and are left out of the dashboard.
   * "threshold": the recorded balance reached the max drawdown floor.
   * "daily_loss": the daily loss limit was reached and the account's rules make
   * that a hard breach (e.g. Alpha Funded). Otherwise daily-loss hits don't count,
   * since many firms only lock the account for the rest of the day.
   * "manual": the trader marked it breached.
   */
  breached: boolean;
  breachReason: "threshold" | "daily_loss" | "manual" | null;
  /** P&L on the account relative to its starting balance (notional, not cash). */
  accountPnl: Cents;
  todayPnl: Cents;
  tradingDays: number;
  winningDays: number;
  /** Cash actually received from payouts (net when recorded, otherwise gross × split). */
  cashReceived: Cents;
}

export function deriveAccount(account: Account, today: IsoDate, warningLevels?: WarningLevels): DerivedAccount {
  const drawdown = computeDrawdown(account.ledger, account.drawdownRules, { today, warningLevels });
  const funded = account.type !== "evaluation";
  const payout = funded
    ? evaluatePayout({ ledger: account.ledger, drawdownRules: account.drawdownRules, payoutRules: account.payoutRules, today })
    : null;
  const days = account.ledger.days;
  const accountPnl = drawdown.balance - account.ledger.startingBalance;
  // Recorded net amounts first; otherwise the account's split schedule, in payout order.
  const cashReceived = cashReceivedFromPayouts(account.ledger.payouts, splitScheduleOf(account.payoutRules)) ?? 0;

  const hitThreshold = drawdown.remainingCushion <= 0;
  const breachReason = hitThreshold ? "threshold" : drawdown.dailyLossBreachDate ? "daily_loss" : account.failed ? "manual" : null;
  const breached = breachReason !== null;

  let status: DisplayStatus;
  if (account.archived) status = "archived";
  else if (breached) status = "failed";
  else if (drawdown.overallStatus === "potential_breach" || drawdown.overallStatus === "high_risk") status = "at_risk";
  else if (payout?.status === "eligible_estimate") status = "payout_eligible";
  else if (funded) status = "funded";
  else if (
    account.profitTarget !== null &&
    accountPnl >= account.profitTarget &&
    (account.minTradingDaysToPass === null || days.length >= account.minTradingDaysToPass)
  ) status = "evaluation_passed";
  else status = "active";

  return {
    account,
    drawdown,
    payout,
    status,
    breached,
    breachReason,
    accountPnl,
    todayPnl: days.filter((d) => d.date === today).reduce((s, d) => s + d.netPnl, 0),
    tradingDays: days.length,
    winningDays: days.filter((d) => d.netPnl > 0).length,
    cashReceived,
  };
}
