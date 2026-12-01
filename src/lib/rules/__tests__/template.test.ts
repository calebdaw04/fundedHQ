import { describe, expect, it } from "vitest";
import { newerVersion, suggestTemplate, templateDifferences, templatePayout, templatesFor, type RuleTemplate } from "@/lib/rules/template";
import { readStoredDrawdown, ruleVersionInputSchema, storedDrawdown } from "@/lib/validation/rules";
import { ruleTemplateFromRow, type RuleVersionRow } from "@/lib/data/mappers";
import { createDemoAccounts } from "@/lib/demo/data";

const t = (over: Partial<RuleTemplate>): RuleTemplate => ({
  id: "t1", firmId: "f", planId: "p", firmName: "Topstep", planName: "50K", accountSize: 5_000_000, accountType: "evaluation",
  version: 1, effectiveDate: "2026-01-01", purchasedFrom: null, purchasedTo: null,
  drawdown: { method: "eod_trailing", maxDrawdown: 200_000 }, payout: {}, profitTarget: 300_000, minTradingDaysToPass: null,
  newsTradingRestriction: null, positionLimit: null, sourceUrl: "https://example.com", lastVerifiedDate: "2026-11-30",
  verificationStatus: "verified", status: "published", ...over,
});

describe("finding templates", () => {
  const v1 = t({ id: "v1", version: 1, effectiveDate: "2026-01-01", purchasedTo: "2026-08-31" });
  const v2 = t({ id: "v2", version: 2, effectiveDate: "2026-09-01" });
  const draft = t({ id: "d", version: 3, effectiveDate: "2026-10-01", status: "draft" });
  const funded = t({ id: "f1", accountType: "sim_funded" });
  const all = [v1, v2, draft, funded];

  it("lists published versions for a firm and type, newest first", () => {
    expect(templatesFor(all, "topstep", "evaluation").map((x) => x.id)).toEqual(["v2", "v1"]);
    expect(templatesFor(all, "Topstep", "sim_funded").map((x) => x.id)).toEqual(["f1"]);
  });

  it("suggests the version for the purchase date", () => {
    expect(suggestTemplate(all, { firm: "Topstep", plan: "50k", type: "evaluation", purchaseDate: "2026-05-01" })?.id).toBe("v1");
    expect(suggestTemplate(all, { firm: "Topstep", plan: "50K", type: "evaluation", purchaseDate: "2026-11-01" })?.id).toBe("v2");
    expect(suggestTemplate(all, { firm: "Topstep", plan: "100K", type: "evaluation", purchaseDate: "2026-11-01" })).toBeNull();
  });

  it("finds a newer published version but ignores drafts", () => {
    expect(newerVersion(all, v1)?.id).toBe("v2");
    expect(newerVersion(all, v2)).toBeNull();
  });
});

describe("templateDifferences", () => {
  it("reports changed known values and ignores unknown ones", () => {
    const [acct] = createDemoAccounts("2026-12-01").filter((a) => a.type === "evaluation");
    const a = { ...acct!, accountSize: 5_000_000, profitTarget: 300_000, drawdownRules: { ...acct!.drawdownRules, method: "eod_trailing" as const, maxDrawdown: 250_000 } };
    expect(templateDifferences(t({}), a)).toEqual(["Maximum drawdown"]);
    expect(templateDifferences(t({ drawdown: {}, profitTarget: null, accountSize: null }), a)).toEqual([]);
  });
});

describe("templatePayout", () => {
  it("fills unknown payout rules with null and is null for evaluations", () => {
    expect(templatePayout(t({}))).toBeNull();
    const p = templatePayout(t({ accountType: "sim_funded", payout: { profitSplitBps: 9_000, maxPayout: "none" } }));
    expect(p?.profitSplitBps).toBe(9_000);
    expect(p?.maxPayout).toBe("none");
    expect(p?.minPayout).toBeNull();
    expect(p?.countsResetAfterPayout).toBe(false);
  });
});

