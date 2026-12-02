import { assertCents, ceilDiv, type Bps, type Cents } from "./money";
import { compareDates, type IsoDate } from "./dates";
import type { ConsistencyRuleSet, DayRecord, PayoutRecord } from "./types";

export type ConsistencyStatus =
  /** Largest day is within the allowed share of net profit. */
  | "within"
  /** Largest day is above the allowed share. */
  | "exceeds"
  /** There is a qualifying profitable day but net profit is zero or negative. */
  | "no_net_profit"
  /** No profitable day meets the qualifying minimum yet. */
  | "no_profitable_days";

export interface ConsistencyDay {
  date: IsoDate;
  netPnl: Cents;
  /** Share of period net profit (only when net profit is positive and the day is profitable). */
  shareBps: Bps | null;
}

export interface ConsistencyResult {
  status: ConsistencyStatus;
  thresholdBps: Bps;
  largestDay: Cents;
  largestDayDate: IsoDate | null;
  netProfit: Cents;
  /** Largest day ÷ net profit, in bps. Null when net profit is zero or negative. */
  percentageBps: Bps | null;
  /**
   * Additional net profit needed for the largest day to fall within the threshold,
   * assuming the largest day stays unchanged. 0 when already within.
   */
  additionalProfitNeeded: Cents;
  /** Days in the calculation period, oldest first. */
  days: ConsistencyDay[];
  periodStart: IsoDate | null;
}

export function validateConsistencyRules(rules: ConsistencyRuleSet): void {
  if (!Number.isInteger(rules.maxLargestDayBps) || rules.maxLargestDayBps <= 0 || rules.maxLargestDayBps > 10_000) {
    throw new RangeError("consistency threshold must be between 0.01% and 100%");
  }
  assertCents(rules.qualifyingDayMinimum, "qualifyingDayMinimum");
  if (rules.qualifyingDayMinimum < 0) throw new RangeError("qualifyingDayMinimum cannot be negative");
}

/** Days that count toward the rule's calculation period. */
export function consistencyPeriodDays(
  days: readonly DayRecord[],
  payouts: readonly PayoutRecord[],
  period: ConsistencyRuleSet["period"],
): { days: DayRecord[]; periodStart: IsoDate | null } {
  const sorted = [...days].sort((a, b) => compareDates(a.date, b.date));
  if (period === "all_time" || payouts.length === 0) {
    return { days: sorted, periodStart: sorted[0]?.date ?? null };
  }
  const lastPayout = [...payouts].sort((a, b) => compareDates(a.date, b.date)).at(-1)!.date;
  const inPeriod = sorted.filter((d) => d.date > lastPayout);
  return { days: inPeriod, periodStart: inPeriod[0]?.date ?? null };
}

/**
 * Consistency % = largest qualifying profitable day ÷ net profit for the period × 100.
 * Comparisons use integer cross-multiplication so the boundary is exact.
 */
export function computeConsistency(
  periodDays: readonly DayRecord[],
  rules: ConsistencyRuleSet,
  periodStart: IsoDate | null = periodDays[0]?.date ?? null,
): ConsistencyResult {
  validateConsistencyRules(rules);
  let net = 0;
  let largest = 0;
  let largestDate: IsoDate | null = null;
  for (const day of periodDays) {
    assertCents(day.netPnl, `P&L on ${day.date}`);
    net += day.netPnl;
    const qualifies = day.netPnl > 0 && day.netPnl >= rules.qualifyingDayMinimum;
    if (qualifies && day.netPnl > largest) {
      largest = day.netPnl;
      largestDate = day.date;
    }
  }

  const threshold = rules.maxLargestDayBps;
  const requiredNet = largest > 0 ? ceilDiv(largest * 10_000, threshold) : 0;
  const days: ConsistencyDay[] = periodDays.map((d) => ({
    date: d.date,
    netPnl: d.netPnl,
    shareBps: net > 0 && d.netPnl > 0 ? Math.round((d.netPnl * 10_000) / net) : null,
  }));

  const base = { thresholdBps: threshold, largestDay: largest, largestDayDate: largestDate, netProfit: net, days, periodStart };

  if (largest <= 0) {
    return { ...base, status: "no_profitable_days", percentageBps: null, additionalProfitNeeded: 0 };
  }
  if (net <= 0) {
    return { ...base, status: "no_net_profit", percentageBps: null, additionalProfitNeeded: requiredNet - net };
  }
  const percentageBps = Math.round((largest * 10_000) / net);
  const within = largest * 10_000 <= threshold * net;
  return {
    ...base,
    status: within ? "within" : "exceeds",
    percentageBps,
    additionalProfitNeeded: within ? 0 : requiredNet - net,
  };
}

/**
 * What the consistency figure would be after one more hypothetical day.
 * This illustrates the rule's maths; it is not a trading target.
 */
export function hypotheticalConsistency(
  periodDays: readonly DayRecord[],
  rules: ConsistencyRuleSet,
  hypothetical: { date: IsoDate; netPnl: Cents },
): ConsistencyResult {
  assertCents(hypothetical.netPnl, "hypothetical P&L");
  const withoutSameDate = periodDays.filter((d) => d.date !== hypothetical.date);
  return computeConsistency([...withoutSameDate, { date: hypothetical.date, netPnl: hypothetical.netPnl }], rules);
}

/**
 * An evaluation's consistency, checked when the profit target is reached: the best day
 * may be at most limit × target (e.g. 40% of $6,000 = $2,400). A bigger best day raises
 * the profit you need to pass to best day ÷ limit.
 */
export function evaluationConsistency(largestDay: Cents, netProfit: Cents, target: Cents, limitBps: number) {
  const best = Math.max(0, largestDay);
  const maxBestDay = Math.floor((target * limitBps) / 10_000);
  const effectiveTarget = Math.max(target, Math.ceil((best * 10_000) / limitBps));
  return {
    percentageBps: Math.round((best * 10_000) / target),
    maxBestDay,
    within: best <= maxBestDay,
    effectiveTarget,
    neededToPass: Math.max(0, effectiveTarget - netProfit),
  };
}
