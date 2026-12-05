"use server";

import { audit, dbError } from "@/lib/data/accounts.server";
import { invalid, revalidateWorkspace, session, SIGNED_OUT, type Supabase } from "@/lib/data/session.server";
import { loadEntitlements } from "@/lib/data/entitlements.server";
import { can, FEATURE_LABEL, planFor, PLAN_NAME, type Feature } from "@/lib/billing/plans";
import { accountIdSchema, latestAllowedDate } from "@/lib/validation/account";
import { expenseInputSchema } from "@/lib/validation/expense";
import { importPayloadSchema } from "@/lib/validation/import";
import { receiptImportSchema } from "@/lib/validation/receipts";
import { nearPayoutKeys, PAYOUT_WINDOW_DAYS, receiptKey, shiftDay } from "@/lib/inbound/import-receipts";
import { vendorOfDescription } from "@/lib/inbound/parse";
import type { ActionResult } from "@/lib/validation/result";

/*
 * Expenses and CSV imports. Like the account actions, each one re-checks the
 * user and validates input on the server; row-level security is the final guard.
 */

const FUTURE: ActionResult = { ok: false, error: "Pick a date that isn’t in the future." };

/** Null when the plan includes the feature, otherwise an upgrade message. */
async function needs(supabase: Supabase, userId: string, feature: Feature): Promise<ActionResult | null> {
  const ent = await loadEntitlements(supabase, userId);
  return can(ent, feature) ? null : { ok: false, error: `${FEATURE_LABEL[feature]} is part of the ${PLAN_NAME[planFor(feature)]} plan. Upgrade under Billing to use it.` };
}

function expenseRow(input: ReturnType<typeof expenseInputSchema.parse>) {
  return {
    account_id: input.accountId,
    category: input.category,
    description: input.description || null,
    amount_cents: input.amount,
    incurred_on: input.date,
    // Only sent when used, so databases without the column still accept other expenses.
    ...(input.accountId === null && input.firm ? { firm_name: input.firm } : {}),
  };
}

async function accountExists(supabase: NonNullable<Awaited<ReturnType<typeof session>>>["supabase"], id: string) {
  const { data } = await supabase.from("trading_accounts").select("id").eq("id", id).maybeSingle();
  return Boolean(data);
}

export async function addExpenseAction(input: unknown): Promise<ActionResult> {
  const s = await session();
  if (!s) return SIGNED_OUT;
  const gate = await needs(s.supabase, s.user.id, "expenses");
  if (gate) return gate;
  const parsed = expenseInputSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error.issues[0]?.message);
  if (parsed.data.date > latestAllowedDate()) return FUTURE;
  if (parsed.data.accountId && !accountIdSchema.safeParse(parsed.data.accountId).success) return invalid("Pick an account from the list.");
  const { data, error } = await s.supabase.from("expenses").insert({ ...expenseRow(parsed.data), user_id: s.user.id }).select("id").single();
  if (error || !data) return dbError(error, "We couldn’t save the expense. Try again.");
  await audit(s.supabase, s.user.id, "expense.create", (data as { id: string }).id);
  revalidateWorkspace();
  return { ok: true };
}

export async function updateExpenseAction(idInput: unknown, input: unknown): Promise<ActionResult> {
  const s = await session();
  if (!s) return SIGNED_OUT;
  const gate = await needs(s.supabase, s.user.id, "expenses");
  if (gate) return gate;
  const id = accountIdSchema.safeParse(idInput);
  if (!id.success) return invalid("That expense no longer exists.");
  const parsed = expenseInputSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error.issues[0]?.message);
  if (parsed.data.date > latestAllowedDate()) return FUTURE;
  if (parsed.data.accountId && !accountIdSchema.safeParse(parsed.data.accountId).success) return invalid("Pick an account from the list.");
  const { data, error } = await s.supabase.from("expenses").update(expenseRow(parsed.data)).eq("id", id.data).select("id");
  if (error) return dbError(error, "We couldn’t save the expense. Try again.");
  if (!data?.length) return invalid("That expense no longer exists.");
  await audit(s.supabase, s.user.id, "expense.update", id.data);
  revalidateWorkspace();
  return { ok: true };
}

export async function deleteExpenseAction(idInput: unknown): Promise<ActionResult> {
  const s = await session();
  if (!s) return SIGNED_OUT;
  const gate = await needs(s.supabase, s.user.id, "expenses");
  if (gate) return gate;
  const id = accountIdSchema.safeParse(idInput);
  if (!id.success) return invalid("That expense no longer exists.");
  const { error } = await s.supabase.from("expenses").delete().eq("id", id.data);
  if (error) return dbError(error, "We couldn’t delete the expense. Try again.");
  await audit(s.supabase, s.user.id, "expense.delete", id.data);
  revalidateWorkspace();
  return { ok: true };
}

