import type { DataSource, DayRecord, IsoDate, PayoutRecord, PayoutRuleSet } from "@/lib/engine";
import { ACCOUNT_FEE_CATEGORIES, feesByAccount, type Account, type Expense, type ExpenseCategory, type ReceivedPayout } from "@/lib/demo/model";
import { evaluationConsistencySchema, payoutRulesSchema, type AccountDraft } from "@/lib/validation/account";
import { readStoredDrawdown } from "@/lib/validation/rules";
import type { RuleTemplate } from "@/lib/rules/template";

/** Rows as returned by Supabase (snake_case, cents as numbers). */
export interface AccountRow {
  id: string;
  user_id: string;
  nickname: string;
  identifier: string | null;
  firm_name: string;
  plan_name: string | null;
  account_type: Account["type"];
  platform: string | null;
  purchase_date: string | null;
  activation_date: string | null;
  account_size_cents: number;
  starting_balance_cents: number;
  highest_recorded_balance_cents: number | null;
  current_equity_cents: number | null;
  drawdown_method: Account["drawdownRules"]["method"];
  max_drawdown_cents: number;
  trailing_stops_at_cents: number | null;
  daily_loss_limit_cents: number | null;
  threshold_basis: Account["drawdownRules"]["basis"];
  withdrawal_resets_high_water: boolean;
  daily_loss_hard_breach: boolean;
  profit_target_cents: number | null;
  min_trading_days_to_pass: number | null;
  payout_rules: unknown;
  evaluation_consistency?: unknown;
  rule_version_id: string | null;
  marked_breached_at: string | null;
  archived_at: string | null;
  notes: string | null;
  data_source: DataSource;
  updated_at: string;
}

export interface DailyPnlRow {
  account_id: string;
  trade_date: string;
  net_pnl_cents: number;
  trades: number | null;
  winning_trades: number | null;
  intraday_high_balance_cents: number | null;
  intraday_high_equity_cents: number | null;
  source: DataSource;
}

export interface PayoutRow {
  id: string;
  account_id: string;
  payout_date: string;
  gross_amount_cents: number;
  net_received_cents: number | null;
  deducted_from_balance: boolean;
}

export interface ExpenseRow {
  id: string;
  account_id: string | null;
  category: ExpenseCategory;
  description: string | null;
  amount_cents: number;
  incurred_on: string;
  firm_name?: string | null;
  source?: "manual" | "email" | "bank" | null;
}

export interface ReceivedPayoutRow {
  id: string;
  firm_name: string;
  received_on: string;
  amount_cents: number;
  source: "manual" | "email" | "bank";
  note: string | null;
}

export function receivedPayoutFromRow(r: ReceivedPayoutRow): ReceivedPayout {
  return { id: r.id, date: r.received_on, firm: r.firm_name, amount: r.amount_cents, source: r.source, note: r.note ?? "" };
}

export { ACCOUNT_FEE_CATEGORIES };

export function expenseFromRow(e: ExpenseRow): Expense {
  return { id: e.id, date: e.incurred_on, category: e.category, description: e.description ?? "", amount: e.amount_cents, accountId: e.account_id, firm: e.firm_name ?? null, source: e.source ?? "manual" };
}

const SOURCE_PRIORITY: Record<DataSource, number> = { integration: 3, csv_import: 2, manual: 1, demo: 0 };

/**
 * One record per account and date. When a date has rows from several sources,
 * the most authoritative wins (integration > CSV import > manual), so imported
 * and manually entered data are never added together.
 */
export function mergeDailyRows(rows: readonly DailyPnlRow[]): Map<string, DayRecord[]> {
  const best = new Map<string, DailyPnlRow>();
  for (const r of rows) {
    const key = `${r.account_id}|${r.trade_date}`;
    const current = best.get(key);
    if (!current || SOURCE_PRIORITY[r.source] > SOURCE_PRIORITY[current.source]) best.set(key, r);
  }
  const byAccount = new Map<string, DayRecord[]>();
  for (const r of best.values()) {
    const list = byAccount.get(r.account_id) ?? [];
    list.push({
      date: r.trade_date,
      netPnl: r.net_pnl_cents,
      trades: r.trades,
      winningTrades: r.winning_trades,
      intradayHighBalance: r.intraday_high_balance_cents,
      intradayHighEquity: r.intraday_high_equity_cents,
      source: r.source,
    });
    byAccount.set(r.account_id, list);
  }
  for (const list of byAccount.values()) list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return byAccount;
}

