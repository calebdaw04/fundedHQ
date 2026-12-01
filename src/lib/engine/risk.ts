import { assertCents, type Bps, type Cents } from "./money";

/**
 * Contract specifications for supported CME Group futures (tick size and
 * dollar value per tick). Source: CME Group contract specifications pages.
 * Re-verify before relying on them; exchanges can change specifications.
 */
export interface InstrumentSpec {
  symbol: InstrumentSymbol;
  name: string;
  exchange: "CME" | "CBOT" | "NYMEX" | "COMEX";
  /** Minimum price increment, as shown on the exchange spec sheet. */
  tickSize: string;
  /** Ticks per 1.0 point of price. */
  ticksPerPoint: number;
  /** Dollar value of one tick, in cents. */
  tickValue: Cents;
}

export type InstrumentSymbol =
  | "NQ" | "MNQ" | "ES" | "MES" | "YM" | "MYM" | "RTY" | "M2K" | "GC" | "MGC" | "CL" | "MCL";

export const INSTRUMENT_SOURCE = {
  url: "https://www.cmegroup.com/markets.html",
  note: "Tick sizes and values from CME Group contract specifications. Verify against the exchange before trading.",
};

export const INSTRUMENTS: Record<InstrumentSymbol, InstrumentSpec> = {
  NQ: { symbol: "NQ", name: "E-mini Nasdaq-100", exchange: "CME", tickSize: "0.25", ticksPerPoint: 4, tickValue: 500 },
  MNQ: { symbol: "MNQ", name: "Micro E-mini Nasdaq-100", exchange: "CME", tickSize: "0.25", ticksPerPoint: 4, tickValue: 50 },
  ES: { symbol: "ES", name: "E-mini S&P 500", exchange: "CME", tickSize: "0.25", ticksPerPoint: 4, tickValue: 1_250 },
  MES: { symbol: "MES", name: "Micro E-mini S&P 500", exchange: "CME", tickSize: "0.25", ticksPerPoint: 4, tickValue: 125 },
  YM: { symbol: "YM", name: "E-mini Dow ($5)", exchange: "CBOT", tickSize: "1", ticksPerPoint: 1, tickValue: 500 },
  MYM: { symbol: "MYM", name: "Micro E-mini Dow", exchange: "CBOT", tickSize: "1", ticksPerPoint: 1, tickValue: 50 },
  RTY: { symbol: "RTY", name: "E-mini Russell 2000", exchange: "CME", tickSize: "0.10", ticksPerPoint: 10, tickValue: 500 },
  M2K: { symbol: "M2K", name: "Micro E-mini Russell 2000", exchange: "CME", tickSize: "0.10", ticksPerPoint: 10, tickValue: 50 },
  GC: { symbol: "GC", name: "Gold", exchange: "COMEX", tickSize: "0.10", ticksPerPoint: 10, tickValue: 1_000 },
  MGC: { symbol: "MGC", name: "Micro Gold", exchange: "COMEX", tickSize: "0.10", ticksPerPoint: 10, tickValue: 100 },
  CL: { symbol: "CL", name: "Crude Oil", exchange: "NYMEX", tickSize: "0.01", ticksPerPoint: 100, tickValue: 1_000 },
  MCL: { symbol: "MCL", name: "Micro WTI Crude Oil", exchange: "NYMEX", tickSize: "0.01", ticksPerPoint: 100, tickValue: 100 },
};

/** Convert a stop distance in points (e.g. "12.5") to whole ticks, rounding to the nearest tick. */
export function pointsToTicks(symbol: InstrumentSymbol, points: string): number | null {
  const value = Number(points);
  if (!Number.isFinite(value) || value < 0) return null;
  return Math.round(value * INSTRUMENTS[symbol].ticksPerPoint);
}

export interface PositionRiskInput {
  symbol: InstrumentSymbol;
  contracts: number;
  stopTicks: number;
  /** Round-turn commission and fees per contract. */
  commissionPerContract: Cents;
  /** Estimated slippage per contract, in ticks. */
  slippageTicks: number;
  /** Remaining drawdown cushion, to express risk as a share of it. */
  remainingCushion?: Cents | null;
}

export interface PositionRiskResult {
  stopLoss: Cents;
  slippage: Cents;
  commissions: Cents;
  /** Estimated dollar loss if the stop fills at the assumed slippage. */
  estimatedRisk: Cents;
  shareOfCushionBps: Bps | null;
  cushionAfterLoss: Cents | null;
  notes: string[];
}

export function positionRisk(input: PositionRiskInput): PositionRiskResult {
  const spec = INSTRUMENTS[input.symbol];
  if (!spec) throw new RangeError(`unsupported instrument ${input.symbol}`);
  for (const [label, v] of [["contracts", input.contracts], ["stopTicks", input.stopTicks], ["slippageTicks", input.slippageTicks]] as const) {
    if (!Number.isInteger(v) || v < 0) throw new RangeError(`${label} must be a whole number ≥ 0`);
  }
  if (input.contracts === 0) throw new RangeError("contracts must be at least 1");
  assertCents(input.commissionPerContract, "commissionPerContract");

  const stopLoss = input.contracts * input.stopTicks * spec.tickValue;
  const slippage = input.contracts * input.slippageTicks * spec.tickValue;
  const commissions = input.contracts * input.commissionPerContract;
  const estimatedRisk = stopLoss + slippage + commissions;

  let shareOfCushionBps: Bps | null = null;
  let cushionAfterLoss: Cents | null = null;
  const cushion = input.remainingCushion ?? null;
  if (cushion !== null) {
    assertCents(cushion, "remainingCushion");
    cushionAfterLoss = cushion - estimatedRisk;
    shareOfCushionBps = cushion > 0 ? Math.round((estimatedRisk * 10_000) / cushion) : null;
  }

  return {
    stopLoss,
    slippage,
    commissions,
    estimatedRisk,
    shareOfCushionBps,
    cushionAfterLoss,
    notes: [
      "A stop order does not guarantee a maximum loss. Fast markets and gaps can fill beyond the stop.",
    ],
  };
}
