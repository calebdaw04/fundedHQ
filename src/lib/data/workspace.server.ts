import "server-only";
import type { createClient } from "@/lib/supabase/server";
import { buildWorkspace, type AccountRow, type DailyPnlRow, type ExpenseRow, type PayoutRow } from "./mappers";

type Supabase = Awaited<ReturnType<typeof createClient>>;

const ACCOUNT_COLUMNS =
  "id, user_id, nickname, identifier, firm_name, plan_name, account_type, platform, purchase_date, activation_date, account_size_cents, starting_balance_cents, highest_recorded_balance_cents, current_equity_cents, drawdown_method, max_drawdown_cents, trailing_stops_at_cents, daily_loss_limit_cents, threshold_basis, withdrawal_resets_high_water, daily_loss_hard_breach, profit_target_cents, min_trading_days_to_pass, payout_rules, marked_breached_at, archived_at, notes, data_source, updated_at";
const DAILY_COLUMNS = "account_id, trade_date, net_pnl_cents, trades, winning_trades, intraday_high_balance_cents, intraday_high_equity_cents, source";
const PAYOUT_COLUMNS = "id, account_id, payout_date, gross_amount_cents, net_received_cents, deducted_from_balance";
const EXPENSE_COLUMNS = "id, account_id, category, description, amount_cents, incurred_on";

/** Loads everything the workspace screens need for the signed-in user (RLS scopes it). */
export async function loadWorkspace(supabase: Supabase, accountId?: string) {
  let accountsQ = supabase.from("trading_accounts").select(ACCOUNT_COLUMNS).order("created_at");
  let dailyQ = supabase.from("daily_pnl").select(DAILY_COLUMNS);
  let payoutsQ = supabase.from("payouts").select(PAYOUT_COLUMNS).order("payout_date");
  let expensesQ = supabase.from("expenses").select(EXPENSE_COLUMNS);
  if (accountId) {
    accountsQ = accountsQ.eq("id", accountId);
    dailyQ = dailyQ.eq("account_id", accountId);
    payoutsQ = payoutsQ.eq("account_id", accountId);
    expensesQ = expensesQ.eq("account_id", accountId);
  }
  const [accounts, daily, payouts, expenses] = await Promise.all([accountsQ, dailyQ, payoutsQ, expensesQ]);
  for (const r of [accounts, daily, payouts, expenses]) {
    if (r.error) throw new Error(`Could not load your data: ${r.error.message}`);
  }
  return buildWorkspace(
    (accounts.data ?? []) as AccountRow[],
    (daily.data ?? []) as DailyPnlRow[],
    (payouts.data ?? []) as PayoutRow[],
    (expenses.data ?? []) as ExpenseRow[],
  );
}
