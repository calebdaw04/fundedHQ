import {
  computeDrawdown,
  evaluatePayout,
  type AccountLedger,
  type AccountType,
  type Cents,
  type DataSource,
  type DrawdownResult,
  type DrawdownRuleSet,
  type IsoDate,
  type PayoutEvaluation,
  type PayoutRuleSet,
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

/** Short labels for compact lists. */
export const TYPE_SHORT: Record<AccountType, string> = {
  evaluation: "Eval",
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
  /** Evaluation, activation and reset fees paid for this account. */
  feesPaid: Cents;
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

export function deriveAccount(account: Account, today: IsoDate): DerivedAccount {
  const drawdown = computeDrawdown(account.ledger, account.drawdownRules, { today });
  const funded = account.type !== "evaluation";
  const payout = funded
    ? evaluatePayout({ ledger: account.ledger, drawdownRules: account.drawdownRules, payoutRules: account.payoutRules, today })
    : null;
  const days = account.ledger.days;
  const accountPnl = drawdown.balance - account.ledger.startingBalance;
  const split = account.payoutRules?.profitSplitBps ?? null;
  const cashReceived = account.ledger.payouts.reduce((sum, p) => {
    if (p.netReceived != null) return sum + p.netReceived;
    return split === null ? sum : sum + Math.round((p.grossAmount * split) / 10_000);
  }, 0);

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
