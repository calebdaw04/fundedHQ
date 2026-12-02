import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { authorizeUrl, isExpired, needsRenewal, parseAccounts, parseTokenResponse, readSnapshot, safeHosts, tradingDateFor } from "@/lib/integrations/tradovate/core";
import { open, seal } from "@/lib/integrations/secret-box";

const cfg = { clientId: "abc", clientSecret: "s", redirectUri: "https://fundedhq.app/api/integrations/tradovate/callback", oauthEnvironment: "live" as const };

describe("Tradovate connection", () => {
  it("sends the trader to Tradovate's own sign-in page with a state value", () => {
    const u = new URL(authorizeUrl(cfg, "xyz"));
    expect(u.origin + u.pathname).toBe("https://trader.tradovate.com/oauth");
    expect(Object.fromEntries(u.searchParams)).toEqual({ response_type: "code", client_id: "abc", redirect_uri: cfg.redirectUri, state: "xyz" });
  });

  it("reads token replies, including errors sent with HTTP 200", () => {
    const now = new Date("2026-12-02T15:00:00Z");
    expect(parseTokenResponse({ access_token: "t", expires_in: 4800, apiHosts: { demo: "demo.tradovateapi.com", live: "evil.example.com" } }, now)).toEqual({
      accessToken: "t",
      expiresAt: new Date("2026-12-02T16:20:00Z"),
      apiHosts: { demo: "demo.tradovateapi.com" },
    });
    expect(parseTokenResponse({ accessToken: "t", expirationTime: "2026-12-02T16:00:00Z" }, now)).toMatchObject({ accessToken: "t" });
    expect(parseTokenResponse({ error: "invalid_grant", error_description: "Code used" })).toEqual({ error: "Code used" });
    expect(parseTokenResponse({ access_token: "t" })).toHaveProperty("error");
  });

  it("only trusts Tradovate hostnames", () => {
    expect(safeHosts({ demo: "demo.tradovateapi.com", live: "live.tradovateapi.com.evil.io" })).toEqual({ demo: "demo.tradovateapi.com" });
    expect(safeHosts("nope")).toEqual({});
  });

  it("renews 15 minutes before expiry", () => {
    const now = new Date("2026-12-02T15:00:00Z");
    expect(needsRenewal(new Date("2026-12-02T15:14:00Z"), now)).toBe(true);
    expect(needsRenewal(new Date("2026-12-02T15:30:00Z"), now)).toBe(false);
    expect(isExpired(new Date("2026-12-02T14:59:00Z"), now)).toBe(true);
  });

  it("uses the futures trading day (5 pm Chicago rolls to the next weekday)", () => {
    expect(tradingDateFor(new Date("2026-12-02T15:00:00Z"))).toBe("2026-12-02"); // Wed 9 am CT
    expect(tradingDateFor(new Date("2026-12-02T23:30:00Z"))).toBe("2026-12-03"); // Wed 5:30 pm CT
    expect(tradingDateFor(new Date("2026-12-04T23:30:00Z"))).toBe("2026-12-07"); // Fri 5:30 pm CT → Mon
    expect(tradingDateFor(new Date("2026-12-06T23:30:00Z"))).toBe("2026-12-07"); // Sun 5:30 pm CT → Mon
  });

  it("reads accounts and skips closed ones", () => {
    expect(parseAccounts([{ id: 123, name: "APEX-1-01", active: true }, { id: 9, name: "Old", closed: true }, { bad: 1 }], "demo")).toEqual([{ id: "123", name: "APEX-1-01", active: true, environment: "demo" }]);
    expect(parseAccounts({ errorText: "x" }, "live")).toEqual([]);
  });

  it("turns a balance snapshot into today's result in cents", () => {
    expect(readSnapshot({ totalCashValue: 50412.5, totalCashValueSOD: 50000, realizedPnL: 425, netLiq: 50500.25 })).toEqual({ dayPnl: 41_250, balance: 5_041_250, equity: 5_050_025 });
    expect(readSnapshot({ realizedPnL: -120.4 })).toEqual({ dayPnl: -12_040, balance: null, equity: null });
    expect(readSnapshot({ errorText: "Access denied" })).toEqual({ error: "Access denied" });
  });

  it("seals tokens so they can't be read or altered without the key", () => {
    const key = randomBytes(32);
    const sealed = seal("secret-token", key);
    expect(sealed).not.toContain("secret-token");
    expect(open(sealed, key)).toBe("secret-token");
    expect(() => open(sealed, randomBytes(32))).toThrow();
    const parts = sealed.split(".");
    parts[3] = Buffer.from("tampered").toString("base64url");
    expect(() => open(parts.join("."), key)).toThrow();
  });
});
