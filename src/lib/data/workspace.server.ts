import "server-only";
import type { createClient } from "@/lib/supabase/server";
import { buildWorkspace, receivedPayoutFromRow, ruleTemplateFromRow, type AccountRow, type DailyPnlRow, type ExpenseRow, type PayoutRow, type ReceivedPayoutRow, type RuleVersionRow } from "./mappers";
import type { RuleTemplate } from "@/lib/rules/template";

type Supabase = Awaited<ReturnType<typeof createClient>>;

const ACCOUNT_COLUMNS =
  "id, user_id, nickname, identifier, firm_name, plan_name, account_type, platform, purchase_date, activation_date, account_size_cents, starting_balance_cents, highest_recorded_balance_cents, current_equity_cents, drawdown_method, max_drawdown_cents, trailing_stops_at_cents, daily_loss_limit_cents, threshold_basis, withdrawal_resets_high_water, daily_loss_hard_breach, profit_target_cents, min_trading_days_to_pass, payout_rules, evaluation_consistency, rule_version_id, marked_breached_at, archived_at, notes, data_source, updated_at";
const DAILY_COLUMNS = "account_id, trade_date, net_pnl_cents, trades, winning_trades, intraday_high_balance_cents, intraday_high_equity_cents, source";
const PAYOUT_COLUMNS = "id, account_id, payout_date, gross_amount_cents, net_received_cents, deducted_from_balance";
// "*" so databases that haven't run the email forwarding migration (firm_name, source) still load.
const EXPENSE_COLUMNS = "*";
const RECEIVED_PAYOUT_COLUMNS = "id, firm_name, received_on, amount_cents, source, note";

/**
 * Loads everything the workspace screens need. With the user's own client, RLS
 * scopes it. With the service-role client (cron jobs), pass `userId`: every
 * query is then filtered to that user explicitly.
 */
export async function loadWorkspace(supabase: Supabase, accountId?: string, userId?: string) {
  let accountsQ = supabase.from("trading_accounts").select(ACCOUNT_COLUMNS).order("created_at");
  let dailyQ = supabase.from("daily_pnl").select(DAILY_COLUMNS);
  let payoutsQ = supabase.from("payouts").select(PAYOUT_COLUMNS).order("payout_date");
  let expensesQ = supabase.from("expenses").select(EXPENSE_COLUMNS);
  if (userId) {
    accountsQ = accountsQ.eq("user_id", userId);
    dailyQ = dailyQ.eq("user_id", userId);
    payoutsQ = payoutsQ.eq("user_id", userId);
    expensesQ = expensesQ.eq("user_id", userId);
  }
  if (accountId) {
    accountsQ = accountsQ.eq("id", accountId);
    dailyQ = dailyQ.eq("account_id", accountId);
    payoutsQ = payoutsQ.eq("account_id", accountId);
    expensesQ = expensesQ.eq("account_id", accountId);
  }
  // Cash received outside account ledgers (forwarded payout emails) is user-level, not per account.
  let receivedQ = supabase.from("received_payouts").select(RECEIVED_PAYOUT_COLUMNS).order("received_on");
  if (userId) receivedQ = receivedQ.eq("user_id", userId);
  const [accounts, daily, payouts, expenses, received] = await Promise.all([accountsQ, dailyQ, payoutsQ, expensesQ, accountId ? Promise.resolve({ data: [], error: null }) : receivedQ]);
  for (const r of [accounts, daily, payouts, expenses]) {
    if (r.error) throw new Error(`Could not load your data: ${r.error.message}`);
  }
  // Older databases may not have the table yet; treat that as no received payouts.
  if (received.error) console.error("[received payouts]", received.error.message);
  return {
    ...buildWorkspace(
      (accounts.data ?? []) as AccountRow[],
      (daily.data ?? []) as DailyPnlRow[],
      (payouts.data ?? []) as PayoutRow[],
      (expenses.data ?? []) as ExpenseRow[],
    ),
    receivedPayouts: ((received.error ? [] : received.data ?? []) as ReceivedPayoutRow[]).map(receivedPayoutFromRow),
  };
}

export const RULE_VERSION_COLUMNS =
  "id, firm_id, plan_id, account_type, version, effective_date, purchased_from, purchased_to, drawdown, payout, profit_target_cents, min_trading_days_to_pass, news_trading_restriction, position_limit, source_url, last_verified_on, verification, status, prop_firms(name), firm_plans(name, account_size_cents)";

/**
 * Rule templates. Everyone sees published versions; admins (by RLS) also see
 * drafts and archived versions, so callers filter by status as needed.
 */
export async function loadRuleTemplates(supabase: Supabase, opts: { publishedOnly: boolean }): Promise<RuleTemplate[]> {
  let q = supabase.from("rule_versions").select(RULE_VERSION_COLUMNS).order("effective_date", { ascending: false });
  if (opts.publishedOnly) q = q.eq("status", "published");
  const { data, error } = await q;
  if (error) {
    console.error("[rule templates]", error.message);
    return [];
  }
  return ((data ?? []) as unknown as RuleVersionRow[]).map(ruleTemplateFromRow);
}
