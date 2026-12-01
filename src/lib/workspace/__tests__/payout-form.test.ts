import { describe, expect, it } from "vitest";
import { EMPTY_PAYOUT_FIELDS, ILLUSTRATIVE_PAYOUT_FIELDS, fieldsFromRules, rulesFromFields } from "../payout-form";
import { evaluatePayout } from "../../engine/payout";

const split = { kind: "flat" as const, bps: 9_000 };

describe("payout rules form", () => {
  it("treats blank fields as unknown", () => {
    const r = rulesFromFields(EMPTY_PAYOUT_FIELDS, split);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.rules.minPayout).toBeNull();
    expect(r.rules.consistency).toBeNull();
    expect(r.rules.profitSplitBps).toBe(9_000);
  });

  it("treats 0 as no requirement and the checkboxes as none", () => {
    const r = rulesFromFields({ ...EMPTY_PAYOUT_FIELDS, minPayout: "0", requiredTradingDays: "0", safetyBuffer: "0", noMaxPayout: true, noConsistency: true, noMaxPayoutCount: true }, split);
    if (!r.ok) throw new Error(r.error);
    expect(r.rules.minPayout).toBe("none");
    expect(r.rules.requiredTradingDays).toBe("none");
    expect(r.rules.safetyBuffer).toBe("none");
    expect(r.rules.maxPayout).toBe("none");
    expect(r.rules.consistency).toBe("none");
    expect(r.rules.maxPayoutCount).toBe("none");
  });

  it("converts dollars to cents and percent to basis points", () => {
    const r = rulesFromFields(ILLUSTRATIVE_PAYOUT_FIELDS, split);
    if (!r.ok) throw new Error(r.error);
    expect(r.rules.minPayout).toBe(50_000);
    expect(r.rules.maxPayout).toBe(200_000);
    expect(r.rules.minWinningDayProfit).toBe(5_000);
    expect(r.rules.consistency).toEqual({ maxLargestDayBps: 3_000, period: "since_last_payout", qualifyingDayMinimum: 0 });
  });

  it("round-trips through the form for editing", () => {
    const first = rulesFromFields(ILLUSTRATIVE_PAYOUT_FIELDS, split);
    if (!first.ok) throw new Error(first.error);
    const again = rulesFromFields(fieldsFromRules(first.rules), split);
    if (!again.ok) throw new Error(again.error);
    expect(again.rules).toEqual(first.rules);
    expect(fieldsFromRules(null)).toEqual(EMPTY_PAYOUT_FIELDS);
  });

  it("keeps a tiered split schedule", () => {
    const tiered = { kind: "by_payout_number" as const, tiers: [{ fromPayout: 1, bps: 7_000 }, { fromPayout: 3, bps: 9_000 }] };
    const r = rulesFromFields(EMPTY_PAYOUT_FIELDS, tiered);
    if (!r.ok) throw new Error(r.error);
    expect(r.rules.splitSchedule).toEqual(tiered);
    expect(r.rules.profitSplitBps).toBeNull();
  });

  it("rejects bad input with a clear message", () => {
    expect(rulesFromFields({ ...EMPTY_PAYOUT_FIELDS, minPayout: "abc" }, split)).toEqual({ ok: false, error: "Minimum payout must be a dollar amount of 0 or more." });
    expect(rulesFromFields({ ...EMPTY_PAYOUT_FIELDS, requiredTradingDays: "2.5" }, split).ok).toBe(false);
    expect(rulesFromFields({ ...EMPTY_PAYOUT_FIELDS, consistencyPct: "150" }, split).ok).toBe(false);
    expect(rulesFromFields({ ...EMPTY_PAYOUT_FIELDS, minPayout: "500", maxPayout: "100" }, split)).toEqual({ ok: false, error: "Maximum payout can’t be below the minimum payout." });
  });

  it("produces rules the payout engine can verify when complete", () => {
    const r = rulesFromFields(ILLUSTRATIVE_PAYOUT_FIELDS, split);
    if (!r.ok) throw new Error(r.error);
    const e = evaluatePayout({
      ledger: { startingBalance: 5_000_000, days: [], payouts: [] },
      drawdownRules: { method: "static", maxDrawdown: 200_000, trailingStopsAt: null, dailyLossLimit: null, basis: "balance", withdrawalResetsHighWater: false, dailyLossHardBreach: false },
      payoutRules: r.rules,
      today: "2026-12-01",
    });
    expect(e.missing).toEqual([]);
    const partial = rulesFromFields({ ...ILLUSTRATIVE_PAYOUT_FIELDS, safetyBuffer: "" }, split);
    if (!partial.ok) throw new Error(partial.error);
    const e2 = evaluatePayout({
      ledger: { startingBalance: 5_000_000, days: [], payouts: [] },
      drawdownRules: { method: "static", maxDrawdown: 200_000, trailingStopsAt: null, dailyLossLimit: null, basis: "balance", withdrawalResetsHighWater: false, dailyLossHardBreach: false },
      payoutRules: partial.rules,
      today: "2026-12-01",
    });
    expect(e2.status).toBe("unable_to_verify");
    expect(e2.missing).toEqual(["Safety buffer"]);
  });
});
