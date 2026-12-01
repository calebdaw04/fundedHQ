import { describe, expect, it } from "vitest";
import { bulkCountSchema, isoDate, latestAllowedDate, payoutEntrySchema } from "@/lib/validation/account";
import { signUpSchema } from "@/lib/validation/auth";
import { parseOnboarding } from "@/lib/validation/onboarding";
import { safeNextPath } from "@/lib/supabase/env";

const UUID = "3f1c2a4e-8b9d-4c1e-9f2a-1b2c3d4e5f60";

describe("dates and counts", () => {
  it("accepts real ISO dates only", () => {
    expect(isoDate.safeParse("2026-12-01").success).toBe(true);
    expect(isoDate.safeParse("12/01/2026").success).toBe(false);
    expect(isoDate.safeParse("2026-13-45").success).toBe(false);
  });
  it("limits bulk creation to 1–50", () => {
    expect(bulkCountSchema.safeParse(0).success).toBe(false);
    expect(bulkCountSchema.safeParse(50).success).toBe(true);
    expect(bulkCountSchema.safeParse(51).success).toBe(false);
    expect(bulkCountSchema.safeParse(2.5).success).toBe(false);
  });
  it("allows entries up to tomorrow (UTC)", () => {
    expect(latestAllowedDate(new Date("2026-12-01T23:00:00Z"))).toBe("2026-12-02");
  });
});

describe("payout entries", () => {
  it("rejects cash received above the amount withdrawn", () => {
    expect(payoutEntrySchema.safeParse({ accountId: UUID, date: "2026-12-01", grossAmount: 100_000, netReceived: 120_000 }).success).toBe(false);
    expect(payoutEntrySchema.safeParse({ accountId: UUID, date: "2026-12-01", grossAmount: 100_000, netReceived: 90_000 }).success).toBe(true);
  });
  it("requires integer cents", () => {
    expect(payoutEntrySchema.safeParse({ accountId: UUID, date: "2026-12-01", grossAmount: 100.5, netReceived: null }).success).toBe(false);
  });
});

describe("sign up", () => {
  it("rejects short passwords", () => {
    expect(signUpSchema.safeParse({ email: "a@b.co", password: "short", confirm: "short" }).success).toBe(false);
  });
});

describe("safeNextPath", () => {
  it("only allows same-site paths", () => {
    expect(safeNextPath("/app/accounts")).toBe("/app/accounts");
    expect(safeNextPath("//evil.example")).not.toBe("//evil.example");
    expect(safeNextPath("https://evil.example")).not.toBe("https://evil.example");
  });
});

describe("parseOnboarding", () => {
  const form = (entries: [string, string][]) => {
    const fd = new FormData();
    for (const [k, v] of entries) fd.append(k, v);
    return fd;
  };
  it("merges the other firm and removes duplicates", () => {
    const r = parseOnboarding(form([["firms", "Topstep"], ["otherFirm", "topstep"], ["accountCount", "3-5"], ["next", "add_account"]]));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.answers.firms).toEqual(["Topstep"]);
      expect(r.next).toBe("add_account");
    }
  });
  it("rejects an unknown account count", () => {
    expect(parseOnboarding(form([["accountCount", "a lot"]])).ok).toBe(false);
  });
});
