import { assertCents, type Bps, type Cents } from "./money";
import { assertIsoDate, compareDates, type IsoDate } from "./dates";
import {
  DEFAULT_WARNING_LEVELS,
  type AccountLedger,
  type DayRecord,
  type DrawdownRuleSet,
  type PayoutRecord,
  type RiskStatus,
  type WarningLevels,
} from "./types";

export interface LedgerState {
  balance: Cents;
  /** Highest end-of-day balance, including any previously recorded high. */
  highestEodBalance: Cents;
  /** Highest intraday value seen for the threshold basis (falls back to EOD). */
  highestIntraday: Cents;
  /** True when one or more days lacked intraday highs. */
  missingIntradayData: boolean;
  /** End-of-day high-water mark used for trailing, after any withdrawal resets. */
  trailingHighWater: Cents;
  /** Intraday high-water mark used for trailing, after any withdrawal resets. */
  trailingIntradayHighWater: Cents;
  sortedDays: DayRecord[];
  sortedPayouts: PayoutRecord[];
}

export interface DrawdownResult {
  method: DrawdownRuleSet["method"];
  balance: Cents;
  /** Value compared against the threshold (balance, or equity when basis is equity and known). */
  measuredValue: Cents;
  highestRecordedBalance: Cents;
  highWaterUsed: Cents;
  /** Account fails at or below this value. */
  failureThreshold: Cents;
  /** True once a trailing threshold has reached its stop level. */
  thresholdLocked: boolean;
  /** Distance between measured value and threshold. ≤ 0 means a potential breach. */
  remainingCushion: Cents;
  /** Remaining cushion as a share of the max drawdown (may exceed 100% once locked). */
  remainingShareBps: Bps;
  /** Share of the allowance used, clamped to 0–100%. */
  utilizationBps: Bps;
  status: RiskStatus;
  daily: DailyLossResult | null;
  /**
   * First logged day whose loss reached the daily limit, when the limit is a hard
   * breach. Based on end-of-day P&L, so an intraday breach may have come earlier.
   */
  dailyLossBreachDate: IsoDate | null;
  /** Worst of the drawdown and daily-loss status. */
  overallStatus: RiskStatus;
  /** True when the result depends on data that is not available (e.g. intraday highs). */
  isEstimate: boolean;
  notes: string[];
}

export interface DailyLossResult {
  date: IsoDate;
  limit: Cents;
  todayPnl: Cents;
  remaining: Cents;
  remainingShareBps: Bps;
  status: RiskStatus;
}

const STATUS_ORDER: RiskStatus[] = ["healthy", "caution", "high_risk", "potential_breach"];

export function worseStatus(a: RiskStatus, b: RiskStatus): RiskStatus {
  return STATUS_ORDER.indexOf(a) >= STATUS_ORDER.indexOf(b) ? a : b;
}

export function validateDrawdownRules(rules: DrawdownRuleSet): void {
  assertCents(rules.maxDrawdown, "maxDrawdown");
  if (rules.maxDrawdown <= 0) throw new RangeError("maxDrawdown must be greater than zero");
  if (rules.trailingStopsAt !== null) assertCents(rules.trailingStopsAt, "trailingStopsAt");
  if (rules.dailyLossLimit !== null) {
    assertCents(rules.dailyLossLimit, "dailyLossLimit");
    if (rules.dailyLossLimit <= 0) throw new RangeError("dailyLossLimit must be greater than zero");
  }
}

export function validateWarningLevels(levels: WarningLevels): void {
  const { cautionAtOrBelowBps: caution, highRiskBelowBps: high } = levels;
  if (!Number.isInteger(caution) || !Number.isInteger(high)) throw new RangeError("warning levels must be integers");
  if (high <= 0 || caution > 10_000 || high > caution) {
    throw new RangeError("warning levels must satisfy 0 < high risk ≤ caution ≤ 100%");
  }
}

