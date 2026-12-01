import { describe, expect, it } from "vitest";
import { computeConsistency, consistencyPeriodDays, hypotheticalConsistency } from "../consistency";
import type { ConsistencyRuleSet } from "../types";
import { days } from "./helpers";

const rule = (bps: number, min = 0): ConsistencyRuleSet => ({ maxLargestDayBps: bps, period: "all_time", qualifyingDayMinimum: min });

describe("computeConsistency", () => {
  it("is within when the largest day is below the threshold", () => {
    const r = computeConsistency(days([10_000, 10_000, 10_000]), rule(4_000));
    expect(r.status).toBe("within");
    expect(r.percentageBps).toBe(3_333);
    expect(r.additionalProfitNeeded).toBe(0);
  });

  it("treats exactly the threshold as within", () => {
    const r = computeConsistency(days([30_000, 70_000]), rule(7_000));
    expect(r.percentageBps).toBe(7_000);
    expect(r.status).toBe("within");
  });

  it("works out the extra profit needed when exceeding", () => {
    const r = computeConsistency(days([50_000, 50_000]), rule(3_000));
    expect(r.status).toBe("exceeds");
    expect(r.percentageBps).toBe(5_000);
    // 50,000 / 0.30 = 166,666.67 → 166,667 needed in total
    expect(r.additionalProfitNeeded).toBe(66_667);
  });

  it("meets the threshold once the extra profit is added", () => {
    // Extra profit spread over smaller days, so the largest day stays 50,000.
    const after = computeConsistency(days([50_000, 50_000, 33_334, 33_333]), rule(3_000));
    expect(after.status).toBe("within");
  });

  it("handles negative net profit", () => {
    const r = computeConsistency(days([50_000, -60_000]), rule(3_000));
    expect(r.status).toBe("no_net_profit");
    expect(r.percentageBps).toBeNull();
    expect(r.additionalProfitNeeded).toBe(176_667);
  });

  it("handles zero net profit", () => {
    const r = computeConsistency(days([50_000, -50_000]), rule(3_000));
    expect(r.status).toBe("no_net_profit");
    expect(r.netProfit).toBe(0);
  });

  it("handles no profitable days", () => {
    const r = computeConsistency(days([-100, -200]), rule(3_000));
    expect(r.status).toBe("no_profitable_days");
    expect(r.largestDayDate).toBeNull();
  });

  it("handles an empty period", () => {
    const r = computeConsistency([], rule(3_000));
    expect(r.status).toBe("no_profitable_days");
    expect(r.periodStart).toBeNull();
  });

  it("ignores days under the qualifying minimum", () => {
    const r = computeConsistency(days([4_000, 3_000, 20_000]), rule(5_000, 5_000));
    expect(r.largestDay).toBe(20_000);
    const none = computeConsistency(days([4_000, 3_000]), rule(5_000, 5_000));
    expect(none.status).toBe("no_profitable_days");
  });

  it("reports each profitable day's share", () => {
    const r = computeConsistency(days([25_000, 75_000, -0]), rule(8_000));
    expect(r.days[0]?.shareBps).toBe(2_500);
    expect(r.days[1]?.shareBps).toBe(7_500);
    expect(r.days[2]?.shareBps).toBeNull();
  });

  it("rejects thresholds outside 0–100%", () => {
    expect(() => computeConsistency([], rule(0))).toThrow();
    expect(() => computeConsistency([], rule(10_001))).toThrow();
  });
});

describe("calculation period", () => {
  it("restarts after the last payout", () => {
    const all = days([10_000, 20_000, 30_000, 40_000]);
    const { days: period, periodStart } = consistencyPeriodDays(
      all,
      [{ date: "2026-11-03", grossAmount: 1, deductedFromBalance: true }],
      "since_last_payout",
    );
    expect(period.map((d) => d.netPnl)).toEqual([30_000, 40_000]);
    expect(periodStart).toBe("2026-11-04");
  });

  it("keeps every day for all-time rules", () => {
    const all = days([10_000, 20_000]);
    expect(consistencyPeriodDays(all, [{ date: "2026-11-02", grossAmount: 1, deductedFromBalance: true }], "all_time").days).toHaveLength(2);
  });
});

describe("hypotheticalConsistency", () => {
  it("adds a hypothetical day", () => {
    const r = hypotheticalConsistency(days([50_000, 50_000]), rule(3_000), { date: "2026-11-04", netPnl: 70_000 });
    expect(r.largestDay).toBe(70_000);
    expect(r.netProfit).toBe(170_000);
  });

  it("replaces an existing day on the same date", () => {
    const r = hypotheticalConsistency(days([50_000, 50_000]), rule(3_000), { date: "2026-11-03", netPnl: 10_000 });
    expect(r.netProfit).toBe(60_000);
  });
});
