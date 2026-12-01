import { describe, expect, it } from "vitest";
import { computeAlerts, todayIn, typeEnabled } from "@/lib/notifications/rules";
import { deriveAccount, type Account } from "@/lib/demo/model";
import { createDemoAccounts } from "@/lib/demo/data";
import type { RuleTemplate } from "@/lib/rules/template";

const today = "2026-12-01"; // a Tuesday

function acct(over: Partial<Account> = {}): Account {
  return {
    id: "a", nickname: "Eval", identifier: "", firm: "Topstep", plan: "50K", type: "evaluation", platform: "", purchaseDate: "2026-11-20", activationDate: null,
    accountSize: 5_000_000, ledger: { startingBalance: 5_000_000, days: [], payouts: [] },
    drawdownRules: { method: "static", maxDrawdown: 200_000, trailingStopsAt: null, dailyLossLimit: 100_000, basis: "balance", withdrawalResetsHighWater: false, dailyLossHardBreach: false },
    payoutRules: null, profitTarget: 300_000, minTradingDaysToPass: 1, feesPaid: 0, ruleVersionId: null, failed: false, archived: false, notes: "", dataSource: "manual", updatedAt: "", ...over,
  };
}
const types = (a: Account, t: RuleTemplate[] = []) => computeAlerts([deriveAccount(a, today)], t, today).map((x) => x.type).sort();

describe("computeAlerts", () => {
  it("is quiet for a healthy, up-to-date account", () => {
    expect(types(acct({ ledger: { startingBalance: 5_000_000, days: [{ date: today, netPnl: 10_000 }], payouts: [] } }))).toEqual([]);
  });

  it("warns on drawdown and on today's daily loss", () => {
    const a = acct({ ledger: { startingBalance: 5_000_000, days: [{ date: "2026-11-30", netPnl: -80_000 }, { date: today, netPnl: -85_000 }], payouts: [] } });
    expect(types(a)).toEqual(["daily_loss_near", "drawdown_high_risk"]);
  });

  it("reports a breach once and nothing else for that account", () => {
    const a = acct({ ledger: { startingBalance: 5_000_000, days: [{ date: today, netPnl: -200_000 }], payouts: [] } });
    const alerts = computeAlerts([deriveAccount(a, today)], [], today);
    expect(alerts.map((x) => x.type)).toEqual(["account_breached"]);
    expect(alerts[0]?.dedupeKey).toBe("breached:a");
  });

  it("doesn't alert for accounts the trader marked breached or archived", () => {
    expect(types(acct({ failed: true }))).toEqual([]);
    expect(types(acct({ archived: true }))).toEqual([]);
  });

  it("flags accounts not updated for 3 trading days", () => {
    // Last day Wed Nov 25 → Thu, Fri, Mon, Tue = 4 trading days since.
    expect(types(acct({ ledger: { startingBalance: 5_000_000, days: [{ date: "2026-11-25", netPnl: 1 }], payouts: [] } }))).toEqual(["stale_data"]);
    // Last day Fri Nov 27 → Mon, Tue = 2.
    expect(types(acct({ ledger: { startingBalance: 5_000_000, days: [{ date: "2026-11-27", netPnl: 1 }], payouts: [] } }))).toEqual([]);
  });

  it("notices a passed evaluation", () => {
    expect(types(acct({ ledger: { startingBalance: 5_000_000, days: [{ date: today, netPnl: 300_000 }], payouts: [] } }))).toEqual(["evaluation_passed"]);
  });

  it("announces a newer published rule version", () => {
    const base = { firmId: null, planId: null, firmName: "Topstep", planName: "50K", accountSize: null, accountType: "evaluation" as const, purchasedFrom: null, purchasedTo: null, drawdown: {}, payout: {}, profitTarget: null, minTradingDaysToPass: null, newsTradingRestriction: null, positionLimit: null, sourceUrl: null, lastVerifiedDate: null, verificationStatus: "verified" as const, status: "published" as const };
    const v1: RuleTemplate = { ...base, id: "v1", version: 1, effectiveDate: "2026-01-01" };
    const v2: RuleTemplate = { ...base, id: "v2", version: 2, effectiveDate: "2026-11-01" };
    const a = acct({ ruleVersionId: "v1", ledger: { startingBalance: 5_000_000, days: [{ date: today, netPnl: 1 }], payouts: [] } });
    const alerts = computeAlerts([deriveAccount(a, today)], [v1, v2], today);
    expect(alerts.map((x) => x.dedupeKey)).toEqual(["rules:a:v2"]);
  });

  it("gives stable keys, so repeating the check never duplicates", () => {
    const demo = createDemoAccounts(today).map((x) => deriveAccount(x, today));
    const first = computeAlerts(demo, [], today).map((x) => x.dedupeKey);
    const second = computeAlerts(demo, [], today).map((x) => x.dedupeKey);
    expect(second).toEqual(first);
    expect(new Set(first).size).toBe(first.length);
  });
});

describe("helpers", () => {
  it("treats types as on unless switched off", () => {
    expect(typeEnabled({}, "stale_data")).toBe(true);
    expect(typeEnabled({ stale_data: false }, "stale_data")).toBe(false);
  });
  it("works out today in a time zone", () => {
    const late = new Date("2026-12-02T03:00:00Z");
    expect(todayIn("America/Chicago", late)).toBe("2026-12-01");
    expect(todayIn("Asia/Tokyo", late)).toBe("2026-12-02");
    expect(todayIn("Not/AZone", late)).toBe("2026-12-02");
  });
});
