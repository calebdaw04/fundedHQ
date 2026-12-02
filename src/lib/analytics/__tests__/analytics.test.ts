import { describe, expect, it } from "vitest";
import type { DayRecord, PayoutRuleSet } from "@/lib/engine";
import { deriveAccount, type Account, type Expense } from "@/lib/demo/model";
import {
  calendarEvents,
  calendarMonth,
  cashflow,
  centsToCsv,
  combineDays,
  csvCell,
  dayStats,
  filterAccounts,
  firmLifetime,
  shiftMonth,
  toCsv,
  UNLINKED,
} from "@/lib/analytics";

const today = "2026-12-01";

function acct(id: string, over: Partial<Account> = {}, days: DayRecord[] = []): Account {
  return {
    id,
    nickname: id.toUpperCase(),
    identifier: "",
    firm: "Topstep",
    plan: "",
    type: "sim_funded",
    platform: "",
    purchaseDate: "2026-10-01",
    activationDate: null,
    accountSize: 5_000_000,
    ledger: { startingBalance: 5_000_000, days, payouts: [] },
    drawdownRules: { method: "static", maxDrawdown: 200_000, trailingStopsAt: null, dailyLossLimit: null, basis: "balance", withdrawalResetsHighWater: false, dailyLossHardBreach: false },
    payoutRules: null,
    profitTarget: null,
    minTradingDaysToPass: null,
    feesPaid: 0,
    ruleVersionId: null,
    failed: false,
    archived: false,
    notes: "",
    dataSource: "manual",
    updatedAt: `${today}T00:00:00Z`,
    ...over,
  };
}
const day = (date: string, netPnl: number, trades?: number, winningTrades?: number): DayRecord => ({ date, netPnl, trades, winningTrades, source: "manual" });

describe("combineDays and filterAccounts", () => {
  const a = deriveAccount(acct("a", {}, [day("2026-11-02", 10_000, 4, 3), day("2026-11-03", -5_000)]), today);
  const b = deriveAccount(acct("b", { firm: "Apex Trader Funding", type: "evaluation" }, [day("2026-11-02", 2_000, 2, 1)]), today);
  const gone = deriveAccount(acct("c", { archived: true }, [day("2026-11-02", 99_900)]), today);

  it("sums accounts per date and keeps trade counts only where reported", () => {
    const days = combineDays([a, b]);
    expect(days.map((d) => d.date)).toEqual(["2026-11-02", "2026-11-03"]);
    expect(days[0]?.pnl).toBe(12_000);
    expect(days[0]?.trades).toBe(6);
    expect(days[0]?.winningTrades).toBe(4);
    expect(days[1]?.trades).toBeNull();
    expect(days[0]?.accounts).toHaveLength(2);
  });

  it("filters by firm, type and status", () => {
    expect(filterAccounts([a, b, gone]).map((d) => d.account.id)).toEqual(["a", "b"]);
    expect(filterAccounts([a, b, gone], { includeInactive: true })).toHaveLength(3);
    expect(filterAccounts([a, b], { firm: "Apex Trader Funding" }).map((d) => d.account.id)).toEqual(["b"]);
    expect(filterAccounts([a, b], { type: "funded" }).map((d) => d.account.id)).toEqual(["a"]);
    expect(filterAccounts([a, b, gone], { accountId: "c" })).toHaveLength(1);
  });
});

describe("dayStats", () => {
  const d = (date: string, pnl: number, trades: number | null = null, winningTrades: number | null = null) => ({ date, pnl, trades, winningTrades, accounts: [] });

  it("handles no days", () => {
    const s = dayStats([]);
    expect(s.tradingDays).toBe(0);
    expect(s.dayWinRateBps).toBeNull();
    expect(s.profitFactor).toBeNull();
    expect(s.bestDay).toBeNull();
    expect(s.trades).toBeNull();
  });

  it("computes win rate, averages, profit factor, drawdown and streaks", () => {
    // Mon..Fri then Mon: +300, +100, -200, 0, -100, +400
    const s = dayStats([d("2026-11-02", 30_000, 3, 2), d("2026-11-03", 10_000), d("2026-11-04", -20_000, 2, 0), d("2026-11-05", 0), d("2026-11-06", -10_000), d("2026-11-09", 40_000)]);
    expect(s.totalPnl).toBe(50_000);
    expect(s.winDays).toBe(3);
    expect(s.lossDays).toBe(2);
    expect(s.breakevenDays).toBe(1);
    expect(s.dayWinRateBps).toBe(5_000);
    expect(s.avgWinDay).toBe(26_667);
    expect(s.avgLossDay).toBe(-15_000);
    expect(s.profitFactor).toBe(80_000 / 30_000);
    expect(s.bestDay?.date).toBe("2026-11-09");
    expect(s.worstDay?.pnl).toBe(-20_000);
    // Peak 40,000 after day 2; trough 10,000 after day 5 → 30,000.
    expect(s.maxDrawdown).toBe(30_000);
    expect(s.longestWinStreak).toBe(2);
    expect(s.longestLossStreak).toBe(1);
    expect(s.trades).toBe(5);
    expect(s.tradeWinRateBps).toBe(4_000);
    expect(s.daysWithTradeCounts).toBe(2);
    expect(s.byWeekday).toHaveLength(5);
    expect(s.byWeekday[0]?.pnl).toBe(70_000);
    expect(s.byMonth).toHaveLength(1);
  });

  it("has no profit factor without losing days", () => {
    expect(dayStats([d("2026-11-02", 5_000)]).profitFactor).toBeNull();
  });
});

