import { describe, expect, it } from "vitest";
import { classifyTransaction, matchKnown, daysApart, type BankTransaction } from "@/lib/plaid/classify";

const tx = (name: string, amount: number, over: Partial<BankTransaction> = {}): BankTransaction => ({ id: "t", amount, date: "2026-10-20", name, merchantName: null, pending: false, currency: "USD", ...over });

describe("bank transactions", () => {
  it("finds prop firm charges and keeps the exact amount", () => {
    expect(classifyTransaction(tx("TOPSTEP LLC COMBINE", 89.25))).toMatchObject({ kind: "fee", firm: "Topstep", category: "evaluation_fee", amountCents: 8_925 });
    expect(classifyTransaction(tx("FUNDEDNEXT FUTURES", 149))).toMatchObject({ kind: "fee", firm: "FundedNext Futures", category: null, amountCents: 14_900 });
    expect(classifyTransaction(tx("TRADEIFY *RESET", 104.4))).toMatchObject({ kind: "fee", firm: "Tradeify", category: "reset_fee", amountCents: 10_440 });
    expect(classifyTransaction(tx("Purchase", 59, { merchantName: "Lucid Trading" }))).toMatchObject({ firm: "Lucid Trading" });
  });

  it("finds trading tools as costs that belong to no firm", () => {
    expect(classifyTransaction(tx("TRADINGVIEW 800335", 14.95))).toMatchObject({ kind: "fee", firm: null, vendor: "TradingView", category: "platform_subscription" });
    expect(classifyTransaction(tx("RITHMIC DATA FEED", 25))).toMatchObject({ vendor: "Rithmic", category: "market_data" });
  });

  it("ignores everything that isn't trading, pending charges and other currencies", () => {
    expect(classifyTransaction(tx("STARBUCKS", 6.5))).toBeNull();
    expect(classifyTransaction(tx("Amazon", 40))).toBeNull();
    expect(classifyTransaction(tx("TOPSTEP", 89.25, { pending: true }))).toBeNull();
    expect(classifyTransaction(tx("TOPSTEP", 89.25, { currency: "CAD" }))).toBeNull();
  });

  it("reads deposits: named firm is a payout, a payout service alone is held, refunds are ignored", () => {
    expect(classifyTransaction(tx("TOPSTEPTRADER LLC", -1800))).toMatchObject({ kind: "payout", firm: "Topstep", amountCents: 180_000 });
    expect(classifyTransaction(tx("Aeropay payout", -1800))).toMatchObject({ kind: "payout", firm: null });
    expect(classifyTransaction(tx("TOPSTEP REFUND", -89.25))).toBeNull();
    expect(classifyTransaction(tx("PAYROLL ACME INC", -2500))).toBeNull();
  });

  it("matches a bank row to an email or manual entry once, within a few days", () => {
    const fee = classifyTransaction(tx("TOPSTEP", 89.25))!;
    const known = [{ firm: "Topstep", amountCents: 8_925, date: "2026-10-19" }];
    expect(matchKnown(fee, known, new Set())).toBe(0);
    expect(matchKnown(fee, known, new Set([0]))).toBe(-1);
    expect(matchKnown(fee, [{ firm: "Topstep", amountCents: 8_925, date: "2026-10-01" }], new Set())).toBe(-1);
    expect(matchKnown(fee, [{ firm: "Tradeify", amountCents: 8_925, date: "2026-10-20" }], new Set())).toBe(-1);
    const payout = classifyTransaction(tx("Wise", -1798.87))!;
    expect(matchKnown(payout, [{ firm: "Topstep", amountCents: 179_900, date: "2026-10-21" }], new Set())).toBe(0);
    expect(daysApart("2026-10-31", "2026-11-02")).toBe(2);
  });
});
