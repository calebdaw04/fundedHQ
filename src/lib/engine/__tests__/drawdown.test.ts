import { describe, expect, it } from "vitest";
import { classifyRemaining, computeDrawdown } from "../drawdown";
import { EOD_2500, STATIC_2500, days, ledger } from "./helpers";

const today = "2026-11-20";

describe("static drawdown", () => {
  it("measures from the starting balance", () => {
    const r = computeDrawdown(ledger({ pnls: [100_000, -50_000] }), STATIC_2500, { today });
    expect(r.balance).toBe(5_050_000);
    expect(r.failureThreshold).toBe(4_750_000);
    expect(r.remainingCushion).toBe(300_000);
    expect(r.status).toBe("healthy");
    expect(r.utilizationBps).toBe(0);
    expect(r.isEstimate).toBe(false);
  });

  it("does not move the threshold when the account makes money", () => {
    const r = computeDrawdown(ledger({ pnls: [500_000] }), STATIC_2500, { today });
    expect(r.failureThreshold).toBe(4_750_000);
  });
});

describe("end-of-day trailing drawdown", () => {
  it("trails the highest end-of-day balance", () => {
    const r = computeDrawdown(ledger({ pnls: [200_000, -100_000] }), EOD_2500, { today });
    expect(r.highWaterUsed).toBe(5_200_000);
    expect(r.failureThreshold).toBe(4_950_000);
    expect(r.remainingCushion).toBe(150_000);
    expect(r.status).toBe("healthy");
  });

  it("stops trailing at the configured level", () => {
    const rules = { ...EOD_2500, trailingStopsAt: 5_010_000 };
    const r = computeDrawdown(ledger({ pnls: [300_000] }), rules, { today });
    expect(r.failureThreshold).toBe(5_010_000);
    expect(r.thresholdLocked).toBe(true);
    expect(r.remainingCushion).toBe(290_000);
    expect(r.remainingShareBps).toBeGreaterThan(10_000);
    expect(r.utilizationBps).toBe(0);
  });

  it("uses a previously recorded high for accounts added part-way", () => {
    const r = computeDrawdown(ledger({ highestRecordedBalance: 5_100_000, pnls: [0] }), EOD_2500, { today });
    expect(r.failureThreshold).toBe(4_850_000);
  });

  it("applies a same-day withdrawal after that day's P&L", () => {
    const l = ledger({ pnls: [400_000], payouts: [{ date: "2026-11-02", grossAmount: 200_000, deductedFromBalance: true }] });
    const r = computeDrawdown(l, EOD_2500, { today });
    expect(r.highWaterUsed).toBe(5_400_000);
    expect(r.balance).toBe(5_200_000);
    expect(r.failureThreshold).toBe(5_150_000);
    expect(r.remainingCushion).toBe(50_000);
  });

  it("can reset the high-water mark on withdrawal", () => {
    const l = ledger({ pnls: [400_000], payouts: [{ date: "2026-11-02", grossAmount: 200_000, deductedFromBalance: true }] });
    const r = computeDrawdown(l, { ...EOD_2500, withdrawalResetsHighWater: true }, { today });
    expect(r.failureThreshold).toBe(4_950_000);
    expect(r.remainingCushion).toBe(250_000);
  });

  it("ignores payouts already reflected in the starting balance", () => {
    const l = ledger({ pnls: [100_000], payouts: [{ date: "2026-11-02", grossAmount: 50_000, deductedFromBalance: false }] });
    expect(computeDrawdown(l, EOD_2500, { today }).balance).toBe(5_100_000);
  });
});

describe("intraday trailing drawdown", () => {
  it("is marked as an estimate when intraday highs are missing", () => {
    const r = computeDrawdown(ledger({ pnls: [100_000] }), { ...EOD_2500, method: "intraday_trailing" }, { today });
    expect(r.isEstimate).toBe(true);
    expect(r.failureThreshold).toBe(4_850_000);
    expect(r.notes.length).toBeGreaterThan(0);
  });

  it("trails the intraday high when it is provided", () => {
    const l = ledger({ days: [{ date: "2026-11-02", netPnl: 100_000, intradayHighBalance: 5_180_000 }] });
    const r = computeDrawdown(l, { ...EOD_2500, method: "intraday_trailing" }, { today });
    expect(r.isEstimate).toBe(false);
    expect(r.failureThreshold).toBe(4_930_000);
    expect(r.remainingCushion).toBe(170_000);
  });
});

describe("equity basis", () => {
  it("falls back to balance and flags an estimate without equity", () => {
    const r = computeDrawdown(ledger({ pnls: [0] }), { ...STATIC_2500, basis: "equity" }, { today });
    expect(r.measuredValue).toBe(5_000_000);
    expect(r.isEstimate).toBe(true);
  });

  it("uses equity when known", () => {
    const r = computeDrawdown(ledger({ pnls: [0], currentEquity: 4_900_000 }), { ...STATIC_2500, basis: "equity" }, { today });
    expect(r.measuredValue).toBe(4_900_000);
    expect(r.remainingCushion).toBe(150_000);
    expect(r.isEstimate).toBe(false);
  });
});

