import { describe, expect, it } from "vitest";
import { entityTypeFor } from "@/lib/data/audit";
import { buildWorkspace, bulkNames, mergeDailyRows, parsePayoutRules, type AccountRow, type DailyPnlRow, type ExpenseRow, type PayoutRow } from "@/lib/data/mappers";

const day = (over: Partial<DailyPnlRow>): DailyPnlRow => ({
  account_id: "a1",
  trade_date: "2026-11-02",
  net_pnl_cents: 10_000,
  trades: null,
  winning_trades: null,
  intraday_high_balance_cents: null,
  intraday_high_equity_cents: null,
  source: "manual",
  ...over,
});

const account = (over: Partial<AccountRow> = {}): AccountRow => ({
  id: "a1",
  user_id: "u1",
  nickname: "Eval 1",
  identifier: null,
  firm_name: "Topstep",
  plan_name: null,
  account_type: "sim_funded",
  platform: null,
  purchase_date: "2026-10-01",
  activation_date: null,
  account_size_cents: 5_000_000,
  starting_balance_cents: 5_000_000,
  highest_recorded_balance_cents: null,
  current_equity_cents: null,
  drawdown_method: "eod_trailing",
  max_drawdown_cents: 200_000,
  trailing_stops_at_cents: null,
  daily_loss_limit_cents: null,
  threshold_basis: "balance",
  withdrawal_resets_high_water: false,
  daily_loss_hard_breach: false,
  profit_target_cents: null,
  min_trading_days_to_pass: null,
  payout_rules: null,
  rule_version_id: null,
  marked_breached_at: null,
  archived_at: null,
  notes: null,
  data_source: "manual",
  updated_at: "2026-11-30T12:00:00Z",
  ...over,
});

describe("mergeDailyRows", () => {
  it("keeps the most authoritative source for a date instead of adding them", () => {
    const merged = mergeDailyRows([
      day({ source: "manual", net_pnl_cents: 5_000 }),
      day({ source: "csv_import", net_pnl_cents: 7_500 }),
      day({ source: "integration", net_pnl_cents: 8_000 }),
    ]);
    expect(merged.get("a1")).toHaveLength(1);
    expect(merged.get("a1")?.[0]?.netPnl).toBe(8_000);
  });

  it("does not let a manual row replace an import", () => {
    const merged = mergeDailyRows([day({ source: "csv_import", net_pnl_cents: 7_500 }), day({ source: "manual", net_pnl_cents: 1 })]);
    expect(merged.get("a1")?.[0]?.netPnl).toBe(7_500);
  });

  it("sorts each account's days by date and keeps accounts apart", () => {
    const merged = mergeDailyRows([
      day({ trade_date: "2026-11-05" }),
      day({ trade_date: "2026-11-03" }),
      day({ account_id: "a2", trade_date: "2026-11-04" }),
    ]);
    expect(merged.get("a1")?.map((d) => d.date)).toEqual(["2026-11-03", "2026-11-05"]);
    expect(merged.get("a2")).toHaveLength(1);
  });
});

describe("parsePayoutRules", () => {
  it("returns null for missing or malformed rules", () => {
    expect(parsePayoutRules(null)).toBeNull();
    expect(parsePayoutRules(undefined)).toBeNull();
    expect(parsePayoutRules({ minimumTradingDays: "ten" })).toBeNull();
  });
});

describe("buildWorkspace", () => {
  const expenses: ExpenseRow[] = [
    { id: "e1", account_id: "a1", category: "evaluation_fee", description: null, amount_cents: 9_900, incurred_on: "2026-10-01" },
    { id: "e2", account_id: "a1", category: "reset_fee", description: null, amount_cents: 4_900, incurred_on: "2026-10-10" },
    { id: "e3", account_id: null, category: "market_data", description: "CME data", amount_cents: 3_900, incurred_on: "2026-11-01" },
  ];
  const payouts: PayoutRow[] = [
    { id: "p1", account_id: "a1", payout_date: "2026-11-20", gross_amount_cents: 100_000, net_received_cents: 90_000, deducted_from_balance: true },
  ];

  it("sums an account's fee expenses into fees paid and returns every expense", () => {
    const ws = buildWorkspace([account()], [day({})], payouts, expenses);
    expect(ws.accounts[0]?.feesPaid).toBe(14_800);
    expect(ws.expenses.map((e) => e.id)).toEqual(["e1", "e2", "e3"]);
    expect(ws.expenses[0]?.accountId).toBe("a1");
    expect(ws.accounts[0]?.ledger.payouts[0]?.netReceived).toBe(90_000);
    expect(ws.accounts[0]?.ledger.days).toHaveLength(1);
  });

  it("maps status timestamps to flags and drops payout rules on evaluations", () => {
    const ws = buildWorkspace(
      [account({ account_type: "evaluation", payout_rules: { anything: true }, marked_breached_at: "2026-11-01T00:00:00Z", archived_at: "2026-11-02T00:00:00Z" })],
      [],
      [],
      [],
    );
    const a = ws.accounts[0];
    expect(a?.payoutRules).toBeNull();
    expect(a?.failed).toBe(true);
    expect(a?.archived).toBe(true);
  });
});

describe("bulkNames", () => {
  it("leaves a single account's names alone", () => {
    expect(bulkNames("Eval", "", 1)).toEqual([{ nickname: "Eval", identifier: null }]);
  });
  it("numbers a batch", () => {
    expect(bulkNames("Eval", "XFA", 3)).toEqual([
      { nickname: "Eval #1", identifier: "XFA-01" },
      { nickname: "Eval #2", identifier: "XFA-02" },
      { nickname: "Eval #3", identifier: "XFA-03" },
    ]);
    expect(bulkNames("Eval", "", 2).every((n) => n.identifier === null)).toBe(true);
  });
});

describe("entityTypeFor", () => {
  it("labels audit entries by their action prefix", () => {
    expect(entityTypeFor("account.update")).toBe("trading_account");
    expect(entityTypeFor("expense.delete")).toBe("expense");
    expect(entityTypeFor("rules.publish")).toBe("rule_version");
    expect(entityTypeFor("something.else")).toBeNull();
  });
});
