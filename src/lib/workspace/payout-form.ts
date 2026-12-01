import { parseMoneyToCents, type Cents, type PayoutRuleSet, type SplitSchedule } from "@/lib/engine";

/**
 * Payout rules as typed into the form. Every field is a string so inputs stay
 * controlled. A blank field means "unknown"; the "none" flags mean the firm has
 * no such rule. Unknown rules make payout estimates say "Unable to verify".
 */
export interface PayoutFields {
  minPayout: string;
  maxPayout: string;
  noMaxPayout: boolean;
  requiredTradingDays: string;
  requiredWinningDays: string;
  minWinningDayProfit: string;
  payoutFrequencyDays: string;
  consistencyPct: string;
  noConsistency: boolean;
  consistencyPeriod: "since_last_payout" | "all_time";
  safetyBuffer: string;
  maxPayoutCount: string;
  noMaxPayoutCount: boolean;
  countsResetAfterPayout: boolean;
}

export const EMPTY_PAYOUT_FIELDS: PayoutFields = {
  minPayout: "",
  maxPayout: "",
  noMaxPayout: false,
  requiredTradingDays: "",
  requiredWinningDays: "",
  minWinningDayProfit: "",
  payoutFrequencyDays: "",
  consistencyPct: "",
  noConsistency: false,
  consistencyPeriod: "since_last_payout",
  safetyBuffer: "",
  maxPayoutCount: "",
  noMaxPayoutCount: false,
  countsResetAfterPayout: true,
};

/** Illustrative values for the demo only. Not any firm's rules. */
export const ILLUSTRATIVE_PAYOUT_FIELDS: PayoutFields = {
  minPayout: "500",
  maxPayout: "2000",
  noMaxPayout: false,
  requiredTradingDays: "5",
  requiredWinningDays: "5",
  minWinningDayProfit: "50",
  payoutFrequencyDays: "0",
  consistencyPct: "30",
  noConsistency: false,
  consistencyPeriod: "since_last_payout",
  safetyBuffer: "100",
  maxPayoutCount: "",
  noMaxPayoutCount: true,
  countsResetAfterPayout: true,
};

const dollars = (c: Cents) => (c % 100 === 0 ? String(c / 100) : (c / 100).toFixed(2));

/** Fill the form from stored rules (for editing). */
export function fieldsFromRules(rules: PayoutRuleSet | null): PayoutFields {
  if (!rules) return { ...EMPTY_PAYOUT_FIELDS };
  const money = (v: Cents | "none" | null) => (v === null ? "" : v === "none" ? "0" : dollars(v));
  const count = (v: number | "none" | null) => (v === null ? "" : v === "none" ? "0" : String(v));
  const c = rules.consistency;
  return {
    minPayout: money(rules.minPayout),
    maxPayout: rules.maxPayout === null || rules.maxPayout === "none" ? "" : dollars(rules.maxPayout),
    noMaxPayout: rules.maxPayout === "none",
    requiredTradingDays: count(rules.requiredTradingDays),
    requiredWinningDays: count(rules.requiredWinningDays),
    minWinningDayProfit: rules.minWinningDayProfit === null ? "" : dollars(rules.minWinningDayProfit),
    payoutFrequencyDays: count(rules.payoutFrequencyDays),
    consistencyPct: c && c !== "none" ? String(c.maxLargestDayBps / 100) : "",
    noConsistency: c === "none",
    consistencyPeriod: c && c !== "none" ? c.period : "since_last_payout",
    safetyBuffer: money(rules.safetyBuffer),
    maxPayoutCount: rules.maxPayoutCount === null || rules.maxPayoutCount === "none" ? "" : String(rules.maxPayoutCount),
    noMaxPayoutCount: rules.maxPayoutCount === "none",
    countsResetAfterPayout: rules.countsResetAfterPayout,
  };
}

type Result = { ok: true; rules: PayoutRuleSet } | { ok: false; error: string };

/** Turn the form back into rules. Blank → unknown; 0 → no requirement. */
export function rulesFromFields(f: PayoutFields, split: SplitSchedule | null): Result {
  const fail = (error: string): Result => ({ ok: false, error });

  const money = (label: string, v: string): Cents | null | Error => {
    if (v.trim() === "") return null;
    const c = parseMoneyToCents(v);
    return c === null || c < 0 ? new Error(`${label} must be a dollar amount of 0 or more.`) : c;
  };
  const whole = (label: string, v: string): number | null | Error => {
    if (v.trim() === "") return null;
    const n = Number(v);
    return Number.isInteger(n) && n >= 0 && n <= 1000 ? n : new Error(`${label} must be a whole number of 0 or more.`);
  };

  const minPayout = money("Minimum payout", f.minPayout);
  const maxPayout = f.noMaxPayout ? "none" : money("Maximum payout", f.maxPayout);
  const tradingDays = whole("Trading days", f.requiredTradingDays);
  const winningDays = whole("Winning days", f.requiredWinningDays);
  const winMin = money("Winning-day minimum", f.minWinningDayProfit);
  const frequency = whole("Days between payouts", f.payoutFrequencyDays);
  const buffer = money("Safety buffer", f.safetyBuffer);
  const maxCount = f.noMaxPayoutCount ? "none" : whole("Maximum payouts", f.maxPayoutCount);
  for (const v of [minPayout, maxPayout, tradingDays, winningDays, winMin, frequency, buffer, maxCount]) {
    if (v instanceof Error) return fail(v.message);
  }
  if (typeof minPayout === "number" && typeof maxPayout === "number" && maxPayout < minPayout) {
    return fail("Maximum payout can’t be below the minimum payout.");
  }

  let consistency: PayoutRuleSet["consistency"] = null;
  if (f.noConsistency) consistency = "none";
  else if (f.consistencyPct.trim() !== "") {
    const bps = Math.round(Number(f.consistencyPct) * 100);
    if (!Number.isInteger(bps) || bps <= 0 || bps > 10_000) return fail("Consistency limit must be between 0.01% and 100%.");
    consistency = { maxLargestDayBps: bps, period: f.consistencyPeriod, qualifyingDayMinimum: 0 };
  }

  // 0 means "no requirement" for amounts and day counts.
  const req = (v: number | null): number | "none" | null => (v === 0 ? "none" : v);
  return {
    ok: true,
    rules: {
      profitSplitBps: split?.kind === "flat" ? split.bps : null,
      splitSchedule: split,
      minPayout: req(minPayout as Cents | null),
      maxPayout: maxPayout as Cents | "none" | null,
      requiredTradingDays: req(tradingDays as number | null),
      requiredWinningDays: req(winningDays as number | null),
      // Blank stays unknown: estimates then can't count winning days, and say so.
      minWinningDayProfit: winMin as Cents | null,
      payoutFrequencyDays: req(frequency as number | null),
      consistency,
      safetyBuffer: req(buffer as Cents | null),
      maxPayoutCount: maxCount as number | "none" | null,
      countsResetAfterPayout: f.countsResetAfterPayout,
    },
  };
}
