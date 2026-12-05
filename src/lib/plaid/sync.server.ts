import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { decryptSecret } from "@/lib/integrations/crypto.server";
import { vendorOfDescription } from "@/lib/inbound/parse";
import { classifyTransaction, matchKnown, type BankFinding, type KnownRecord } from "./classify";
import { syncTransactions, PlaidError, type PlaidTransaction } from "./client.server";

type Admin = SupabaseClient;
type ItemRow = { id: string; plaid_item_id: string; access_token_ciphertext: string; sync_cursor: string | null; institution_name: string | null };
export type SyncSummary = { ok: boolean; message: string; added: number; needsReview: number };

const shift = (d: string, days: number) => new Date(Date.parse(`${d}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** Fees and payouts already recorded by email or by hand around these dates, to avoid counting the same money twice. */
async function loadKnown(admin: Admin, userId: string, findings: BankFinding[]) {
  const dates = findings.map((f) => f.date).sort();
  const fees: KnownRecord[] = [];
  const payouts: KnownRecord[] = [];
  if (!dates.length) return { fees, payouts };
  const [from, to] = [shift(dates[0]!, -5), shift(dates[dates.length - 1]!, 5)];
  const [exp, pay, accts] = await Promise.all([
    admin.from("expenses").select("account_id, firm_name, description, amount_cents, incurred_on, source").eq("user_id", userId).gte("incurred_on", from).lte("incurred_on", to),
    admin.from("received_payouts").select("firm_name, amount_cents, received_on, source").eq("user_id", userId).gte("received_on", from).lte("received_on", to),
    admin.from("trading_accounts").select("id, firm_name").eq("user_id", userId),
  ]);
  if (exp.error || pay.error || accts.error) throw new Error("Couldn’t check existing records");
  const firmOf = new Map(((accts.data ?? []) as { id: string; firm_name: string }[]).map((a) => [a.id, a.firm_name]));
  for (const e of (exp.data ?? []) as { account_id: string | null; firm_name: string | null; description: string | null; amount_cents: number; incurred_on: string; source: string | null }[]) {
    if (e.source === "bank") continue; // bank rows are tracked by their transaction id
    fees.push({ firm: (e.account_id ? firmOf.get(e.account_id) : null) ?? e.firm_name ?? null, vendor: vendorOfDescription(e.description), amountCents: Number(e.amount_cents), date: e.incurred_on });
  }
  for (const p of (pay.data ?? []) as { firm_name: string; amount_cents: number; received_on: string; source: string | null }[]) {
    if (p.source === "bank") continue;
    payouts.push({ firm: p.firm_name, amountCents: Number(p.amount_cents), date: p.received_on });
  }
  return { fees, payouts };
}

/** Records what the bank showed. Returns how many rows were added to Expenses and how many wait for the trader. */
export async function recordBankTransactions(admin: Admin, userId: string, itemId: string, txs: PlaidTransaction[]): Promise<{ added: number; needsReview: number }> {
  const items = txs
    .map((t) => ({ t, f: classifyTransaction({ id: t.transaction_id, amount: t.amount, date: t.date, name: t.name, merchantName: t.merchant_name ?? null, pending: t.pending, currency: t.iso_currency_code ?? "USD" }) }))
    .filter((x): x is { t: PlaidTransaction; f: BankFinding } => x.f !== null);
  if (!items.length) return { added: 0, needsReview: 0 };

  // Already handled (Plaid can resend a transaction).
  const ids = items.map((x) => x.t.transaction_id);
  const done = new Set<string>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await admin.from("bank_transactions").select("plaid_transaction_id").eq("user_id", userId).in("plaid_transaction_id", ids.slice(i, i + 200));
    if (error) throw new Error("Couldn’t check earlier bank rows");
    for (const r of (data ?? []) as { plaid_transaction_id: string }[]) done.add(r.plaid_transaction_id);
  }
  const fresh = items.filter((x) => !done.has(x.t.transaction_id));
  if (!fresh.length) return { added: 0, needsReview: 0 };

  const known = await loadKnown(admin, userId, fresh.map((x) => x.f));
  const usedFees = new Set<number>();
  const usedPayouts = new Set<number>();

  type Plan = { t: PlaidTransaction; f: BankFinding; status: "added" | "needs_review" | "duplicate"; firm: string | null; expense?: Record<string, unknown>; payout?: Record<string, unknown> };
  const plans: Plan[] = [];
  for (const { t, f } of fresh) {
    if (f.kind === "fee") {
      const m = matchKnown(f, known.fees, usedFees);
      if (m >= 0) { usedFees.add(m); plans.push({ t, f, status: "duplicate", firm: f.firm }); continue; }
      if (f.category === null) { plans.push({ t, f, status: "needs_review", firm: f.firm }); continue; }
      plans.push({
        t, f, status: "added", firm: f.firm,
        expense: { user_id: userId, account_id: null, firm_name: f.vendor ? null : f.firm, category: f.category, description: (f.vendor ? `${f.vendor}: ${f.description}` : `From bank: ${f.description}`).slice(0, 200), amount_cents: f.amountCents, incurred_on: f.date, source: "bank" },
      });
    } else {
      const m = matchKnown(f, known.payouts, usedPayouts);
      if (m >= 0) { usedPayouts.add(m); plans.push({ t, f, status: "duplicate", firm: known.payouts[m]!.firm ?? f.firm }); continue; }
      if (!f.firm) { plans.push({ t, f, status: "needs_review", firm: null }); continue; }
      plans.push({ t, f, status: "added", firm: f.firm, payout: { user_id: userId, firm_name: f.firm, received_on: f.date, amount_cents: f.amountCents, source: "bank", note: `From bank: ${f.description}`.slice(0, 200) } });
    }
  }

  const expensePlans = plans.filter((p) => p.expense);
  const payoutPlans = plans.filter((p) => p.payout);
  const expenseIds = new Map<Plan, string>();
  const payoutIds = new Map<Plan, string>();
  if (expensePlans.length) {
    const { data, error } = await admin.from("expenses").insert(expensePlans.map((p) => p.expense!)).select("id");
    if (error) throw new Error(`Couldn’t save the fees: ${error.message}`);
    expensePlans.forEach((p, i) => expenseIds.set(p, (data as { id: string }[])[i]!.id));
  }
  if (payoutPlans.length) {
    const { data, error } = await admin.from("received_payouts").insert(payoutPlans.map((p) => p.payout!)).select("id");
    if (error) throw new Error(`Couldn’t save the payouts: ${error.message}`);
    payoutPlans.forEach((p, i) => payoutIds.set(p, (data as { id: string }[])[i]!.id));
  }
  const rows = plans.map((p) => ({
    user_id: userId, item_id: itemId, plaid_transaction_id: p.t.transaction_id, posted_on: p.f.date,
    amount_cents: p.f.kind === "fee" ? p.f.amountCents : -p.f.amountCents,
    description: p.f.description, firm_name: p.firm, vendor: p.f.kind === "fee" ? p.f.vendor : null, kind: p.f.kind,
    category: p.f.kind === "fee" ? p.f.category : null, status: p.status,
    expense_id: expenseIds.get(p) ?? null, received_payout_id: payoutIds.get(p) ?? null,
  }));
  for (let i = 0; i < rows.length; i += 200) {
    const { error } = await admin.from("bank_transactions").insert(rows.slice(i, i + 200));
    if (error) throw new Error(`Couldn’t save bank rows: ${error.message}`);
  }
  return { added: plans.filter((p) => p.status === "added").length, needsReview: plans.filter((p) => p.status === "needs_review").length };
}

/** Removes what a transaction that the bank took back (pending replaced by posted, reversed) had added. */
async function forgetBankTransactions(admin: Admin, userId: string, plaidIds: string[]) {
  for (let i = 0; i < plaidIds.length; i += 200) {
    const batch = plaidIds.slice(i, i + 200);
    const { data } = await admin.from("bank_transactions").select("id, expense_id, received_payout_id").eq("user_id", userId).in("plaid_transaction_id", batch);
    const rows = (data ?? []) as { id: string; expense_id: string | null; received_payout_id: string | null }[];
    const eIds = rows.map((r) => r.expense_id).filter((x): x is string => !!x);
    const pIds = rows.map((r) => r.received_payout_id).filter((x): x is string => !!x);
    if (eIds.length) await admin.from("expenses").delete().eq("user_id", userId).eq("source", "bank").in("id", eIds);
    if (pIds.length) await admin.from("received_payouts").delete().eq("user_id", userId).eq("source", "bank").in("id", pIds);
    if (rows.length) await admin.from("bank_transactions").delete().eq("user_id", userId).in("id", rows.map((r) => r.id));
  }
}

/** Reads what's new at every bank the trader connected. Safe to run as often as you like. */
export async function syncPlaidForUser(admin: Admin, userId: string): Promise<SyncSummary> {
  const { data, error } = await admin.from("plaid_items").select("id, plaid_item_id, access_token_ciphertext, sync_cursor, institution_name").eq("user_id", userId).in("status", ["active", "error"]);
  if (error) throw new Error("Couldn’t list connected banks");
  const items = (data ?? []) as ItemRow[];
  if (!items.length) return { ok: false, message: "No bank is connected.", added: 0, needsReview: 0 };
  let added = 0;
  let needsReview = 0;
  const problems: string[] = [];
  for (const item of items) {
    try {
      const token = decryptSecret(item.access_token_ciphertext);
      let cursor = item.sync_cursor;
      for (let page = 0; page < 40; page++) {
        const r = await syncTransactions(token, cursor);
        const changed = [...r.added, ...r.modified];
        // A modified transaction is handled as removed then added again, so changes in amount or date are picked up.
        const modifiedIds = r.modified.map((m) => m.transaction_id);
        if (modifiedIds.length || r.removed.length) await forgetBankTransactions(admin, userId, [...modifiedIds, ...r.removed.map((x) => x.transaction_id)]);
        const s = await recordBankTransactions(admin, userId, item.id, changed);
        added += s.added;
        needsReview += s.needsReview;
        cursor = r.next_cursor;
        // Save progress after each page so an interrupted sync resumes where it stopped.
        await admin.from("plaid_items").update({ sync_cursor: cursor, status: "active", last_error: null, last_synced_at: new Date().toISOString() }).eq("id", item.id);
        if (!r.has_more) break;
      }
    } catch (e) {
      const code = e instanceof PlaidError ? e.code : null;
      const msg = code === "ITEM_LOGIN_REQUIRED" ? "Your bank needs you to sign in again." : "Couldn’t read this bank right now.";
      problems.push(`${item.institution_name ?? "Bank"}: ${msg}`);
      console.error("[plaid sync]", code ?? (e instanceof Error ? e.message : "unknown"));
      await admin.from("plaid_items").update({ status: "error", last_error: msg }).eq("id", item.id);
    }
  }
  if (problems.length && !added && !needsReview) return { ok: false, message: problems.join(" "), added, needsReview };
  return { ok: true, message: `${added} added to Expenses${needsReview ? `, ${needsReview} need a quick look` : ""}.${problems.length ? ` ${problems.join(" ")}` : ""}`, added, needsReview };
}
