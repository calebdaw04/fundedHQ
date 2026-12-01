import { describe, expect, it } from "vitest";
import { evaluatePayout, simulateWithdrawal, type PayoutContext } from "../payout";
import { EOD_2500, FULL_PAYOUT_RULES, ledger } from "./helpers";

const drawdownRules = { ...EOD_2500, trailingStopsAt: 5_010_000 };

function ctx(overrides: Partial<PayoutContext> = {}): PayoutContext {
  return {
    ledger: ledger({ pnls: [30_000, 30_000, 30_000, 30_000, 30_000, 30_000] }),
    drawdownRules,
    payoutRules: FULL_PAYOUT_RULES,
    today: "2026-11-10",
    ...overrides,
  };
}

describe("evaluatePayout", () => {
  it("is unable to verify without payout rules", () => {
    const r = evaluatePayout(ctx({ payoutRules: null }));
    expect(r.status).toBe("unable_to_verify");
    expect(r.missing).toContain("Payout rules for this account");
  });

  it("is unable to verify when any rule is unknown", () => {
    const r = evaluatePayout(ctx({ payoutRules: { ...FULL_PAYOUT_RULES, safetyBuffer: null, profitSplitBps: null } }));
    expect(r.status).toBe("unable_to_verify");
    expect(r.missing).toEqual(expect.arrayContaining(["Safety buffer", "Profit split"]));
    expect(r.earliestEstimatedDate).toBeNull();
  });

  it("needs the winning-day minimum when winning days are required", () => {
    const r = evaluatePayout(ctx({ payoutRules: { ...FULL_PAYOUT_RULES, minWinningDayProfit: null } }));
    expect(r.missing).toContain("Minimum winning-day profit");
  });

  it("estimates eligibility when every requirement is met", () => {
    const r = evaluatePayout(ctx());
    expect(r.status).toBe("eligible_estimate");
    expect(r.balance).toBe(5_180_000);
    expect(r.requiredBalance).toBe(5_010_000);
    expect(r.maxWithdrawableNow).toBe(170_000);
    expect(r.estimatedTraderShare).toBe(153_000);
    expect(r.postWithdrawal?.balance).toBe(5_010_000);
    expect(r.postWithdrawal?.remainingCushion).toBe(80_000);
    expect(r.earliestEstimatedDate).toBe("2026-11-10");
    expect(r.disclaimer).toMatch(/Estimate/);
  });

  it("caps the withdrawal at the maximum payout", () => {
    const r = evaluatePayout(ctx({ payoutRules: { ...FULL_PAYOUT_RULES, maxPayout: 100_000 } }));
    expect(r.maxWithdrawableNow).toBe(100_000);
  });

  it("is not yet eligible with too few days, and estimates a date", () => {
    const r = evaluatePayout(ctx({ ledger: ledger({ pnls: [30_000, 30_000, 30_000] }), today: "2026-11-04" }));
    expect(r.status).toBe("not_yet_eligible");
    expect(r.tradingDaysRemaining).toBe(2);
    // Today already logged (Wed 4th) → Thu 5th and Fri 6th.
    expect(r.earliestEstimatedDate).toBe("2026-11-06");
  });

  it("counts today when it has not been logged yet", () => {
    const r = evaluatePayout(ctx({ ledger: ledger({ pnls: [30_000, 30_000, 30_000] }), today: "2026-11-05" }));
    expect(r.earliestEstimatedDate).toBe("2026-11-06");
  });

  it("only counts winning days above the minimum", () => {
    const r = evaluatePayout(ctx({ ledger: ledger({ pnls: [30_000, 4_000, 30_000, 30_000, 30_000, 30_000] }) }));
    expect(r.winningDaysCompleted).toBe(5);
    const r2 = evaluatePayout(ctx({ ledger: ledger({ pnls: [30_000, 4_000, 30_000, 30_000, 30_000] }), today: "2026-11-06" }));
    expect(r2.winningDaysRemaining).toBe(1);
    expect(r2.status).toBe("not_yet_eligible");
  });

  it("fails the consistency check when one day dominates", () => {
    const r = evaluatePayout(ctx({ ledger: ledger({ pnls: [150_000, 10_000, 10_000, 10_000, 10_000] }), today: "2026-11-06" }));
    const check = r.checks.find((c) => c.key === "consistency");
    expect(check?.met).toBe(false);
    expect(r.status).toBe("not_yet_eligible");
  });

  it("restarts day counts after a payout", () => {
    const l = ledger({
      pnls: [30_000, 30_000, 30_000, 30_000, 30_000, 30_000, 30_000],
      payouts: [{ date: "2026-11-06", grossAmount: 50_000, deductedFromBalance: true }],
    });
    const r = evaluatePayout(ctx({ ledger: l, today: "2026-11-10" }));
    expect(r.tradingDaysCompleted).toBe(2);
    expect(r.status).toBe("not_yet_eligible");
  });

  it("enforces the time between payouts", () => {
    const l = ledger({
      pnls: [30_000, 30_000, 30_000, 30_000, 30_000, 30_000, 30_000],
      payouts: [{ date: "2026-11-02", grossAmount: 10_000, deductedFromBalance: true }],
    });
    const rules = { ...FULL_PAYOUT_RULES, payoutFrequencyDays: 14, countsResetAfterPayout: false };
    const r = evaluatePayout(ctx({ ledger: l, payoutRules: rules, today: "2026-11-10" }));
    const check = r.checks.find((c) => c.key === "frequency");
    expect(check?.met).toBe(false);
    expect(r.earliestEstimatedDate).toBe("2026-11-16");
  });

  it("enforces the maximum number of payouts", () => {
    const l = ledger({
      pnls: [30_000, 30_000, 30_000, 30_000, 30_000, 30_000],
      payouts: [{ date: "2026-11-01", grossAmount: 1, deductedFromBalance: false }],
    });
    const r = evaluatePayout(ctx({ ledger: l, payoutRules: { ...FULL_PAYOUT_RULES, maxPayoutCount: 1, countsResetAfterPayout: false } }));
    expect(r.checks.find((c) => c.key === "payout_count")?.met).toBe(false);
  });

  it("is blocked when the account is at its threshold", () => {
    const r = evaluatePayout(ctx({ ledger: ledger({ pnls: [-250_000] }) }));
    expect(r.status).toBe("blocked_by_drawdown");
  });

  it("is not eligible when profit is below the safety buffer plus minimum", () => {
    const r = evaluatePayout(ctx({ ledger: ledger({ pnls: [10_000, 10_000, 10_000, 10_000, 10_000] }), today: "2026-11-06" }));
    expect(r.maxWithdrawableNow).toBe(40_000);
    expect(r.checks.find((c) => c.key === "minimum_amount")?.met).toBe(false);
  });

  it("treats confirmed 'none' rules as satisfied", () => {
    const rules = {
      ...FULL_PAYOUT_RULES,
      requiredTradingDays: "none" as const,
      requiredWinningDays: "none" as const,
      consistency: "none" as const,
      maxPayout: "none" as const,
    };
    const r = evaluatePayout(ctx({ ledger: ledger({ pnls: [100_000] }), payoutRules: rules, today: "2026-11-02" }));
    expect(r.missing).toEqual([]);
    expect(r.status).toBe("eligible_estimate");
    expect(r.maxWithdrawableNow).toBe(90_000);
  });
});