describe("warning levels", () => {
  const at = (balanceChange: number) =>
    computeDrawdown(ledger({ pnls: [balanceChange] }), STATIC_2500, { today }).status;

  it("is healthy above 50% remaining", () => expect(at(-124_999)).toBe("healthy"));
  it("is caution at exactly 50% remaining", () => expect(at(-125_000)).toBe("caution"));
  it("is caution at exactly 25% remaining", () => expect(at(-187_500)).toBe("caution"));
  it("is high risk just below 25% remaining", () => expect(at(-187_501)).toBe("high_risk"));
  it("is a potential breach at the threshold", () => expect(at(-250_000)).toBe("potential_breach"));
  it("is a potential breach below the threshold", () => expect(at(-300_000)).toBe("potential_breach"));

  it("honours custom warning levels", () => {
    const r = computeDrawdown(ledger({ pnls: [-112_500] }), STATIC_2500, {
      today,
      warningLevels: { cautionAtOrBelowBps: 6_000, highRiskBelowBps: 3_000 },
    });
    expect(r.remainingShareBps).toBe(5_500);
    expect(r.status).toBe("caution");
  });

  it("rejects inverted warning levels", () => {
    expect(() =>
      computeDrawdown(ledger(), STATIC_2500, { today, warningLevels: { cautionAtOrBelowBps: 2_000, highRiskBelowBps: 3_000 } }),
    ).toThrow();
  });

  it("classifies a zero allowance remainder as a breach", () => {
    expect(classifyRemaining(0, 100).status).toBe("potential_breach");
  });
});

describe("daily loss limit", () => {
  const rules = { ...STATIC_2500, dailyLossLimit: 100_000 };

  it("subtracts today's loss from the limit", () => {
    const l = ledger({ days: [...days([50_000]), { date: today, netPnl: -80_000 }] });
    const r = computeDrawdown(l, rules, { today });
    expect(r.daily?.remaining).toBe(20_000);
    expect(r.daily?.status).toBe("high_risk");
    expect(r.overallStatus).toBe("high_risk");
    expect(r.status).toBe("healthy");
  });

  it("keeps the full limit after a profitable day", () => {
    const l = ledger({ days: [{ date: today, netPnl: 30_000 }] });
    expect(computeDrawdown(l, rules, { today }).daily?.remaining).toBe(100_000);
  });

  it("keeps the full limit when today has no record", () => {
    expect(computeDrawdown(ledger({ pnls: [-50_000] }), rules, { today }).daily?.remaining).toBe(100_000);
  });

  it("flags a breach when the daily limit is used up", () => {
    const l = ledger({ days: [{ date: today, netPnl: -100_000 }] });
    expect(computeDrawdown(l, rules, { today }).overallStatus).toBe("potential_breach");
  });
});

describe("hard daily loss breach", () => {
  const soft = { ...STATIC_2500, dailyLossLimit: 100_000 };
  const hard = { ...soft, dailyLossHardBreach: true };
  const history = ledger({ pnls: [50_000, -100_000, 60_000] });

  it("does not breach when the daily limit is soft", () => {
    const r = computeDrawdown(history, soft, { today });
    expect(r.dailyLossBreachDate).toBeNull();
    expect(r.overallStatus).toBe("healthy");
  });

  it("breaches on the first day the loss reaches the limit", () => {
    const r = computeDrawdown(history, hard, { today });
    expect(r.dailyLossBreachDate).toBe("2026-11-03");
    expect(r.overallStatus).toBe("potential_breach");
    expect(r.status).toBe("healthy");
  });

  it("does not breach on a loss just under the limit", () => {
    const r = computeDrawdown(ledger({ pnls: [-99_999] }), hard, { today });
    expect(r.dailyLossBreachDate).toBeNull();
    expect(r.notes.some((n) => n.includes("hard breach"))).toBe(true);
  });

  it("matches Alpha Funded's example: reaching $1,500 blows the account, $1,480 does not", () => {
    const rules = { ...STATIC_2500, dailyLossLimit: 150_000, dailyLossHardBreach: true };
    expect(computeDrawdown(ledger({ pnls: [-150_000] }), rules, { today }).dailyLossBreachDate).toBe("2026-11-02");
    expect(computeDrawdown(ledger({ pnls: [-150_001] }), rules, { today }).dailyLossBreachDate).toBe("2026-11-02");
    const survived = computeDrawdown(ledger({ pnls: [-148_000] }), rules, { today });
    expect(survived.dailyLossBreachDate).toBeNull();
    expect(survived.overallStatus).not.toBe("potential_breach");
  });

  it("ignores the hard-breach flag when there is no daily limit", () => {
    const r = computeDrawdown(ledger({ pnls: [-200_000] }), { ...STATIC_2500, dailyLossHardBreach: true }, { today });
    expect(r.dailyLossBreachDate).toBeNull();
  });
});

describe("invalid and conflicting data", () => {
  it("rejects duplicate day records", () => {
    const l = ledger({ days: [{ date: "2026-11-02", netPnl: 1 }, { date: "2026-11-02", netPnl: 2 }] });
    expect(() => computeDrawdown(l, STATIC_2500, { today })).toThrow(/duplicate/);
  });

  it("rejects fractional cents", () => {
    expect(() => computeDrawdown(ledger({ pnls: [10.5] }), STATIC_2500, { today })).toThrow();
  });

  it("rejects a zero max drawdown", () => {
    expect(() => computeDrawdown(ledger(), { ...STATIC_2500, maxDrawdown: 0 }, { today })).toThrow();
  });

  it("rejects malformed dates", () => {
    expect(() => computeDrawdown(ledger({ days: [{ date: "11/02/2026", netPnl: 0 }] }), STATIC_2500, { today })).toThrow();
  });

  it("handles a negative balance and says so", () => {
    const r = computeDrawdown(ledger({ startingBalance: 100_000, pnls: [-150_000] }), { ...STATIC_2500, maxDrawdown: 100_000 }, { today });
    expect(r.balance).toBe(-50_000);
    expect(r.status).toBe("potential_breach");
    expect(r.notes.some((n) => n.includes("negative"))).toBe(true);
  });
});
