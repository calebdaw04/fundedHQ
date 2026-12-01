import { describe, expect, it } from "vitest";
import { applyBps, ceilDiv, formatCents, parseMoneyToCents } from "../money";
import { addTradingDays, daysBetween, isWeekday } from "../dates";
import { pointsToTicks, positionRisk } from "../risk";
import { applyOverrides, resolveRuleVersion, type RuleVersion } from "../rules";
import type { DrawdownRuleSet } from "../types";

describe("money", () => {
  it.each([
    ["$1,234.56", 123_456],
    ["-12.5", -1_250],
    ["(25.00)", -2_500],
    ["$(25.00)", -2_500],
    ["-$10", -1_000],
    ["1234", 123_400],
    ["0.005", 1],
    ["0.004", 0],
    ["-0", 0],
  ])("parses %s", (input, cents) => {
    expect(parseMoneyToCents(input)).toBe(cents);
  });

  it.each(["", "abc", "1.2.3", "$", "1e5"])("rejects %s", (input) => {
    expect(parseMoneyToCents(input)).toBeNull();
  });

  it("parses numbers without float drift", () => {
    expect(parseMoneyToCents(0.1 + 0.2)).toBe(30);
  });

  it("applies basis points with half-away-from-zero rounding", () => {
    expect(applyBps(10_001, 9_000)).toBe(9_001);
    expect(applyBps(-10_001, 9_000)).toBe(-9_001);
    expect(applyBps(5, 5_000)).toBe(3);
    expect(() => applyBps(1.5, 100)).toThrow();
  });

  it("rounds integer division up", () => {
    expect(ceilDiv(10, 3)).toBe(4);
    expect(ceilDiv(9, 3)).toBe(3);
    expect(ceilDiv(0, 3)).toBe(0);
  });

  it("formats signed values", () => {
    expect(formatCents(-123_456)).toBe("−$1,234.56");
    expect(formatCents(5_000, { signed: true, whole: true })).toBe("+$50");
  });
});

describe("dates", () => {
  it("adds trading days across a weekend", () => {
    expect(addTradingDays("2026-11-06", 1)).toBe("2026-11-09");
    expect(addTradingDays("2026-11-04", 3)).toBe("2026-11-09");
  });

  it("counts calendar days", () => {
    expect(daysBetween("2026-11-01", "2026-11-30")).toBe(29);
    expect(isWeekday("2026-11-07")).toBe(false);
  });
});

describe("position risk", () => {
  it("adds stop, slippage and commissions", () => {
    const r = positionRisk({ symbol: "NQ", contracts: 2, stopTicks: 40, commissionPerContract: 400, slippageTicks: 1, remainingCushion: 100_000 });
    expect(r.stopLoss).toBe(40_000);
    expect(r.slippage).toBe(1_000);
    expect(r.commissions).toBe(800);
    expect(r.estimatedRisk).toBe(41_800);
    expect(r.shareOfCushionBps).toBe(4_180);
    expect(r.cushionAfterLoss).toBe(58_200);
    expect(r.notes[0]).toMatch(/does not guarantee/);
  });

  it("uses each instrument's tick value", () => {
    expect(positionRisk({ symbol: "MES", contracts: 1, stopTicks: 8, commissionPerContract: 0, slippageTicks: 0 }).estimatedRisk).toBe(1_000);
    expect(positionRisk({ symbol: "CL", contracts: 1, stopTicks: 10, commissionPerContract: 0, slippageTicks: 0 }).estimatedRisk).toBe(10_000);
    expect(positionRisk({ symbol: "M2K", contracts: 3, stopTicks: 20, commissionPerContract: 0, slippageTicks: 0 }).estimatedRisk).toBe(3_000);
  });

  it("converts points to ticks", () => {
    expect(pointsToTicks("NQ", "10")).toBe(40);
    expect(pointsToTicks("CL", "0.25")).toBe(25);
    expect(pointsToTicks("YM", "30")).toBe(30);
    expect(pointsToTicks("GC", "-1")).toBeNull();
  });

  it("handles an exhausted cushion", () => {
    const r = positionRisk({ symbol: "ES", contracts: 1, stopTicks: 4, commissionPerContract: 0, slippageTicks: 0, remainingCushion: 0 });
    expect(r.shareOfCushionBps).toBeNull();
    expect(r.cushionAfterLoss).toBe(-5_000);
  });

  it("rejects invalid input", () => {
    expect(() => positionRisk({ symbol: "ES", contracts: 0, stopTicks: 4, commissionPerContract: 0, slippageTicks: 0 })).toThrow();
    expect(() => positionRisk({ symbol: "ES", contracts: 1, stopTicks: 2.5, commissionPerContract: 0, slippageTicks: 0 })).toThrow();
  });
});

describe("rule versions", () => {
  const base: Omit<RuleVersion, "id" | "version" | "effectiveDate" | "purchasedFrom" | "purchasedTo"> = {
    firmName: "Example Firm",
    planName: "50K",
    accountType: "evaluation",
    drawdown: { maxDrawdown: 250_000 },
    payout: {},
    profitTarget: null,
    minTradingDaysToPass: null,
    newsTradingRestriction: null,
    positionLimit: null,
    sourceUrl: null,
    lastVerifiedDate: null,
    verificationStatus: "unverified",
    status: "published",
  };
  const v1: RuleVersion = { ...base, id: "v1", version: 1, effectiveDate: "2026-01-01", purchasedFrom: null, purchasedTo: "2026-06-30" };
  const v2: RuleVersion = { ...base, id: "v2", version: 2, effectiveDate: "2026-07-01", purchasedFrom: "2026-07-01", purchasedTo: null, drawdown: { maxDrawdown: 200_000 } };
  const draft: RuleVersion = { ...v2, id: "v3", version: 3, effectiveDate: "2026-09-01", purchasedFrom: "2026-09-01", status: "draft" };
  const sel = { firmName: "Example Firm", planName: "50K", accountType: "evaluation" as const };

  it("keeps historical accounts on the version they were bought under", () => {
    expect(resolveRuleVersion([v1, v2], { ...sel, purchaseDate: "2026-03-15" })?.id).toBe("v1");
    expect(resolveRuleVersion([v1, v2], { ...sel, purchaseDate: "2026-08-01" })?.id).toBe("v2");
  });

  it("ignores drafts", () => {
    expect(resolveRuleVersion([v1, v2, draft], { ...sel, purchaseDate: "2026-10-01" })?.id).toBe("v2");
  });

  it("respects a pinned version", () => {
    expect(resolveRuleVersion([v1, v2], { ...sel, purchaseDate: "2026-08-01", pinnedVersionId: "v1" })?.id).toBe("v1");
  });

  it("returns null when nothing matches", () => {
    expect(resolveRuleVersion([v1, v2], { ...sel, planName: "100K", purchaseDate: "2026-08-01" })).toBeNull();
  });

  it("applies account overrides key by key", () => {
    expect(applyOverrides<Pick<DrawdownRuleSet, "maxDrawdown" | "dailyLossLimit">>({ maxDrawdown: 250_000, dailyLossLimit: null }, { dailyLossLimit: 100_000 })).toEqual({
      maxDrawdown: 250_000,
      dailyLossLimit: 100_000,
    });
  });
});