/** Classify a remaining share of an allowance. */
export function classifyRemaining(
  remaining: Cents,
  allowance: Cents,
  levels: WarningLevels = DEFAULT_WARNING_LEVELS,
): { shareBps: Bps; status: RiskStatus } {
  const shareBps = Math.floor((remaining * 10_000) / allowance);
  if (remaining <= 0) return { shareBps, status: "potential_breach" };
  if (remaining * 10_000 < levels.highRiskBelowBps * allowance) return { shareBps, status: "high_risk" };
  if (remaining * 10_000 <= levels.cautionAtOrBelowBps * allowance) return { shareBps, status: "caution" };
  return { shareBps, status: "healthy" };
}

/**
 * Replay the account chronologically: each day's P&L, then any withdrawals
 * dated that day.
 */
export function replayLedger(ledger: AccountLedger, rules?: Pick<DrawdownRuleSet, "basis" | "withdrawalResetsHighWater">): LedgerState {
  assertCents(ledger.startingBalance, "startingBalance");
  const sortedDays = [...ledger.days].sort((a, b) => compareDates(a.date, b.date));
  const sortedPayouts = [...ledger.payouts].sort((a, b) => compareDates(a.date, b.date));
  const seen = new Set<string>();
  for (const day of sortedDays) {
    assertIsoDate(day.date);
    assertCents(day.netPnl, `P&L on ${day.date}`);
    if (seen.has(day.date)) throw new RangeError(`duplicate day record for ${day.date}`);
    seen.add(day.date);
  }
  for (const payout of sortedPayouts) {
    assertIsoDate(payout.date);
    assertCents(payout.grossAmount, `payout on ${payout.date}`);
    if (payout.grossAmount < 0) throw new RangeError("payout amounts must be positive");
  }

  const prior = ledger.highestRecordedBalance ?? null;
  let balance = ledger.startingBalance;
  let highestEod = Math.max(balance, prior ?? balance);
  let highestIntraday = highestEod;
  let trailingHigh = highestEod;
  let trailingIntraday = highestEod;
  let missingIntraday = false;

  let p = 0;
  const applyPayoutsUpTo = (date: IsoDate | null) => {
    while (p < sortedPayouts.length) {
      const payout = sortedPayouts[p]!;
      if (date !== null && payout.date > date) break;
      if (payout.deductedFromBalance) {
        balance -= payout.grossAmount;
        if (rules?.withdrawalResetsHighWater) {
          trailingHigh = balance;
          trailingIntraday = balance;
        }
      }
      p += 1;
    }
  };

  for (const day of sortedDays) {
    // Withdrawals dated before this day come first.
    while (p < sortedPayouts.length && sortedPayouts[p]!.date < day.date) applyPayoutsUpTo(sortedPayouts[p]!.date);
    balance += day.netPnl;
    const intradayHigh = rules?.basis === "equity" ? day.intradayHighEquity : day.intradayHighBalance;
    if (intradayHigh === null || intradayHigh === undefined) missingIntraday = true;
    else assertCents(intradayHigh, `intraday high on ${day.date}`);
    const dayHigh = Math.max(balance, intradayHigh ?? balance);
    highestEod = Math.max(highestEod, balance);
    highestIntraday = Math.max(highestIntraday, dayHigh);
    trailingHigh = Math.max(trailingHigh, balance);
    trailingIntraday = Math.max(trailingIntraday, dayHigh);
    applyPayoutsUpTo(day.date);
  }
  applyPayoutsUpTo(null);

  return {
    balance,
    highestEodBalance: highestEod,
    highestIntraday,
    missingIntradayData: missingIntraday,
    trailingHighWater: trailingHigh,
    trailingIntradayHighWater: trailingIntraday,
    sortedDays,
    sortedPayouts,
  };
}

export interface DrawdownOptions {
  /** The current trading day, used for the daily loss limit. */
  today: IsoDate;
  warningLevels?: WarningLevels;
}