/** Stored payout rules, validated. Invalid JSON becomes null ("no rules on record"). */
export function parsePayoutRules(value: unknown): PayoutRuleSet | null {
  if (value === null || value === undefined) return null;
  const parsed = payoutRulesSchema.safeParse(value);
  return parsed.success ? (parsed.data as PayoutRuleSet) : null;
}

/** Stored evaluation consistency, validated. Anything invalid is treated as unknown. */
export function parseEvaluationConsistency(value: unknown): Account["evaluationConsistency"] {
  if (value === null || value === undefined) return null;
  const parsed = evaluationConsistencySchema.safeParse(value);
  return parsed.success ? (parsed.data as Account["evaluationConsistency"]) : null;
}

export function accountFromRows(
  row: AccountRow,
  days: DayRecord[],
  payouts: PayoutRow[],
  feesPaid: number,
): Account {
  const ledgerPayouts: PayoutRecord[] = payouts.map((p) => ({
    id: p.id,
    date: p.payout_date,
    grossAmount: p.gross_amount_cents,
    netReceived: p.net_received_cents,
    deductedFromBalance: p.deducted_from_balance,
  }));
  return {
    id: row.id,
    nickname: row.nickname,
    identifier: row.identifier ?? "",
    firm: row.firm_name,
    plan: row.plan_name ?? "",
    type: row.account_type,
    platform: row.platform ?? "",
    purchaseDate: row.purchase_date ?? row.updated_at.slice(0, 10),
    activationDate: row.activation_date,
    accountSize: row.account_size_cents,
    ledger: {
      startingBalance: row.starting_balance_cents,
      highestRecordedBalance: row.highest_recorded_balance_cents,
      currentEquity: row.current_equity_cents,
      days,
      payouts: ledgerPayouts,
    },
    drawdownRules: {
      method: row.drawdown_method,
      maxDrawdown: row.max_drawdown_cents,
      trailingStopsAt: row.trailing_stops_at_cents,
      dailyLossLimit: row.daily_loss_limit_cents,
      basis: row.threshold_basis,
      withdrawalResetsHighWater: row.withdrawal_resets_high_water,
      dailyLossHardBreach: row.daily_loss_hard_breach,
    },
    payoutRules: row.account_type === "evaluation" ? null : parsePayoutRules(row.payout_rules),
    profitTarget: row.profit_target_cents,
    minTradingDaysToPass: row.min_trading_days_to_pass,
    evaluationConsistency: row.account_type === "evaluation" ? parseEvaluationConsistency(row.evaluation_consistency) : null,
    feesPaid,
    ruleVersionId: row.rule_version_id ?? null,
    failed: row.marked_breached_at !== null,
    archived: row.archived_at !== null,
    notes: row.notes ?? "",
    dataSource: row.data_source,
    updatedAt: row.updated_at,
  };
}

/** Build the workspace from raw rows (pure, so it can be unit tested). */
export function buildWorkspace(
  accounts: AccountRow[],
  daily: DailyPnlRow[],
  payouts: PayoutRow[],
  expenses: ExpenseRow[],
): { accounts: Account[]; expenses: Expense[] } {
  const days = mergeDailyRows(daily);
  const payoutsBy = new Map<string, PayoutRow[]>();
  for (const p of payouts) payoutsBy.set(p.account_id, [...(payoutsBy.get(p.account_id) ?? []), p]);
  // Every expense is returned; an account's fees paid is the sum of its fee expenses.
  const all = expenses.map(expenseFromRow);
  const feesBy = feesByAccount(all, new Set(accounts.map((a) => a.id)));
  return {
    accounts: accounts.map((a) => accountFromRows(a, days.get(a.id) ?? [], payoutsBy.get(a.id) ?? [], feesBy.get(a.id) ?? 0)),
    expenses: all,
  };
}

