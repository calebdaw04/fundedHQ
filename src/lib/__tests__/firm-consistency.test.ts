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

  it("firms added later pick their plan from the template names", () => {
    const tradeday = consistencyForFirm("TradeDay")!;
    expect(guessConsistencyPlan(tradeday, "Fast Pass 50K")!.evaluation).toMatchObject({ bps: 4_500 });
    expect(guessConsistencyPlan(tradeday, "Quick Pay EOD 50K")!.evaluation).toMatchObject({ bps: 3_000 });
    expect(guessConsistencyPlan(tradeday, "Quick Pay Funded Sim 50K")!.funded).toEqual({ kind: "none" });
    const fff = consistencyForFirm("Funded Futures Family")!;
    expect(guessConsistencyPlan(fff, "Classic 50K")!.evaluation).toMatchObject({ bps: 5_000, basis: "profit_target" });
    expect(guessConsistencyPlan(fff, "Premiere 50K")!.evaluation).toEqual({ kind: "none" });
    expect(guessConsistencyPlan(consistencyForFirm("Bulenox")!, "Master 50K")!.funded).toMatchObject({ bps: 4_000 });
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
    expect(publishedFundedConsistency("Take Profit Trader", "PRO 25K")).toBe("none");
    expect(publishedFundedConsistency("Unknown Firm", "50K")).toBeNull();
  });

  it("offers Tradeify Select's 30%, 40% and 50% choices, 40% by default", () => {
    const select = guessConsistencyPlan(consistencyForFirm("Tradeify")!, "Select 50K")!;
    const choices = consistencyChoices(select, "evaluation")!;
    expect(choices.map((c) => (c.value === "none" ? "none" : c.value.maxLargestDayBps))).toEqual([3_000, 4_000, 5_000]);
    expect(choices.find((c) => c.isDefault)!.id).toBe("limit-4000");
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

  it("checks an evaluation's best day against the profit target", async () => {
    const { evaluationConsistency } = await import("@/lib/engine");
    // Tradeify Select 100K at 40%: up to $2,400 on the $6,000 target.
    expect(evaluationConsistency(115_000, 255_500, 600_000, 4_000)).toEqual({ percentageBps: 1_917, maxBestDay: 240_000, within: true, effectiveTarget: 600_000, neededToPass: 344_500 });
    // A $3,000 best day at 40% raises the profit needed to $7,500.
    expect(evaluationConsistency(300_000, 500_000, 600_000, 4_000)).toMatchObject({ within: false, effectiveTarget: 750_000, neededToPass: 250_000 });
    // 30% and 50% options.
    expect(evaluationConsistency(0, 0, 600_000, 3_000).maxBestDay).toBe(180_000);
    expect(evaluationConsistency(0, 0, 600_000, 5_000).maxBestDay).toBe(300_000);
  });
});
