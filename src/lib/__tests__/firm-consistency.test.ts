import { describe, expect, it } from "vitest";
import { FIRM_CONSISTENCY, consistencyForFirm, guessConsistencyPlan, limitFor, publishedFundedConsistency } from "@/lib/firm-consistency";

describe("published firm consistency rules", () => {
  it("covers every firm with a source link and a check date", () => {
    for (const f of FIRM_CONSISTENCY) {
      expect(f.checkedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      for (const p of f.plans) expect(p.source.url).toMatch(/^https:\/\//);
    }
  });

  it("Apex has no evaluation rule and 50% on Performance Accounts", () => {
    const apex = consistencyForFirm("apex trader funding")!;
    const plan = guessConsistencyPlan(apex, "50K")!;
    expect(plan.evaluation).toEqual({ kind: "none" });
    expect(plan.funded).toMatchObject({ kind: "limit", bps: 5_000 });
  });

  it("picks the plan from the account's plan name", () => {
    const tradeify = consistencyForFirm("Tradeify")!;
    expect(guessConsistencyPlan(tradeify, "Select 50K")!.plan).toBe("Select");
    expect(guessConsistencyPlan(tradeify, "50K")).toBeNull();
    const mffu = consistencyForFirm("My Funded Futures")!;
    expect(guessConsistencyPlan(mffu, "Rapid EOD 50K")!.evaluation).toMatchObject({ bps: 3_000 });
    expect(guessConsistencyPlan(mffu, "Rapid Intraday 50K")!.evaluation).toMatchObject({ bps: 5_000 });
  });

  it("Topstep's Combine is measured against the profit target", () => {
    const topstep = consistencyForFirm("Topstep")!;
    expect(guessConsistencyPlan(topstep, "50K Combine")!.evaluation).toEqual({ kind: "limit", bps: 5_500, basis: "profit_target" });
  });

  it("uses the limit for the current payout number", () => {
    const lightning = guessConsistencyPlan(consistencyForFirm("Tradeify")!, "Lightning 50K")!;
    expect(limitFor(lightning.funded, 1)).toMatchObject({ bps: 2_000 });
    expect(limitFor(lightning.funded, 2)).toMatchObject({ bps: 2_500 });
    expect(limitFor(lightning.funded, 7)).toMatchObject({ bps: 3_000 });
  });

  it("converts to the engine's shape for funded accounts", () => {
    expect(publishedFundedConsistency("Apex Trader Funding", "50K")).toEqual({ maxLargestDayBps: 5_000, period: "since_last_payout", qualifyingDayMinimum: 0 });
    expect(publishedFundedConsistency("Lucid Trading", "LucidFlex 50K")).toBe("none");
    expect(publishedFundedConsistency("Take Profit Trader", "PRO 25K")).toBeNull();
    expect(publishedFundedConsistency("Unknown Firm", "50K")).toBeNull();
  });
});
