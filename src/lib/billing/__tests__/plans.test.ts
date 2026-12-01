import { describe, expect, it } from "vitest";
import { accountsLeft, can, entitlementsFor, planFor, PLAN_LIMITS } from "@/lib/billing/plans";
import { plans } from "@/lib/site";

describe("entitlements", () => {
  it("gives Free 2 accounts and no paid features", () => {
    const e = entitlementsFor(null);
    expect(e.plan).toBe("free");
    expect(e.accountLimit).toBe(2);
    expect(can(e, "payouts")).toBe(false);
    expect(accountsLeft(e, 1)).toBe(1);
    expect(accountsLeft(e, 5)).toBe(0);
  });
  it("turns paid plans on only while the subscription is in good standing", () => {
    expect(entitlementsFor({ plan: "pro", status: "active" }).plan).toBe("pro");
    expect(entitlementsFor({ plan: "pro", status: "past_due" }).plan).toBe("pro");
    expect(entitlementsFor({ plan: "pro", status: "canceled" }).plan).toBe("free");
    expect(entitlementsFor({ plan: "elite", status: "incomplete" }).plan).toBe("free");
    expect(entitlementsFor({ plan: "elite", status: null }).plan).toBe("free");
  });
  it("gives Pro its features but not Elite's", () => {
    const e = entitlementsFor({ plan: "pro", status: "active" });
    expect(e.accountLimit).toBe(20);
    expect(can(e, "calendar")).toBe(true);
    expect(can(e, "analytics")).toBe(false);
    expect(can(e, "bulk")).toBe(false);
  });
  it("gives admins everything", () => {
    const e = entitlementsFor(null, true);
    expect(e.viaAdmin).toBe(true);
    expect(e.accountLimit).toBeNull();
    expect(can(e, "bulk")).toBe(true);
    expect(accountsLeft(e, 10_000)).toBe(Infinity);
  });
  it("names the lowest plan for each feature and matches the published limits", () => {
    expect(planFor("notifications")).toBe("pro");
    expect(planFor("analytics")).toBe("elite");
    expect(plans.find((p) => p.id === "free")?.accountLimit).toMatch(String(PLAN_LIMITS.free.accountLimit));
    expect(plans.find((p) => p.id === "pro")?.accountLimit).toMatch(String(PLAN_LIMITS.pro.accountLimit));
  });
});