export async function deleteReceivedPayoutAction(idInput: unknown): Promise<ActionResult> {
  const s = await session();
  if (!s) return SIGNED_OUT;
  const id = accountIdSchema.safeParse(idInput);
  if (!id.success) return invalid("That payout no longer exists.");
  const { error } = await s.supabase.from("received_payouts").delete().eq("id", id.data);
  if (error) return dbError(error, "We couldn’t delete the payout. Try again.");
  await audit(s.supabase, s.user.id, "received_payout.delete", id.data);
  revalidateWorkspace();
  return { ok: true };
}

/**
 * Saves fees and payouts read from past firm emails (a Gmail export read in the browser).
 * Anything already recorded — same firm, type, amount and date — is skipped, so
 * importing the same export twice changes nothing.
 */
export async function importReceiptsAction(input: unknown): Promise<ActionResult<{ added: number; duplicates: number }>> {
  const s = await session();
  if (!s) return SIGNED_OUT;
  const gate = await needs(s.supabase, s.user.id, "expenses");
  if (gate) return gate as ActionResult<{ added: number; duplicates: number }>;
  const parsed = receiptImportSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error.issues[0]?.message ?? "Those receipts aren’t valid.");
  const latest = latestAllowedDate();
  if (parsed.data.some((r) => r.date > latest)) return FUTURE as ActionResult<{ added: number; duplicates: number }>;

  const dates = parsed.data.map((r) => r.date).sort();
  const [from, to] = [dates[0]!, dates[dates.length - 1]!];
  const [exp, pay, acc] = await Promise.all([
    s.supabase.from("expenses").select("account_id, firm_name, category, amount_cents, incurred_on, description").gte("incurred_on", from).lte("incurred_on", to),
    s.supabase.from("received_payouts").select("firm_name, amount_cents, received_on").gte("received_on", shiftDay(from, -PAYOUT_WINDOW_DAYS)).lte("received_on", shiftDay(to, PAYOUT_WINDOW_DAYS)),
    s.supabase.from("trading_accounts").select("id, firm_name"),
  ]);
  if (exp.error || pay.error || acc.error) return dbError(exp.error ?? pay.error ?? acc.error, "We couldn’t check what’s already recorded. Try again.");
  const firmOf = new Map(((acc.data ?? []) as { id: string; firm_name: string }[]).map((a) => [a.id, a.firm_name]));
  const known = new Map<string, number>();
  const bump = (k: string) => known.set(k, (known.get(k) ?? 0) + 1);
  for (const e of (exp.data ?? []) as { account_id: string | null; firm_name: string | null; category: string; amount_cents: number; incurred_on: string; description: string | null }[]) {
    const firm = (e.account_id ? firmOf.get(e.account_id) : null) ?? e.firm_name ?? vendorOfDescription(e.description);
    if (firm) bump(receiptKey({ kind: "fee", firm, category: e.category as never, amount: Number(e.amount_cents), date: e.incurred_on }));
  }
  for (const p of (pay.data ?? []) as { firm_name: string; amount_cents: number; received_on: string }[]) {
    bump(receiptKey({ kind: "payout", firm: p.firm_name, category: null, amount: Number(p.amount_cents), date: p.received_on }));
  }

  const fees: Record<string, unknown>[] = [];
  const payouts: Record<string, unknown>[] = [];
  let duplicates = 0;
  for (const r of parsed.data) {
    // The browser already left out emails sent twice; here, skip as many as are already saved.
    const key = receiptKey(r);
    if (r.kind === "payout") {
      // One payout can come with several emails over a day or two: any near match is the same payout.
      if (nearPayoutKeys(r.firm, r.amount, r.date).some((k) => (known.get(k) ?? 0) > 0)) {
        duplicates++;
        continue;
      }
      bump(key);
      payouts.push({ user_id: s.user.id, firm_name: r.firm, received_on: r.date, amount_cents: r.amount, source: "email", note: r.subject || null });
      continue;
    }
    const left = known.get(key) ?? 0;
    if (left > 0) {
      known.set(key, left - 1);
      duplicates++;
      continue;
    }
    if (r.kind === "fee") {
      fees.push({ user_id: s.user.id, account_id: null, firm_name: r.vendor ? null : r.firm, category: r.category, description: (r.vendor ? `${r.firm}: ${r.subject}` : `From email: ${r.subject}`).slice(0, 200), amount_cents: r.amount, incurred_on: r.date, source: "email" });
    } else {
      payouts.push({ user_id: s.user.id, firm_name: r.firm, received_on: r.date, amount_cents: r.amount, source: "email", note: r.subject || null });
    }
  }
  for (let i = 0; i < fees.length; i += CHUNK) {
    const { error } = await s.supabase.from("expenses").insert(fees.slice(i, i + CHUNK));
    if (error) return dbError(error, "We couldn’t save the fees. Try again; anything already saved won’t be added twice.");
  }
  for (let i = 0; i < payouts.length; i += CHUNK) {
    const { error } = await s.supabase.from("received_payouts").insert(payouts.slice(i, i + CHUNK));
    if (error) return dbError(error, "We couldn’t save the payouts. Try again; anything already saved won’t be added twice.");
  }
  await audit(s.supabase, s.user.id, "receipts.import", null, { added: fees.length + payouts.length, duplicates });
  revalidateWorkspace();
  return { ok: true, data: { added: fees.length + payouts.length, duplicates } };
}

