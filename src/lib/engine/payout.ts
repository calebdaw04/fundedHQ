import { assertCents, type Cents } from "./money";
import { addDays, addTradingDays, assertIsoDate, isWeekday, maxDate, type IsoDate } from "./dates";
import { computeConsistency, consistencyPeriodDays, type ConsistencyResult } from "./consistency";
import { computeDrawdown, type DrawdownResult } from "./drawdown";
import type { AccountLedger, DrawdownRuleSet, PayoutRuleSet, Requirement, WarningLevels } from "./types";
import { priorPayouts, splitForPayout, splitScheduleOf, validateSplitSchedule } from "./split";

export type PayoutStatus =
  /** Every verifiable requirement is met. Still subject to the firm's approval. */
  | "eligible_estimate"
  /** Rules are known and at least one requirement is not met yet. */
  | "not_yet_eligible"
  /** A rule or data point needed for the decision is missing. */
  | "unable_to_verify"
  /** The account is at or past its failure threshold. */
  | "blocked_by_drawdown";

export interface PayoutCheck {
  key:
    | "trading_days"
    | "winning_days"
    | "consistency"
    | "frequency"
    | "minimum_amount"
    | "payout_count"
    | "drawdown";
  label: string;
  met: boolean;
  detail: string;
}

export interface PayoutEvaluation {
  status: PayoutStatus;
  missing: string[];
  checks: PayoutCheck[];
  balance: Cents;
  /** Balance that must remain after a withdrawal (starting balance + safety buffer). */
  requiredBalance: Cents | null;
  safetyBuffer: Cents | null;
  /** Largest withdrawal the rules allow right now, before the profit split. */
  maxWithdrawableNow: Cents;
  minPayout: Cents | null;
  maxPayout: Cents | null;
  /** Trader's share of maxWithdrawableNow, after the profit split. */
  estimatedTraderShare: Cents | null;
  /** The split applied to the next payout, or null when unknown. */
  profitSplit: { description: string; effectiveBps: number } | null;
  tradingDaysCompleted: number;
  tradingDaysRemaining: number | null;
  winningDaysCompleted: number;
  winningDaysRemaining: number | null;
  consistency: ConsistencyResult | null;
  lastPayoutDate: IsoDate | null;
  payoutCount: number;
  /**
   * Earliest date every date-based requirement could be met, assuming each
   * remaining trading day qualifies. Null when it cannot be estimated.
   */
  earliestEstimatedDate: IsoDate | null;
  /** Post-withdrawal figures for maxWithdrawableNow. */
  postWithdrawal: { balance: Cents; failureThreshold: Cents; remainingCushion: Cents } | null;
  drawdown: DrawdownResult;
  disclaimer: string;
}

export const PAYOUT_DISCLAIMER =
  "Estimate only. Payout approval, timing and amount are decided by your prop firm under its official rules.";

const known = <T>(value: Requirement<T>): value is T => value !== null && value !== "none";

function missingRules(rules: PayoutRuleSet): string[] {
  const missing: string[] = [];
  if (splitScheduleOf(rules) === null) missing.push("Profit split");
  if (rules.minPayout === null) missing.push("Minimum payout");
  if (rules.maxPayout === null) missing.push("Maximum payout");
  if (rules.requiredTradingDays === null) missing.push("Required trading days");
  if (rules.requiredWinningDays === null) missing.push("Required winning days");
  if (known(rules.requiredWinningDays) && rules.minWinningDayProfit === null) missing.push("Minimum winning-day profit");
  if (rules.payoutFrequencyDays === null) missing.push("Payout frequency");
  if (rules.consistency === null) missing.push("Consistency rule");
  if (rules.safetyBuffer === null) missing.push("Safety buffer");
  if (rules.maxPayoutCount === null) missing.push("Maximum number of payouts");
  return missing;
}

