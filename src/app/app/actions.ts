"use server";

import { revalidatePath } from "next/cache";
import { replayLedger } from "@/lib/engine";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { ACCOUNT_LIMIT_MESSAGE, audit, createAccounts, dbError } from "@/lib/data/accounts.server";
import { loadEntitlements } from "@/lib/data/entitlements.server";
import { can } from "@/lib/billing/plans";
import { loadWorkspace } from "@/lib/data/workspace.server";
import { draftToRow } from "@/lib/data/mappers";
import {
  accountDraftSchema,
  accountIdSchema,
  balanceEntrySchema,
  bulkCountSchema,
  dayEntrySchema,
  latestAllowedDate,
  payoutEntrySchema,
} from "@/lib/validation/account";
import type { ActionResult } from "@/lib/validation/result";

/*
 * Every action re-checks the signed-in user and validates its input here on
 * the server. Row-level security in the database is the final guard: a user
 * can only ever touch their own rows.
 */

const SIGNED_OUT: ActionResult = { ok: false, error: "Your session has ended. Sign in again." };
const NOT_FOUND: ActionResult = { ok: false, error: "That account no longer exists." };
const FUTURE_DATE: ActionResult = { ok: false, error: "Pick a date that isn’t in the future." };

async function session() {
  if (!isSupabaseConfigured()) return null;
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return data.user ? { supabase, user: data.user } : null;
}

function invalid(message = "Some of the details aren’t valid. Check the form and try again."): ActionResult {
  return { ok: false, error: message };
}

function saved(): ActionResult {
  revalidatePath("/app", "layout");
  return { ok: true };
}

export async function addAccountsAction(draftInput: unknown, countInput: unknown): Promise<ActionResult> {
  const s = await session();
  if (!s) return SIGNED_OUT;
  const draft = accountDraftSchema.safeParse(draftInput);
  if (!draft.success) return invalid(draft.error.issues[0]?.message);
  const count = bulkCountSchema.safeParse(countInput);
  if (!count.success) return invalid(count.error.issues[0]?.message);
  // Plan checks (the database enforces the account limit too).
  const ent = await loadEntitlements(s.supabase, s.user.id);
  if (count.data > 1 && !can(ent, "bulk")) return invalid("Adding several identical accounts at once is part of the Elite plan. Add them one at a time, or upgrade under Billing.");
  if (ent.accountLimit !== null) {
    const { count: active } = await s.supabase.from("trading_accounts").select("id", { count: "exact", head: true }).is("archived_at", null);
    if ((active ?? 0) + count.data > ent.accountLimit) return invalid(ACCOUNT_LIMIT_MESSAGE);
  }
  const result = await createAccounts(s.supabase, s.user.id, draft.data, count.data);
  return result.ok ? saved() : result;
}

export async function updateAccountAction(idInput: unknown, draftInput: unknown): Promise<ActionResult> {
  const s = await session();
  if (!s) return SIGNED_OUT;
  const id = accountIdSchema.safeParse(idInput);
  const draft = accountDraftSchema.safeParse(draftInput);
  if (!id.success) return NOT_FOUND;
  if (!draft.success) return invalid(draft.error.issues[0]?.message);
  // user_id and data_source are left unchanged.
  const { user_id: _userId, data_source: _source, ...changes } = draftToRow(draft.data, s.user.id);
  void _userId;
  void _source;
  const { data, error } = await s.supabase.from("trading_accounts").update(changes).eq("id", id.data).select("id");
  if (error) return dbError(error);
  if (!data?.length) return NOT_FOUND;
  await audit(s.supabase, s.user.id, "account.update", id.data);
  return saved();
}

/** Days with imported or integration data take priority over manual entries for that date. */
async function importedDayExists(supabase: Awaited<ReturnType<typeof createClient>>, accountId: string, date: string) {
  const { data } = await supabase
    .from("daily_pnl")
    .select("source")
    .eq("account_id", accountId)
    .eq("trade_date", date)
    .neq("source", "manual")
    .limit(1);
  return Boolean(data?.length);
}

export async function logDayAction(accountId: unknown, date: unknown, netPnl: unknown): Promise<ActionResult> {
  const s = await session();
  if (!s) return SIGNED_OUT;
  const parsed = dayEntrySchema.safeParse({ accountId, date, netPnl });
  if (!parsed.success) return invalid(parsed.error.issues[0]?.message);
  const { data: entry } = parsed;
  if (entry.date > latestAllowedDate()) return FUTURE_DATE;
  if (await importedDayExists(s.supabase, entry.accountId, entry.date)) {
    return invalid("That day already has imported data, which takes priority over manual entries. Re-import to change it.");
  }
  const { error } = await s.supabase.from("daily_pnl").upsert(
    { account_id: entry.accountId, user_id: s.user.id, trade_date: entry.date, net_pnl_cents: entry.netPnl, source: "manual" },
    { onConflict: "account_id,trade_date,source" },
  );
  if (error) return dbError(error);
  await s.supabase.from("trading_accounts").update({ last_data_at: new Date().toISOString() }).eq("id", entry.accountId);
  return saved();
}

