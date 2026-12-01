import { describe, expect, it } from "vitest";
import { createDemoAccounts, createDemoExpenses } from "@/lib/demo/data";
import { portfolioMetrics } from "@/lib/demo/metrics";
import { deriveAccount, feesByAccount, isAccountFee, type Expense } from "@/lib/demo/model";

const today = "2026-12-01";
const exp = (over: Partial<Expense>): Expense => ({ id: "x", date: today, category: "evaluation_fee", description: "", amount: 10_000, accountId: null, ...over });

describe("account fees", () => {
  it("only counts fee categories linked to an existing account", () => {
    const ids = new Set(["a1"]);
    expect(isAccountFee(exp({ accountId: "a1" }), ids)).toBe(true);
    expect(isAccountFee(exp({ accountId: "a1", category: "market_data" }), ids)).toBe(false);
    expect(isAccountFee(exp({ accountId: "gone" }), ids)).toBe(false);
    expect(isAccountFee(exp({ accountId: null }), ids)).toBe(false);
    expect(feesByAccount([exp({ accountId: "a1" }), exp({ accountId: "a1", amount: 5_000, category: "reset_fee" })], ids).get("a1")).toBe(15_000);
  });

  it("counts each fee once in lifetime net cash", () => {
    const accounts = createDemoAccounts(today);
    const expenses = createDemoExpenses(today, accounts);
    const fees = feesByAccount(expenses, new Set(accounts.map((a) => a.id)));
    const derived = accounts.map((a) => deriveAccount({ ...a, feesPaid: fees.get(a.id) ?? 0 }, today));
    const m = portfolioMetrics(derived, expenses, today, "all");
    const total = expenses.reduce((s, e) => s + e.amount, 0);
    expect(m.feesPaid + m.otherExpenses).toBe(total);
    expect(m.lifetimeNetCash).toBe(m.cashReceived - total);
  });
});