function validatePayoutRules(rules: PayoutRuleSet): void {
  if (rules.splitSchedule) validateSplitSchedule(rules.splitSchedule);
  if (rules.profitSplitBps !== null && (!Number.isInteger(rules.profitSplitBps) || rules.profitSplitBps < 0 || rules.profitSplitBps > 10_000)) {
    throw new RangeError("profit split must be between 0% and 100%");
  }
  for (const [label, v] of [["minPayout", rules.minPayout], ["maxPayout", rules.maxPayout], ["safetyBuffer", rules.safetyBuffer]] as const) {
    if (known(v)) {
      assertCents(v, label);
      if (v < 0) throw new RangeError(`${label} cannot be negative`);
    }
  }
  if (known(rules.minPayout) && known(rules.maxPayout) && rules.maxPayout < rules.minPayout) {
    throw new RangeError("maximum payout cannot be below the minimum payout");
  }
  for (const [label, v] of [
    ["requiredTradingDays", rules.requiredTradingDays],
    ["requiredWinningDays", rules.requiredWinningDays],
    ["payoutFrequencyDays", rules.payoutFrequencyDays],
    ["maxPayoutCount", rules.maxPayoutCount],
  ] as const) {
    if (known(v) && (!Number.isInteger(v) || v < 0)) throw new RangeError(`${label} must be a whole number ≥ 0`);
  }
}

export interface PayoutContext {
  ledger: AccountLedger;
  drawdownRules: DrawdownRuleSet;
  /** Null when the account has no payout rules on record. */
  payoutRules: PayoutRuleSet | null;
  today: IsoDate;
  warningLevels?: WarningLevels;
}

