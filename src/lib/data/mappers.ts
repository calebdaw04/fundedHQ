import type { DataSource, DayRecord, IsoDate, PayoutRecord, PayoutRuleSet } from "@/lib/engine";
import type { Account, Expense, ExpenseCategory } from "@/lib/demo/model";
import { payoutRulesSchema, type AccountDraft } from "@/lib/validation/account";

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
}

/** Fee categories that belong to a specific account (rolled into the account's fees paid). */
export const ACCOUNT_FEE_CATEGORIES: ExpenseCategory[] = ["evaluation_fee", "activation_fee", "reset_fee", "monthly_account_fee"];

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
    feesPaid,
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
  const feesBy = new Map<string, number>();
  const general: Expense[] = [];
  for (const e of expenses) {
    if (e.account_id && ACCOUNT_FEE_CATEGORIES.includes(e.category)) {
      feesBy.set(e.account_id, (feesBy.get(e.account_id) ?? 0) + e.amount_cents);
    } else {
      general.push({ id: e.id, date: e.incurred_on, category: e.category, description: e.description ?? "", amount: e.amount_cents });
    }
  }
  return {
    accounts: accounts.map((a) => accountFromRows(a, days.get(a.id) ?? [], payoutsBy.get(a.id) ?? [], feesBy.get(a.id) ?? 0)),
    expenses: general,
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