describe("simulateWithdrawal", () => {
  it("shows the effect on balance and cushion", () => {
    const s = simulateWithdrawal(ctx(), 100_000);
    expect(s.balanceAfter).toBe(5_080_000);
    expect(s.failureThresholdAfter).toBe(4_930_000);
    expect(s.remainingCushionAfter).toBe(150_000);
    expect(s.traderShare).toBe(90_000);
    expect(s.warnings).toEqual([]);
  });

  it("warns about limits and buffers", () => {
    const s = simulateWithdrawal(ctx(), 250_000);
    expect(s.warnings).toEqual(
      expect.arrayContaining(["Above the maximum payout amount.", "Leaves the balance below the required safety buffer."]),
    );
    expect(simulateWithdrawal(ctx(), 10_000).warnings).toContain("Below the minimum payout amount.");
  });

  it("warns when a withdrawal would breach the threshold", () => {
    const s = simulateWithdrawal(ctx(), 260_000);
    expect(s.remainingCushionAfter).toBeLessThanOrEqual(0);
    expect(s.warnings).toContain("Leaves the account at or below its failure threshold.");
  });

  it("rejects zero or fractional amounts", () => {
    expect(() => simulateWithdrawal(ctx(), 0)).toThrow();
    expect(() => simulateWithdrawal(ctx(), 10.5)).toThrow();
  });
});