const CHUNK = 500;

/**
 * Save a CSV import for one account. Imported days are stored with source
 * "csv_import" alongside any manual entries; the app shows the import for
 * those dates, so nothing is counted twice.
 */
export async function importCsvAction(accountIdInput: unknown, payloadInput: unknown): Promise<ActionResult<{ days: number; trades: number }>> {
  const s = await session();
  if (!s) return SIGNED_OUT;
  const gate = await needs(s.supabase, s.user.id, "csv");
  if (gate) return gate as ActionResult<{ days: number; trades: number }>;
  const accountId = accountIdSchema.safeParse(accountIdInput);
  if (!accountId.success || !(await accountExists(s.supabase, accountId.data))) return { ok: false, error: "That account no longer exists." };
  const parsed = importPayloadSchema.safeParse(payloadInput);
  if (!parsed.success) return invalid(parsed.error.issues[0]?.message ?? "The file’s data isn’t valid.");
  const p = parsed.data;
  const latest = latestAllowedDate();
  if (p.days.some((d) => d.date > latest) || p.trades.some((t) => t.date > latest)) return invalid("The file has dates in the future.");
  const dates = p.days.map((d) => d.date);
  const dateSet = new Set(dates);
  if (p.trades.some((t) => !dateSet.has(t.date))) return invalid("Some trades fall on days that aren’t being imported.");

  // Dates an earlier import already filled are only overwritten when the user chose to.
  if (!p.replaceExisting) {
    const { data: existing, error } = await s.supabase
      .from("daily_pnl")
      .select("trade_date")
      .eq("account_id", accountId.data)
      .eq("source", "csv_import")
      .in("trade_date", dates);
    if (error) return dbError(error, "We couldn’t check for earlier imports. Try again.");
    if (existing?.length) {
      return invalid(`${existing.length} of these days were already imported. Choose “Replace days already imported” or leave them out.`);
    }
  }

  const { data: record, error: recordError } = await s.supabase
    .from("trade_imports")
    .insert({ user_id: s.user.id, account_id: accountId.data, file_name: p.fileName || null, platform: p.platform || null, row_count: p.rowCount, status: "pending" })
    .select("id")
    .single();
  if (recordError || !record) return dbError(recordError, "We couldn’t start the import. Try again.");
  const importId = (record as { id: string }).id;

  const fail = async (message: string, error: { code?: string; message?: string } | null) => {
    await s.supabase.from("trade_imports").update({ status: "failed", errors: [{ message }] }).eq("id", importId);
    return dbError(error, message) as ActionResult<{ days: number; trades: number }>;
  };

  if (p.trades.length) {
    // Trades from an earlier import on these dates are replaced, never duplicated.
    const { error: clearError } = await s.supabase
      .from("trades")
      .delete()
      .eq("account_id", accountId.data)
      .not("import_id", "is", null)
      .in("trade_date", dates);
    if (clearError) return fail("We couldn’t replace earlier imported trades.", clearError);
    for (let i = 0; i < p.trades.length; i += CHUNK) {
      const rows = p.trades.slice(i, i + CHUNK).map((t) => ({
        user_id: s.user.id,
        account_id: accountId.data,
        import_id: importId,
        external_id: t.externalId,
        symbol: t.symbol,
        side: t.side,
        quantity: t.quantity,
        entry_time: t.entryTime,
        exit_time: t.exitTime,
        pnl_cents: t.pnl,
        fees_cents: t.fees,
        trade_date: t.date,
      }));
      const { error } = await s.supabase.from("trades").upsert(rows, { onConflict: "account_id,external_id", ignoreDuplicates: true });
      if (error) return fail("We couldn’t save the trades.", error);
    }
  }

  for (let i = 0; i < p.days.length; i += CHUNK) {
    const rows = p.days.slice(i, i + CHUNK).map((d) => ({
      user_id: s.user.id,
      account_id: accountId.data,
      trade_date: d.date,
      net_pnl_cents: d.netPnl,
      trades: d.trades,
      winning_trades: d.winningTrades,
      source: "csv_import" as const,
    }));
    const { error } = await s.supabase.from("daily_pnl").upsert(rows, { onConflict: "account_id,trade_date,source" });
    if (error) return fail("We couldn’t save the daily P&L.", error);
  }

  await s.supabase.from("trade_imports").update({ status: "completed" }).eq("id", importId);
  await s.supabase.from("trading_accounts").update({ data_source: "csv_import" }).eq("id", accountId.data);
  await audit(s.supabase, s.user.id, "import.csv", accountId.data, { importId, days: p.days.length, trades: p.trades.length });
  revalidateWorkspace();
  return { ok: true, data: { days: p.days.length, trades: p.trades.length } };
}