describe("stored drawdown", () => {
  it("keeps 'none' apart from unknown", () => {
    const stored = storedDrawdown({ method: "static", maxDrawdown: 100_000, trailingStopsAt: "none", dailyLossLimit: null, basis: null, withdrawalResetsHighWater: null, dailyLossHardBreach: false });
    expect(stored).toEqual({ method: "static", maxDrawdown: 100_000, trailingStopsAt: null, dailyLossHardBreach: false });
    const back = readStoredDrawdown(stored);
    expect("trailingStopsAt" in back).toBe(true);
    expect(back.trailingStopsAt).toBeNull();
    expect("dailyLossLimit" in back).toBe(false);
  });
  it("drops invalid stored values instead of trusting them", () => {
    expect(readStoredDrawdown({ method: "weird", maxDrawdown: -5, basis: "balance" })).toEqual({ basis: "balance" });
    expect(readStoredDrawdown(null)).toEqual({});
  });
});

describe("rule version input", () => {
  const base = {
    firmId: "3f1c2a4e-8b9d-4c1e-9f2a-1b2c3d4e5f60", planName: "50K", accountSize: 5_000_000, accountType: "evaluation" as const,
    effectiveDate: "2026-11-01", purchasedFrom: null, purchasedTo: null,
    drawdown: { method: null, maxDrawdown: null, trailingStopsAt: null, dailyLossLimit: null, basis: null, withdrawalResetsHighWater: null, dailyLossHardBreach: null },
    payout: null, profitTarget: null, minTradingDaysToPass: null, newsTradingRestriction: null, positionLimit: null,
    sourceUrl: null, lastVerifiedOn: null, verification: "unverified" as const,
  };
  it("accepts an all-unknown draft", () => {
    expect(ruleVersionInputSchema.safeParse(base).success).toBe(true);
  });
  it("requires a source and date to mark verified, and https sources", () => {
    expect(ruleVersionInputSchema.safeParse({ ...base, verification: "verified" }).success).toBe(false);
    expect(ruleVersionInputSchema.safeParse({ ...base, verification: "verified", sourceUrl: "https://firm.example/rules", lastVerifiedOn: "2026-11-30" }).success).toBe(true);
    expect(ruleVersionInputSchema.safeParse({ ...base, sourceUrl: "http://firm.example" }).success).toBe(false);
  });
  it("rejects a hard breach without a limit and payout rules on evaluations", () => {
    expect(ruleVersionInputSchema.safeParse({ ...base, drawdown: { ...base.drawdown, dailyLossHardBreach: true } }).success).toBe(false);
    expect(ruleVersionInputSchema.safeParse({ ...base, drawdown: { ...base.drawdown, dailyLossHardBreach: true, dailyLossLimit: "none" } }).success).toBe(false);
    expect(ruleVersionInputSchema.safeParse({ ...base, purchasedFrom: "2026-11-02", purchasedTo: "2026-11-01" }).success).toBe(false);
  });
});

describe("ruleTemplateFromRow", () => {
  it("maps a database row and ignores payout rules on evaluations", () => {
    const row: RuleVersionRow = {
      id: "r", firm_id: "f", plan_id: "p", account_type: "evaluation", version: 2, effective_date: "2026-09-01", purchased_from: null, purchased_to: null,
      drawdown: { method: "eod_trailing", maxDrawdown: 200_000, dailyLossLimit: null }, payout: { profitSplitBps: 9_000 },
      profit_target_cents: 300_000, min_trading_days_to_pass: 2, news_trading_restriction: null, position_limit: null,
      source_url: "https://example.com", last_verified_on: "2026-11-30", verification: "verified", status: "published",
      prop_firms: { name: "Topstep" }, firm_plans: { name: "50K", account_size_cents: 5_000_000 },
    };
    const m = ruleTemplateFromRow(row);
    expect(m.firmName).toBe("Topstep");
    expect(m.accountSize).toBe(5_000_000);
    expect(m.drawdown.dailyLossLimit).toBeNull();
    expect(m.payout).toEqual({});
  });
});