export function evaluatePayout(ctx: PayoutContext): PayoutEvaluation {
  assertIsoDate(ctx.today, "today");
  const drawdown = computeDrawdown(ctx.ledger, ctx.drawdownRules, { today: ctx.today, warningLevels: ctx.warningLevels });
  const rules = ctx.payoutRules;
  const payouts = [...ctx.ledger.payouts].sort((a, b) => (a.date < b.date ? -1 : 1));
  const lastPayoutDate = payouts.at(-1)?.date ?? null;

  const base = {
    balance: drawdown.balance,
    lastPayoutDate,
    payoutCount: payouts.length,
    drawdown,
    disclaimer: PAYOUT_DISCLAIMER,
  };

  if (!rules) {
    return {
      ...base,
      status: "unable_to_verify",
      missing: ["Payout rules for this account"],
      checks: [],
      requiredBalance: null,
      safetyBuffer: null,
      maxWithdrawableNow: 0,
      minPayout: null,
      maxPayout: null,
      estimatedTraderShare: null,
      profitSplit: null,
      tradingDaysCompleted: ctx.ledger.days.length,
      tradingDaysRemaining: null,
      winningDaysCompleted: 0,
      winningDaysRemaining: null,
      consistency: null,
      earliestEstimatedDate: null,
      postWithdrawal: null,
    };
  }

  validatePayoutRules(rules);
  const missing = missingRules(rules);

  const countDays = rules.countsResetAfterPayout && lastPayoutDate
    ? ctx.ledger.days.filter((d) => d.date > lastPayoutDate)
    : [...ctx.ledger.days];
  const tradingDaysCompleted = countDays.length;
  const winMin = rules.minWinningDayProfit ?? 0;
  const winningDaysCompleted = countDays.filter((d) => d.netPnl > 0 && d.netPnl >= winMin).length;

  const tradingDaysRemaining = known(rules.requiredTradingDays) ? Math.max(0, rules.requiredTradingDays - tradingDaysCompleted)
    : rules.requiredTradingDays === "none" ? 0 : null;
  const winningDaysRemaining = known(rules.requiredWinningDays) ? Math.max(0, rules.requiredWinningDays - winningDaysCompleted)
    : rules.requiredWinningDays === "none" ? 0 : null;

  let consistency: ConsistencyResult | null = null;
  if (known(rules.consistency)) {
    const period = consistencyPeriodDays(ctx.ledger.days, ctx.ledger.payouts, rules.consistency.period);
    consistency = computeConsistency(period.days, rules.consistency, period.periodStart);
  }

  const safetyBuffer = known(rules.safetyBuffer) ? rules.safetyBuffer : rules.safetyBuffer === "none" ? 0 : null;
  const requiredBalance = safetyBuffer === null ? null : ctx.ledger.startingBalance + safetyBuffer;
  const minPayout = known(rules.minPayout) ? rules.minPayout : rules.minPayout === "none" ? 0 : null;
  const maxPayout = known(rules.maxPayout) ? rules.maxPayout : null;

  let maxWithdrawable = requiredBalance === null ? 0 : Math.max(0, drawdown.balance - requiredBalance);
  if (maxPayout !== null) maxWithdrawable = Math.min(maxWithdrawable, maxPayout);

  const checks: PayoutCheck[] = [];
  if (known(rules.requiredTradingDays)) {
    checks.push({
      key: "trading_days",
      label: "Trading days",
      met: tradingDaysRemaining === 0,
      detail: `${tradingDaysCompleted} of ${rules.requiredTradingDays}${rules.countsResetAfterPayout && lastPayoutDate ? " since last payout" : ""}`,
    });
  }
  if (known(rules.requiredWinningDays)) {
    checks.push({
      key: "winning_days",
      label: "Winning days",
      met: winningDaysRemaining === 0,
      detail: `${winningDaysCompleted} of ${rules.requiredWinningDays}${winMin > 0 ? ` (days ≥ $${(winMin / 100).toFixed(2)})` : ""}`,
    });
  }
  if (consistency) {
    checks.push({
      key: "consistency",
      label: "Consistency",
      met: consistency.status === "within",
      detail:
        consistency.percentageBps === null
          ? consistency.status === "no_profitable_days" ? "No qualifying profitable day yet" : "Net profit is zero or negative"
          : `Largest day is ${(consistency.percentageBps / 100).toFixed(1)}% of net profit (limit ${(consistency.thresholdBps / 100).toFixed(1)}%)`,
    });
  }
  let frequencyDate: IsoDate | null = null;
  if (known(rules.payoutFrequencyDays) && lastPayoutDate) {
    frequencyDate = addDays(lastPayoutDate, rules.payoutFrequencyDays);
    checks.push({
      key: "frequency",
      label: "Time since last payout",
      met: ctx.today >= frequencyDate,
      detail: `Next request allowed from ${frequencyDate}`,
    });
  }
  if (known(rules.maxPayoutCount)) {
    checks.push({
      key: "payout_count",
      label: "Payouts used",
      met: payouts.length < rules.maxPayoutCount,
      detail: `${payouts.length} of ${rules.maxPayoutCount}`,
    });
  }
  if (minPayout !== null && requiredBalance !== null) {
    checks.push({
      key: "minimum_amount",
      label: "Withdrawable amount",
      met: maxWithdrawable > 0 && maxWithdrawable >= minPayout,
      detail: `$${(maxWithdrawable / 100).toFixed(2)} above the required balance (minimum $${(minPayout / 100).toFixed(2)})`,
    });
  }
  checks.push({
    key: "drawdown",
    label: "Drawdown",
    met: drawdown.remainingCushion > 0,
    detail: drawdown.remainingCushion > 0 ? "Above the failure threshold" : "At or below the failure threshold",
  });

  let postWithdrawal: PayoutEvaluation["postWithdrawal"] = null;
  if (maxWithdrawable > 0) {
    const scenario = simulateWithdrawal(ctx, maxWithdrawable);
    postWithdrawal = {
      balance: scenario.balanceAfter,
      failureThreshold: scenario.failureThresholdAfter,
      remainingCushion: scenario.remainingCushionAfter,
    };
    if (scenario.remainingCushionAfter <= 0) {
      const ddCheck = checks.find((c) => c.key === "drawdown")!;
      ddCheck.met = false;
      ddCheck.detail = "Withdrawing the full amount would leave no drawdown cushion";
    }
  }

  // Earliest date: date-based requirements, assuming every remaining trading day qualifies.
  let earliest: IsoDate | null = null;
  if (missing.length === 0) {
    const daysNeeded = Math.max(tradingDaysRemaining ?? 0, winningDaysRemaining ?? 0);
    const todayCounts = isWeekday(ctx.today) && !ctx.ledger.days.some((d) => d.date === ctx.today);
    let byDays: IsoDate = ctx.today;
    if (daysNeeded > 0) byDays = todayCounts ? addTradingDays(ctx.today, daysNeeded - 1) : addTradingDays(ctx.today, daysNeeded);
    earliest = frequencyDate ? maxDate(byDays, frequencyDate) : byDays;
  }

  const schedule = splitScheduleOf(rules);
  const nextSplit = schedule ? splitForPayout(schedule, priorPayouts(payouts), maxWithdrawable) : null;
  const estimatedTraderShare = nextSplit ? nextSplit.traderShare : null;
  const profitSplit = schedule
    ? (() => {
        // Describe the split that applies to the next payout, even when nothing is withdrawable yet.
        const probe = splitForPayout(schedule, priorPayouts(payouts), Math.max(maxWithdrawable, 100));
        return { description: nextSplit && maxWithdrawable > 0 ? nextSplit.description : probe.description, effectiveBps: probe.effectiveBps };
      })()
    : null;

  let status: PayoutStatus;
  if (drawdown.remainingCushion <= 0) status = "blocked_by_drawdown";
  else if (missing.length > 0) status = "unable_to_verify";
  else status = checks.every((c) => c.met) ? "eligible_estimate" : "not_yet_eligible";

  return {
    ...base,
    status,
    missing,
    checks,
    requiredBalance,
    safetyBuffer,
    maxWithdrawableNow: maxWithdrawable,
    minPayout,
    maxPayout,
    estimatedTraderShare,
    profitSplit,
    tradingDaysCompleted,
    tradingDaysRemaining,
    winningDaysCompleted,
    winningDaysRemaining,
    consistency,
    earliestEstimatedDate: earliest,
    postWithdrawal,
  };
}