/** Insert row for a new account from a validated draft. */
export function draftToRow(draft: AccountDraft, userId: string, overrides: { nickname?: string; identifier?: string | null } = {}) {
  const identifier = overrides.identifier !== undefined ? overrides.identifier : draft.identifier || null;
  return {
    user_id: userId,
    nickname: overrides.nickname ?? draft.nickname,
    identifier,
    firm_name: draft.firm,
    plan_name: draft.plan || null,
    account_type: draft.type,
    platform: draft.platform || null,
    purchase_date: draft.purchaseDate,
    activation_date: draft.activationDate,
    account_size_cents: draft.accountSize,
    starting_balance_cents: draft.startingBalance,
    drawdown_method: draft.drawdownRules.method,
    max_drawdown_cents: draft.drawdownRules.maxDrawdown,
    trailing_stops_at_cents: draft.drawdownRules.trailingStopsAt,
    daily_loss_limit_cents: draft.drawdownRules.dailyLossLimit,
    threshold_basis: draft.drawdownRules.basis,
    withdrawal_resets_high_water: draft.drawdownRules.withdrawalResetsHighWater,
    daily_loss_hard_breach: draft.drawdownRules.dailyLossHardBreach,
    profit_target_cents: draft.profitTarget,
    min_trading_days_to_pass: draft.minTradingDaysToPass,
    payout_rules: draft.payoutRules,
    evaluation_consistency: draft.type === "evaluation" ? (draft.evaluationConsistency ?? null) : null,
    rule_version_id: draft.ruleVersionId ?? null,
    notes: draft.notes || null,
    data_source: "manual" as const,
  };
}

/** Names and identifiers for a batch of identical accounts ("Eval #1", "XFA-01"). */
export function bulkNames(nickname: string, identifier: string, count: number): { nickname: string; identifier: string | null }[] {
  if (count === 1) return [{ nickname, identifier: identifier || null }];
  return Array.from({ length: count }, (_, i) => ({
    nickname: `${nickname} #${i + 1}`.slice(0, 80),
    identifier: identifier ? `${identifier}-${String(i + 1).padStart(2, "0")}`.slice(0, 80) : null,
  }));
}

export function isIsoDate(v: string): v is IsoDate {
  return /^\d{4}-\d{2}-\d{2}$/.test(v);
}

/* Rule templates ------------------------------------------------------------ */

export interface RuleVersionRow {
  id: string;
  firm_id: string;
  plan_id: string | null;
  account_type: Account["type"];
  version: number;
  effective_date: string;
  purchased_from: string | null;
  purchased_to: string | null;
  drawdown: unknown;
  payout: unknown;
  profit_target_cents: number | null;
  min_trading_days_to_pass: number | null;
  news_trading_restriction: string | null;
  position_limit: string | null;
  source_url: string | null;
  last_verified_on: string | null;
  verification: RuleTemplate["verificationStatus"];
  status: RuleTemplate["status"];
  prop_firms: { name: string } | null;
  firm_plans: { name: string; account_size_cents: number | null } | null;
}

export function ruleTemplateFromRow(r: RuleVersionRow): RuleTemplate {
  const payout = r.account_type === "evaluation" ? null : parsePayoutRules(r.payout);
  return {
    id: r.id,
    firmId: r.firm_id,
    planId: r.plan_id,
    firmName: r.prop_firms?.name ?? "Unknown firm",
    planName: r.firm_plans?.name ?? "All plans",
    accountSize: r.firm_plans?.account_size_cents ?? null,
    accountType: r.account_type,
    version: r.version,
    effectiveDate: r.effective_date,
    purchasedFrom: r.purchased_from,
    purchasedTo: r.purchased_to,
    drawdown: readStoredDrawdown(r.drawdown) as RuleTemplate["drawdown"],
    payout: payout ?? {},
    profitTarget: r.profit_target_cents,
    minTradingDaysToPass: r.min_trading_days_to_pass,
    newsTradingRestriction: r.news_trading_restriction,
    positionLimit: r.position_limit,
    sourceUrl: r.source_url,
    lastVerifiedDate: r.last_verified_on,
    verificationStatus: r.verification,
    status: r.status,
  };
}
