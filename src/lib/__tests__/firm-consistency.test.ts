import { describe, expect, it } from "vitest";
import { FIRM_CONSISTENCY, consistencyChoices, consistencyForFirm, effectiveConsistency, guessConsistencyPlan, limitFor, publishedFundedConsistency } from "@/lib/firm-consistency";
import { parseEvaluationConsistency } from "@/lib/data/mappers";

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

  it("offers Tradeify Select's 40% and 50% add-on as choices", () => {
    const select = guessConsistencyPlan(consistencyForFirm("Tradeify")!, "Select 50K")!;
    const choices = consistencyChoices(select, "evaluation")!;
    expect(choices.map((c) => (c.value === "none" ? "none" : c.value.maxLargestDayBps))).toEqual([4_000, 5_000]);
    expect(choices[1]!.label).toMatch(/add-on/);
    expect(consistencyChoices(select, "funded")).toEqual([{ id: "none", label: "No consistency rule", value: "none" }]);
    const flex = guessConsistencyPlan(consistencyForFirm("Lucid Trading")!, "LucidFlex 50K")!;
    expect(consistencyChoices(flex, "evaluation")!.length).toBe(1);
  });

  it("says Apex evaluations have no rule and keeps Topstep's profit-target basis", () => {
    const apex = guessConsistencyPlan(consistencyForFirm("Apex Trader Funding")!, "EOD 50K")!;
    expect(consistencyChoices(apex, "evaluation")).toEqual([{ id: "none", label: "No consistency rule", value: "none" }]);
    const topstep = guessConsistencyPlan(consistencyForFirm("Topstep")!, "Trading Combine 50K")!;
    expect(consistencyChoices(topstep, "evaluation")![0]!.value).toEqual({ maxLargestDayBps: 5_500, period: "all_time", qualifyingDayMinimum: 0, basis: "profit_target" });
  });

  it("uses the account's saved rule before the firm's published one", () => {
    const base = { firm: "Lucid Trading", plan: "LucidFlex 50K", type: "evaluation" as const, payoutRules: null, ledger: { payouts: [] } };
    expect(effectiveConsistency(base)).toEqual({ kind: "limit", bps: 4_000, from: "firm" });
    expect(effectiveConsistency({ ...base, evaluationConsistency: { maxLargestDayBps: 5_000 } })).toEqual({ kind: "limit", bps: 5_000, from: "account" });
    expect(effectiveConsistency({ ...base, firm: "Apex Trader Funding", plan: "EOD 50K" })).toEqual({ kind: "none", from: "firm" });
    expect(effectiveConsistency({ ...base, firm: "Some Other Firm" })).toEqual({ kind: "unknown" });
  });

  it("reads stored evaluation consistency safely", () => {
    expect(parseEvaluationConsistency(null)).toBeNull();
    expect(parseEvaluationConsistency("none")).toBe("none");
    expect(parseEvaluationConsistency({ maxLargestDayBps: 4_000, period: "all_time", qualifyingDayMinimum: 0 })).toEqual({ maxLargestDayBps: 4_000, period: "all_time", qualifyingDayMinimum: 0 });
    expect(parseEvaluationConsistency({ maxLargestDayBps: 0 })).toBeNull();
  });
});
