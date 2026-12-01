import type { AccountLedger, DayRecord, DrawdownRuleSet, PayoutRuleSet } from "../types";

/** Weekdays starting Monday 2026-11-02. */
export const WEEKDAYS = [
  "2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05", "2026-11-06",
  "2026-11-09", "2026-11-10", "2026-11-11", "2026-11-12", "2026-11-13",
  "2026-11-16", "2026-11-17", "2026-11-18", "2026-11-19", "2026-11-20",
];

export function days(pnls: number[], start = 0): DayRecord[] {
  return pnls.map((netPnl, i) => ({ date: WEEKDAYS[start + i]!, netPnl }));
}

export function ledger(partial: Partial<AccountLedger> & { pnls?: number[] } = {}): AccountLedger {
  const { pnls, ...rest } = partial;
  return {
    startingBalance: 5_000_000,
    days: pnls ? days(pnls) : [],
    payouts: [],
    ...rest,
  };
}

export const STATIC_2500: DrawdownRuleSet = {
  method: "static",
  maxDrawdown: 250_000,
  trailingStopsAt: null,
  dailyLossLimit: null,
  basis: "balance",
  withdrawalResetsHighWater: false,
  dailyLossHardBreach: false,
};

export const EOD_2500: DrawdownRuleSet = { ...STATIC_2500, method: "eod_trailing" };

/** Illustrative rule values for tests only — not any firm's actual rules. */
export const FULL_PAYOUT_RULES: PayoutRuleSet = {
  profitSplitBps: 9_000,
  minPayout: 50_000,
  maxPayout: 200_000,
  requiredTradingDays: 5,
  requiredWinningDays: 5,
  minWinningDayProfit: 5_000,
  payoutFrequencyDays: "none",
  consistency: { maxLargestDayBps: 3_000, period: "since_last_payout", qualifyingDayMinimum: 0 },
  safetyBuffer: 10_000,
  maxPayoutCount: "none",
  countsResetAfterPayout: true,
};