describe("calendar", () => {
  it("builds a Monday-first grid with totals", () => {
    const days = [
      { date: "2026-11-02", pnl: 10_000, trades: 3, winningTrades: 2, accounts: [] },
      { date: "2026-11-30", pnl: -4_000, trades: null, winningTrades: null, accounts: [] },
      { date: "2026-12-01", pnl: 1, trades: null, winningTrades: null, accounts: [] },
    ];
    const m = calendarMonth("2026-11", days, []);
    // Nov 2026 starts on a Sunday → 6 leading days; 30 days → 6 weeks.
    expect(m.weeks[0]?.cells[0]?.date).toBe("2026-10-26");
    expect(m.weeks[0]?.cells[6]?.date).toBe("2026-11-01");
    expect(m.weeks).toHaveLength(6);
    expect(m.pnl).toBe(6_000);
    expect(m.winDays).toBe(1);
    expect(m.lossDays).toBe(1);
    expect(m.trades).toBe(3);
    const lastWeek = m.weeks.at(-1)!;
    expect(lastWeek.cells[1]?.inMonth).toBe(false);
    expect(lastWeek.cells[1]?.day).toBeNull();
    expect(lastWeek.pnl).toBe(-4_000);
  });

  it("shifts months across years", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
  });

  it("lists recorded events and labels payout estimates", () => {
    const a = acct("a", { activationDate: "2026-11-05" });
    a.ledger.payouts = [{ id: "p", date: "2026-11-20", grossAmount: 100_000, netReceived: 90_000, deductedFromBalance: true }];
    const expenses: Expense[] = [
      { id: "e1", date: "2026-11-01", category: "platform_subscription", description: "Charts", amount: 5_000, accountId: null },
      { id: "e2", date: "2026-10-01", category: "evaluation_fee", description: "", amount: 9_900, accountId: "a" },
    ];
    const ev = calendarEvents([deriveAccount(a, today)], expenses, false);
    expect(ev.map((e) => e.kind).sort()).toEqual(["activation", "fee", "payout", "purchase"]);
    expect(calendarEvents([deriveAccount(a, today)], expenses, true).some((e) => e.kind === "renewal")).toBe(true);
  });
});

