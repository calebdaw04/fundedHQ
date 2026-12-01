import { describe, expect, it } from "vitest";
import { cashReceivedFromPayouts, describeSplit, splitForPayout, splitScheduleOf, type SplitSchedule } from "../split";
import { evaluatePayout, simulateWithdrawal } from "../payout";
import { EOD_2500, FULL_PAYOUT_RULES, ledger } from "./helpers";

const none = { count: 0, grossTotal: 0 };
const tiered: SplitSchedule = {
  kind: "by_payout_number",
  tiers: [
    { fromPayout: 1, bps: 7_000 },
    { fromPayout: 3, bps: 8_000 },
    { fromPayout: 5, bps: 9_000 },
  ],
};
const firstTenK: SplitSchedule = { kind: "first_amount_then", firstAmount: 1_000_000, firstBps: 10_000, thenBps: 9_000 };

describe("profit split schedules", () => {
  it("applies a flat split", () => {
    expect(splitForPayout({ kind: "flat", bps: 9_000 }, none, 250_000).traderShare).toBe(225_000);
  });

  it("applies a split by payout number", () => {
    expect(splitForPayout(tiered, { count: 0, grossTotal: 0 }, 100_000).traderShare).toBe(70_000);
    expect(splitForPayout(tiered, { count: 1, grossTotal: 0 }, 100_000).traderShare).toBe(70_000);
    expect(splitForPayout(tiered, { count: 2, grossTotal: 0 }, 100_000).traderShare).toBe(80_000);
    expect(splitForPayout(tiered, { count: 4, grossTotal: 0 }, 100_000).traderShare).toBe(90_000);
    expect(splitForPayout(tiered, { count: 9, grossTotal: 0 }, 100_000).description).toBe("90% (payout 10)");
  });

  it("applies 100% within a first-amount allowance, then the lower split", () => {
    expect(splitForPayout(firstTenK, { count: 0, grossTotal: 0 }, 500_000).traderShare).toBe(500_000);
    // $8,000 already taken: $2,000 more at 100%, the other $3,000 at 90%.
    const r = splitForPayout(firstTenK, { count: 2, grossTotal: 800_000 }, 500_000);
    expect(r.traderShare).toBe(200_000 + 270_000);
    expect(r.description).toBe("100% on $2,000, 90% on the rest");
    expect(splitForPayout(firstTenK, { count: 3, grossTotal: 1_200_000 }, 100_000).traderShare).toBe(90_000);
  });

  it("describes schedules in plain words", () => {
    expect(describeSplit({ kind: "flat", bps: 8_000 })).toBe("80%");
    expect(describeSplit(tiered)).toBe("70% (payouts 1–2), 80% (payouts 3–4), 90% (payout 5+)");
    expect(describeSplit(firstTenK)).toBe("100% of first $10,000, then 90%");
  });

  it("rejects invalid schedules", () => {
    expect(() => splitForPayout({ kind: "flat", bps: 10_001 }, none, 1)).toThrow();
    expect(() => splitForPayout({ kind: "by_payout_number", tiers: [{ fromPayout: 2, bps: 9_000 }] }, none, 1)).toThrow();
    expect(() => splitForPayout({ kind: "first_amount_then", firstAmount: 0, firstBps: 10_000, thenBps: 9_000 }, none, 1)).toThrow();
  });

  it("totals cash received, using recorded net amounts first", () => {
    const payouts = [
      { date: "2026-11-02", grossAmount: 100_000, deductedFromBalance: true },
      { date: "2026-11-09", grossAmount: 100_000, netReceived: 65_000, deductedFromBalance: true },
      { date: "2026-11-16", grossAmount: 100_000, deductedFromBalance: true },
    ];
    // Payout 1 at 70%, payout 2 recorded as $650, payout 3 at 80%.
    expect(cashReceivedFromPayouts(payouts, tiered)).toBe(70_000 + 65_000 + 80_000);
    expect(cashReceivedFromPayouts(payouts, null)).toBeNull();
    expect(cashReceivedFromPayouts([], null)).toBe(0);
  });

  it("prefers an explicit schedule over the flat split", () => {
    expect(splitScheduleOf({ ...FULL_PAYOUT_RULES, splitSchedule: tiered })).toEqual(tiered);
    expect(splitScheduleOf(FULL_PAYOUT_RULES)).toEqual({ kind: "flat", bps: 9_000 });
    expect(splitScheduleOf({ ...FULL_PAYOUT_RULES, profitSplitBps: null })).toBeNull();
  });
});

describe("splits in payout estimates", () => {
  const ctx = {
    ledger: ledger({ pnls: [30_000, 30_000, 30_000, 30_000, 30_000, 30_000] }),
    drawdownRules: { ...EOD_2500, trailingStopsAt: 5_010_000 },
    today: "2026-11-10",
  };

  it("uses the tier for the next payout", () => {
    const r = evaluatePayout({ ...ctx, payoutRules: { ...FULL_PAYOUT_RULES, splitSchedule: tiered } });
    expect(r.maxWithdrawableNow).toBe(170_000);
    expect(r.estimatedTraderShare).toBe(119_000);
    expect(r.profitSplit?.description).toBe("70% (payout 1)");
  });

  it("uses the first-amount allowance in withdrawal scenarios", () => {
    const s = simulateWithdrawal({ ...ctx, payoutRules: { ...FULL_PAYOUT_RULES, splitSchedule: firstTenK } }, 100_000);
    expect(s.traderShare).toBe(100_000);
  });

  it("is unable to verify when the split is unknown", () => {
    const r = evaluatePayout({ ...ctx, payoutRules: { ...FULL_PAYOUT_RULES, profitSplitBps: null } });
    expect(r.missing).toContain("Profit split");
    expect(r.estimatedTraderShare).toBeNull();
  });
});