export interface WithdrawalScenario {
  amount: Cents;
  balanceAfter: Cents;
  failureThresholdAfter: Cents;
  remainingCushionAfter: Cents;
  traderShare: Cents | null;
  warnings: string[];
}

/** Hypothetical withdrawal dated `today`: effect on balance and drawdown cushion. */
export function simulateWithdrawal(ctx: PayoutContext, amount: Cents): WithdrawalScenario {
  assertCents(amount, "withdrawal amount");
  if (amount <= 0) throw new RangeError("withdrawal amount must be greater than zero");
  const ledger: AccountLedger = {
    ...ctx.ledger,
    payouts: [...ctx.ledger.payouts, { date: ctx.today, grossAmount: amount, deductedFromBalance: true }],
  };
  const after = computeDrawdown(ledger, ctx.drawdownRules, { today: ctx.today, warningLevels: ctx.warningLevels });
  const warnings: string[] = [];
  const rules = ctx.payoutRules;
  if (rules) {
    if (known(rules.minPayout) && amount < rules.minPayout) warnings.push("Below the minimum payout amount.");
    if (known(rules.maxPayout) && amount > rules.maxPayout) warnings.push("Above the maximum payout amount.");
    if (known(rules.safetyBuffer) && after.balance < ctx.ledger.startingBalance + rules.safetyBuffer) {
      warnings.push("Leaves the balance below the required safety buffer.");
    }
  } else {
    warnings.push("No payout rules on record, so limits could not be checked.");
  }
  if (after.remainingCushion <= 0) warnings.push("Leaves the account at or below its failure threshold.");
  return {
    amount,
    balanceAfter: after.balance,
    failureThresholdAfter: after.failureThreshold,
    remainingCushionAfter: after.remainingCushion,
    traderShare: (() => {
      const schedule = splitScheduleOf(rules);
      return schedule ? splitForPayout(schedule, priorPayouts(ctx.ledger.payouts), amount).traderShare : null;
    })(),
    warnings,
  };
}