describe("cashflow", () => {
  const split: PayoutRuleSet = {
    profitSplitBps: 9_000, minPayout: null, maxPayout: null, requiredTradingDays: null, requiredWinningDays: null, minWinningDayProfit: null,
    payoutFrequencyDays: null, consistency: null, safetyBuffer: null, maxPayoutCount: null, countsResetAfterPayout: false,
  };
  const withSplit = acct("a", { payoutRules: split, firm: "Topstep" });
  withSplit.ledger.payouts = [
    { id: "p1", date: "2026-10-15", grossAmount: 100_000, netReceived: 85_000, deductedFromBalance: true },
    { id: "p2", date: "2026-11-15", grossAmount: 100_000, netReceived: null, deductedFromBalance: true },
  ];
  const noSplit = acct("b", { firm: "Apex Trader Funding" });
  noSplit.ledger.payouts = [{ id: "p3", date: "2026-11-20", grossAmount: 50_000, netReceived: null, deductedFromBalance: true }];
  const expenses: Expense[] = [
    { id: "e1", date: "2026-10-01", category: "evaluation_fee", description: "", amount: 20_000, accountId: "a" },
    { id: "e2", date: "2026-11-01", category: "market_data", description: "", amount: 5_000, accountId: null },
    { id: "e3", date: "2026-11-02", category: "trade_copier", description: "", amount: 3_000, accountId: "b" },
  ];
  const derived = [deriveAccount(withSplit, today), deriveAccount(noSplit, today)];

  it("separates recorded, estimated and unknown cash and counts every cost once", () => {
    const c = cashflow(derived, expenses, { includeUnlinkedCosts: true });
    expect(c.grossPayouts).toBe(250_000);
    expect(c.cashReceived).toBe(85_000 + 90_000);
    expect(c.estimatedPayouts).toBe(1);
    expect(c.unknownPayouts).toBe(1);
    expect(c.accountFees).toBe(20_000);
    expect(c.otherCosts).toBe(8_000);
    expect(c.netCash).toBe(175_000 - 28_000);
    expect(c.returnOnCostsBps).toBe(Math.round((147_000 * 10_000) / 28_000));
    expect(c.byMonth.map((m) => m.key)).toEqual(["2026-10", "2026-11"]);
    expect(c.byFirm.find((f) => f.key === UNLINKED)?.costs).toBe(5_000);
    expect(c.byCategory.map((x) => x.category)).toEqual(["evaluation_fee", "market_data", "trade_copier"]);
  });

  it("leaves out unlinked costs for account-scoped views and respects dates", () => {
    const c = cashflow(derived, expenses, { includeUnlinkedCosts: false, from: "2026-11-01" });
    expect(c.totalCosts).toBe(3_000);
    expect(c.payoutCount).toBe(2);
  });

  it("has no return on costs without costs", () => {
    expect(cashflow(derived, [], { includeUnlinkedCosts: true }).returnOnCostsBps).toBeNull();
  });

  it("totals lifetime spend and payouts per firm, leaving out unlinked costs", () => {
    const activation: Expense = { id: "e4", date: "2025-01-01", category: "activation_fee", description: "", amount: 14_900, accountId: "a" };
    const reset: Expense = { id: "e5", date: "2026-11-03", category: "reset_fee", description: "", amount: 8_000, accountId: "a" };
    const firms = firmLifetime(derived, [...expenses, activation, reset]);
    expect(firms.map((f) => f.firm)).toEqual(["Topstep", "Apex Trader Funding"]);
    const topstep = firms[0]!;
    expect(topstep).toMatchObject({ accounts: 1, evaluationFees: 20_000, activationFees: 14_900, resetAndMonthlyFees: 8_000, otherCosts: 0, totalSpent: 42_900 });
    expect(topstep).toMatchObject({ payoutCount: 2, grossPayouts: 200_000, cashReceived: 175_000, estimatedPayouts: 1, net: 175_000 - 42_900 });
    const apex = firms[1]!;
    expect(apex).toMatchObject({ otherCosts: 3_000, totalSpent: 3_000, cashReceived: 0, unknownPayouts: 1, net: -3_000 });
  });

  it("adds fees tagged with a firm and cash received from forwarded payout emails", () => {
    const tagged: Expense = { id: "e6", date: "2026-11-04", category: "evaluation_fee", description: "", amount: 4_900, accountId: null, firm: "Bulenox", source: "email" };
    const received = [{ id: "r1", date: "2026-11-10", firm: "Bulenox", amount: 60_000, source: "email" as const, note: "" }];
    const bulenox = firmLifetime(derived, [...expenses, tagged], received).find((f) => f.firm === "Bulenox")!;
    expect(bulenox).toMatchObject({ accounts: 0, evaluationFees: 4_900, payoutCount: 1, emailPayouts: 1, cashReceived: 60_000, net: 55_100 });
    const c = cashflow(derived, [...expenses, tagged], { includeUnlinkedCosts: true, receivedPayouts: received });
    expect(c.cashReceived).toBe(175_000 + 60_000);
    expect(c.byFirm.find((f) => f.key === "Bulenox")).toMatchObject({ cashReceived: 60_000, costs: 4_900 });
  });
});

describe("CSV export", () => {
  it("formats cents and escapes cells", () => {
    expect(centsToCsv(123_456)).toBe("1234.56");
    expect(centsToCsv(-5)).toBe("-0.05");
    expect(centsToCsv(null)).toBe("");
    expect(csvCell('a "b", c')).toBe('"a ""b"", c"');
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell("-12.50")).toBe("-12.50");
    expect(csvCell(-3)).toBe("-3");
    expect(toCsv([["a", 1], ["b", null]])).toBe("a,1\r\nb,\r\n");
  });
});