export function computeDrawdown(
  ledger: AccountLedger,
  rules: DrawdownRuleSet,
  options: DrawdownOptions,
): DrawdownResult {
  validateDrawdownRules(rules);
  const levels = options.warningLevels ?? DEFAULT_WARNING_LEVELS;
  validateWarningLevels(levels);
  assertIsoDate(options.today, "today");

  const state = replayLedger(ledger, rules);
  const notes: string[] = [];
  let isEstimate = false;

  let highWater: Cents;
  let threshold: Cents;
  let locked = false;
  if (rules.method === "static") {
    highWater = state.highestEodBalance;
    threshold = ledger.startingBalance - rules.maxDrawdown;
  } else {
    highWater = rules.method === "intraday_trailing" ? state.trailingIntradayHighWater : state.trailingHighWater;
    threshold = highWater - rules.maxDrawdown;
    if (rules.trailingStopsAt !== null && threshold >= rules.trailingStopsAt) {
      threshold = rules.trailingStopsAt;
      locked = true;
    }
    if (rules.method === "intraday_trailing" && state.missingIntradayData) {
      isEstimate = true;
      notes.push(
        "Intraday highs are missing for some days, so the trailing threshold uses end-of-day balances. The real threshold may be higher.",
      );
    }
  }

  let measured = state.balance;
  if (rules.basis === "equity") {
    if (ledger.currentEquity === null || ledger.currentEquity === undefined) {
      isEstimate = true;
      notes.push("Equity is not available, so balance is used. Open positions could put the account closer to its threshold.");
    } else {
      measured = assertCents(ledger.currentEquity, "currentEquity");
    }
  }

  const remaining = measured - threshold;
  const { shareBps, status } = classifyRemaining(remaining, rules.maxDrawdown, levels);
  const utilizationBps = Math.min(10_000, Math.max(0, 10_000 - shareBps));

  let daily: DailyLossResult | null = null;
  if (rules.dailyLossLimit !== null) {
    const todayPnl = state.sortedDays.filter((d) => d.date === options.today).reduce((s, d) => s + d.netPnl, 0);
    const dailyRemaining = rules.dailyLossLimit + Math.min(0, todayPnl);
    const dailyClass = classifyRemaining(dailyRemaining, rules.dailyLossLimit, levels);
    daily = {
      date: options.today,
      limit: rules.dailyLossLimit,
      todayPnl,
      remaining: dailyRemaining,
      remainingShareBps: dailyClass.shareBps,
      status: dailyClass.status,
    };
    if (rules.basis === "equity" && (ledger.currentEquity === null || ledger.currentEquity === undefined)) {
      notes.push("Daily loss uses recorded P&L only; open-position losses are not included.");
    }
  }

  let dailyLossBreachDate: IsoDate | null = null;
  if (rules.dailyLossHardBreach && rules.dailyLossLimit !== null) {
    const limit = rules.dailyLossLimit;
    dailyLossBreachDate = state.sortedDays.find((d) => d.netPnl <= -limit)?.date ?? null;
    if (dailyLossBreachDate) {
      notes.push(
        `The daily loss limit was reached on ${dailyLossBreachDate}, which this account treats as a hard breach. This uses logged end-of-day P&L; an intraday loss could have breached earlier.`,
      );
    } else if (ledger.days.some((d) => d.intradayHighBalance == null)) {
      notes.push("Daily loss is a hard breach on this account. Only logged end-of-day P&L is checked, so intraday breaches can be missed.");
    }
  }

  if (state.balance < 0) notes.push("The recorded balance is negative. Check the account's starting balance and history.");

  return {
    method: rules.method,
    balance: state.balance,
    measuredValue: measured,
    highestRecordedBalance: state.highestEodBalance,
    highWaterUsed: highWater,
    failureThreshold: threshold,
    thresholdLocked: locked,
    remainingCushion: remaining,
    remainingShareBps: shareBps,
    utilizationBps,
    status,
    daily,
    dailyLossBreachDate,
    overallStatus: dailyLossBreachDate ? "potential_breach" : daily ? worseStatus(status, daily.status) : status,
    isEstimate,
    notes,
  };
}