export async function setBalanceAction(accountId: unknown, date: unknown, balance: unknown): Promise<ActionResult> {
  const s = await session();
  if (!s) return SIGNED_OUT;
  const parsed = balanceEntrySchema.safeParse({ accountId, date, balance });
  if (!parsed.success) return invalid(parsed.error.issues[0]?.message);
  const { data: entry } = parsed;
  if (entry.date > latestAllowedDate()) return FUTURE_DATE;
  if (await importedDayExists(s.supabase, entry.accountId, entry.date)) {
    return invalid("That day already has imported data, which takes priority over manual entries. Re-import to change it.");
  }

  // Work out the current balance on the server rather than trusting the browser.
  const workspace = await loadWorkspace(s.supabase, entry.accountId);
  const account = workspace.accounts[0];
  if (!account) return NOT_FOUND;
  const current = replayLedger(account.ledger).balance;
  const existing = account.ledger.days.find((d) => d.date === entry.date && d.source === "manual")?.netPnl ?? 0;
  const { error } = await s.supabase.from("daily_pnl").upsert(
    { account_id: entry.accountId, user_id: s.user.id, trade_date: entry.date, net_pnl_cents: existing + (entry.balance - current), source: "manual" },
    { onConflict: "account_id,trade_date,source" },
  );
  if (error) return dbError(error);
  await s.supabase.from("trading_accounts").update({ last_data_at: new Date().toISOString() }).eq("id", entry.accountId);
  return saved();
}

export async function recordPayoutAction(accountId: unknown, payout: unknown): Promise<ActionResult> {
  const s = await session();
  if (!s) return SIGNED_OUT;
  const p = (payout ?? {}) as Record<string, unknown>;
  const parsed = payoutEntrySchema.safeParse({ accountId, date: p.date, grossAmount: p.grossAmount, netReceived: p.netReceived ?? null });
  if (!parsed.success) return invalid(parsed.error.issues[0]?.message);
  const { data: entry } = parsed;
  if (entry.date > latestAllowedDate()) return FUTURE_DATE;
  const { data: acct } = await s.supabase.from("trading_accounts").select("account_type").eq("id", entry.accountId).maybeSingle();
  if (!acct) return NOT_FOUND;
  if ((acct as { account_type: string }).account_type === "evaluation") return invalid("Evaluation accounts don’t have payouts.");
  const { data, error } = await s.supabase
    .from("payouts")
    .insert({
      account_id: entry.accountId,
      user_id: s.user.id,
      payout_date: entry.date,
      gross_amount_cents: entry.grossAmount,
      net_received_cents: entry.netReceived,
      deducted_from_balance: true,
    })
    .select("id")
    .single();
  if (error) return dbError(error);
  await audit(s.supabase, s.user.id, "payout.record", entry.accountId, { payoutId: (data as { id: string }).id });
  return saved();
}

export async function duplicateAccountAction(accountId: unknown): Promise<ActionResult> {
  const s = await session();
  if (!s) return SIGNED_OUT;
  const id = accountIdSchema.safeParse(accountId);
  if (!id.success) return NOT_FOUND;
  const { data: row, error } = await s.supabase.from("trading_accounts").select("*").eq("id", id.data).maybeSingle();
  if (error) return dbError(error);
  if (!row) return NOT_FOUND;
  const {
    id: _id, created_at: _c, updated_at: _u, marked_breached_at: _b, archived_at: _a, last_data_at: _l, identifier: _i,
    highest_recorded_balance_cents: _h, highest_recorded_equity_cents: _he, current_equity_cents: _ce, ...rest
  } = row as Record<string, unknown>;
  void [_id, _c, _u, _b, _a, _l, _i, _h, _he, _ce];
  const copy = {
    ...rest,
    nickname: `${String(rest.nickname)} (copy)`.slice(0, 80),
    identifier: null,
    data_source: "manual",
    purchase_date: new Date().toISOString().slice(0, 10),
  };
  const { data, error: insertError } = await s.supabase.from("trading_accounts").insert(copy).select("id").single();
  if (insertError) return dbError(insertError);
  await audit(s.supabase, s.user.id, "account.duplicate", (data as { id: string }).id, { from: id.data });
  return saved();
}

async function setTimestamp(column: "archived_at" | "marked_breached_at", accountId: unknown, on: unknown, auditAction: string): Promise<ActionResult> {
  const s = await session();
  if (!s) return SIGNED_OUT;
  const id = accountIdSchema.safeParse(accountId);
  if (!id.success || typeof on !== "boolean") return NOT_FOUND;
  const { data, error } = await s.supabase
    .from("trading_accounts")
    .update({ [column]: on ? new Date().toISOString() : null })
    .eq("id", id.data)
    .select("id");
  if (error) return dbError(error);
  if (!data?.length) return NOT_FOUND;
  await audit(s.supabase, s.user.id, auditAction, id.data, { on });
  return saved();
}

export async function setArchivedAction(accountId: unknown, archived: unknown): Promise<ActionResult> {
  return setTimestamp("archived_at", accountId, archived, "account.archive");
}

export async function setBreachedAction(accountId: unknown, breached: unknown): Promise<ActionResult> {
  return setTimestamp("marked_breached_at", accountId, breached, "account.mark_breached");
}

export async function deleteAccountAction(accountId: unknown): Promise<ActionResult> {
  const s = await session();
  if (!s) return SIGNED_OUT;
  const id = accountIdSchema.safeParse(accountId);
  if (!id.success) return NOT_FOUND;
  const { data, error } = await s.supabase.from("trading_accounts").delete().eq("id", id.data).select("id");
  if (error) return dbError(error);
  if (!data?.length) return NOT_FOUND;
  await audit(s.supabase, s.user.id, "account.delete", id.data);
  return saved();
}
