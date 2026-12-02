import type { Bps, Cents } from "./money";
import type { IsoDate } from "./dates";
import type { SplitSchedule } from "./split";

/**
 * A rule value that may not be known yet.
 *  - a concrete value: the rule applies with that value
 *  - "none": the firm confirmed there is no such rule
 *  - null: unknown / not yet verified → calculations depending on it are unverifiable
 */
export type Requirement<T> = T | "none" | null;

export type DrawdownMethod = "static" | "eod_trailing" | "intraday_trailing";
export type ThresholdBasis = "balance" | "equity";

export interface DrawdownRuleSet {
  method: DrawdownMethod;
  /** Size of the loss allowance, e.g. 250_000 for $2,500. Must be > 0. */
  maxDrawdown: Cents;
  /** Trailing thresholds never rise above this account value (e.g. starting balance + $100). */
  trailingStopsAt: Cents | null;
  /** Daily loss limit for the current trading day, or null when there is none. */
  dailyLossLimit: Cents | null;
  /** Whether the threshold is measured against balance or equity. */
  basis: ThresholdBasis;
  /** Some firms trail from the new, lower balance after a withdrawal. */
  withdrawalResetsHighWater: boolean;
  /**
   * True when reaching the daily loss limit fails the account outright (a "hard"
   * breach). False when it only stops trading for the rest of the day.
   */
  dailyLossHardBreach: boolean;
}

export interface WarningLevels {
  /** Remaining allowance at or below this share (bps) is "caution". Default 5000 (50%). */
  cautionAtOrBelowBps: Bps;
  /** Remaining allowance below this share (bps) is "high risk". Default 2500 (25%). */
  highRiskBelowBps: Bps;
}

export const DEFAULT_WARNING_LEVELS: WarningLevels = {
  cautionAtOrBelowBps: 5_000,
  highRiskBelowBps: 2_500,
};

export type RiskStatus = "healthy" | "caution" | "high_risk" | "potential_breach";

export type DataSource = "manual" | "csv_import" | "integration" | "demo";

export interface DayRecord {
  date: IsoDate;
  /** Net P&L for the trading day, after fees. */
  netPnl: Cents;
  trades?: number | null;
  winningTrades?: number | null;
  /** Highest intraday balance, when the data source provides it. */
  intradayHighBalance?: Cents | null;
  /** Highest intraday equity, when the data source provides it. */
  intradayHighEquity?: Cents | null;
  source?: DataSource;
}

export interface PayoutRecord {
  id?: string;
  date: IsoDate;
  /** Amount withdrawn from the account. */
  grossAmount: Cents;
  /** Cash the trader actually received after split and fees, when known. */
  netReceived?: Cents | null;
  /** False for payouts already reflected in an entered starting balance. */
  deductedFromBalance: boolean;
}

export interface AccountLedger {
  startingBalance: Cents;
  /** A previously recorded high, for accounts added part-way through their life. */
  highestRecordedBalance?: Cents | null;
  days: readonly DayRecord[];
  payouts: readonly PayoutRecord[];
  /** Latest known equity (balance + open P&L), when available. */
  currentEquity?: Cents | null;
}

export interface ConsistencyRuleSet {
  /** Largest qualifying day may be at most this share of net profit, e.g. 3000 = 30%. */
  maxLargestDayBps: Bps;
  /** Which days count toward the calculation. */
  period: "since_last_payout" | "all_time";
  /** Profitable days below this amount do not count as the "largest day". 0 = any. */
  qualifyingDayMinimum: Cents;
  /**
   * What the largest day is compared with. "period_profit" (the default): net profit
   * for the period. "profit_target": the evaluation's profit target (Topstep, FundedNext),
   * where going over raises the target instead of failing.
   */
  basis?: "period_profit" | "profit_target";
}

export interface PayoutRuleSet {
  /** Trader's share of a withdrawal, e.g. 9000 = 90%. Used when there is no splitSchedule. */
  profitSplitBps: Bps | null;
  /** Tiered or conditional split (by payout number, or a first-amount allowance). Overrides profitSplitBps. */
  splitSchedule?: SplitSchedule | null;
  minPayout: Requirement<Cents>;
  maxPayout: Requirement<Cents>;
  requiredTradingDays: Requirement<number>;
  requiredWinningDays: Requirement<number>;
  /** Minimum net P&L for a day to count as a winning day (needed with requiredWinningDays). */
  minWinningDayProfit: Cents | null;
  /** Minimum calendar days between payouts. */
  payoutFrequencyDays: Requirement<number>;
  consistency: Requirement<ConsistencyRuleSet>;
  /** Profit above the starting balance that must remain after a withdrawal. */
  safetyBuffer: Requirement<Cents>;
  /** Maximum number of payouts allowed on this account. */
  maxPayoutCount: Requirement<number>;
  /** Trading and winning day counts restart after each payout. */
  countsResetAfterPayout: boolean;
}
