"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { encryptSecret, decryptSecret } from "@/lib/integrations/crypto.server";
import { createLinkToken, exchangePublicToken, institutionName, isPlaidConfigured, removeItem } from "@/lib/plaid/client.server";
import { syncPlaidForUser } from "@/lib/plaid/sync.server";
import { EXPENSE_CATEGORIES } from "@/lib/demo/model";
import { FIRM_EMAIL_IDENTITIES } from "@/lib/inbound/parse";

export type PlaidResult = { ok: boolean; message: string };

async function currentUserId(): Promise<string | null> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return data.user?.id ?? null;
}

/** Starts the bank sign-in window. The bank login happens on Plaid's page, never here. */
export async function createPlaidLinkTokenAction(): Promise<{ ok: boolean; token?: string; message: string }> {
  const userId = await currentUserId();
  if (!userId) return { ok: false, message: "Sign in again." };
  if (!isPlaidConfigured()) return { ok: false, message: "Bank connection isn’t switched on yet." };
  try {
    return { ok: true, token: await createLinkToken(userId), message: "" };
  } catch (e) {
    console.error("[plaid link]", e instanceof Error ? e.message : "unknown");
    return { ok: false, message: "Couldn’t start the bank connection. Try again in a minute." };
  }
}

/** After the trader finishes in Plaid's window: keep the (encrypted) read-only token and read their history. */
export async function connectPlaidAction(publicToken: string): Promise<PlaidResult> {
  const parsed = z.string().min(10).max(300).safeParse(publicToken);
  if (!parsed.success) return { ok: false, message: "Something went wrong connecting. Try again." };
  const userId = await currentUserId();
  if (!userId) return { ok: false, message: "Sign in again." };
  if (!isPlaidConfigured()) return { ok: false, message: "Bank connection isn’t switched on yet." };
  try {
    const admin = createAdminClient();
    const { accessToken, itemId } = await exchangePublicToken(parsed.data);
    const name = await institutionName(accessToken);
    const { error } = await admin.from("plaid_items").upsert(
      { user_id: userId, plaid_item_id: itemId, institution_name: name, access_token_ciphertext: encryptSecret(accessToken), sync_cursor: null, status: "active", last_error: null },
      { onConflict: "plaid_item_id" },
    );
    if (error) throw new Error("save failed");
    await admin.from("audit_logs").insert({ user_id: userId, action: "bank.connected", entity_type: "integration", metadata: { provider: "plaid", institution: name } });
    // Plaid needs a moment to load a new bank's history; the first read may be partial and later syncs fill in the rest.
    const r = await syncPlaidForUser(admin, userId);
    revalidatePath("/app", "layout");
    return { ok: true, message: `${name ?? "Your bank"} is connected (read-only). ${r.ok ? r.message : "Reading your history can take a minute — press Sync now shortly."}` };
  } catch (e) {
    console.error("[plaid connect]", e instanceof Error ? e.message : "unknown");
    return { ok: false, message: "Couldn’t finish connecting your bank. Try again." };
  }
}

export async function syncPlaidAction(): Promise<PlaidResult> {
  const userId = await currentUserId();
  if (!userId) return { ok: false, message: "Sign in again." };
  if (!isPlaidConfigured()) return { ok: false, message: "Bank connection isn’t switched on yet." };
  try {
    const r = await syncPlaidForUser(createAdminClient(), userId);
    revalidatePath("/app", "layout");
    return { ok: r.ok, message: r.message };
  } catch (e) {
    console.error("[plaid sync action]", e instanceof Error ? e.message : "unknown");
    return { ok: false, message: "Couldn’t read your bank right now. Try again in a minute." };
  }
}

/** Disconnects every bank: tells Plaid to drop the connection, deletes the stored token. Rows already added stay. */
export async function disconnectPlaidAction(): Promise<PlaidResult> {
  const userId = await currentUserId();
  if (!userId) return { ok: false, message: "Sign in again." };
  const admin = createAdminClient();
  const { data } = await admin.from("plaid_items").select("id, access_token_ciphertext").eq("user_id", userId);
  for (const it of (data ?? []) as { id: string; access_token_ciphertext: string }[]) {
    try {
      if (isPlaidConfigured()) await removeItem(decryptSecret(it.access_token_ciphertext));
    } catch {
      // Already gone on Plaid's side, or unreachable: the stored token is deleted regardless.
    }
    await admin.from("plaid_items").delete().eq("id", it.id);
  }
  await admin.from("audit_logs").insert({ user_id: userId, action: "bank.disconnected", entity_type: "integration", metadata: { provider: "plaid" } });
  revalidatePath("/app", "layout");
  return { ok: true, message: "Bank disconnected. What was already added to Expenses is kept." };
}

const idsSchema = z.array(z.string().uuid()).min(1).max(500);
type Row = { id: string; kind: string; status: string; firm_name: string | null; vendor: string | null; description: string | null; amount_cents: number; posted_on: string };

async function loadReview(userId: string, ids: string[]): Promise<Row[]> {
  const { data } = await createAdminClient().from("bank_transactions").select("id, kind, status, firm_name, vendor, description, amount_cents, posted_on").eq("user_id", userId).eq("status", "needs_review").in("id", ids);
  return (data ?? []) as Row[];
}

/** The trader says what a held prop firm charge was for; it's added to Expenses. */
export async function categoriseBankFeesAction(input: { ids: string[]; category: string }): Promise<PlaidResult> {
  const ids = idsSchema.safeParse(input.ids);
  const category = z.enum(EXPENSE_CATEGORIES as [string, ...string[]]).safeParse(input.category);
  if (!ids.success || !category.success) return { ok: false, message: "Choose what the charge was for." };
  const userId = await currentUserId();
  if (!userId) return { ok: false, message: "Sign in again." };
  const rows = (await loadReview(userId, ids.data)).filter((r) => r.kind === "fee" && r.firm_name);
  if (!rows.length) return { ok: false, message: "Those were already handled." };
  const admin = createAdminClient();
  const { data, error } = await admin.from("expenses").insert(rows.map((r) => ({ user_id: userId, account_id: null, firm_name: r.firm_name, category: category.data, description: `From bank: ${r.description ?? ""}`.slice(0, 200), amount_cents: Math.abs(Number(r.amount_cents)), incurred_on: r.posted_on, source: "bank" }))).select("id");
  if (error) return { ok: false, message: "Couldn’t add those. Try again." };
  await Promise.all(rows.map((r, i) => admin.from("bank_transactions").update({ status: "added", category: category.data, expense_id: (data as { id: string }[])[i]!.id }).eq("id", r.id)));
  revalidatePath("/app", "layout");
  return { ok: true, message: `Added ${rows.length} to Expenses.` };
}

/** A deposit that came through a payout service: the trader says which firm paid it. */
export async function assignBankPayoutsAction(input: { ids: string[]; firm: string }): Promise<PlaidResult> {
  const ids = idsSchema.safeParse(input.ids);
  const firm = FIRM_EMAIL_IDENTITIES.find((f) => f.firm === input.firm)?.firm;
  if (!ids.success || !firm) return { ok: false, message: "Choose which firm paid you." };
  const userId = await currentUserId();
  if (!userId) return { ok: false, message: "Sign in again." };
  const rows = (await loadReview(userId, ids.data)).filter((r) => r.kind === "payout");
  if (!rows.length) return { ok: false, message: "Those were already handled." };
  const admin = createAdminClient();
  const { data, error } = await admin.from("received_payouts").insert(rows.map((r) => ({ user_id: userId, firm_name: firm, received_on: r.posted_on, amount_cents: Math.abs(Number(r.amount_cents)), source: "bank", note: `From bank: ${r.description ?? ""}`.slice(0, 200) }))).select("id");
  if (error) return { ok: false, message: "Couldn’t add those. Try again." };
  await Promise.all(rows.map((r, i) => admin.from("bank_transactions").update({ status: "added", firm_name: firm, received_payout_id: (data as { id: string }[])[i]!.id }).eq("id", r.id)));
  revalidatePath("/app", "layout");
  return { ok: true, message: `Added ${rows.length} payout${rows.length === 1 ? "" : "s"} from ${firm}.` };
}

/** "This isn't one": the transaction stays out of Expenses. */
export async function dismissBankRowsAction(ids: string[]): Promise<PlaidResult> {
  const parsed = idsSchema.safeParse(ids);
  if (!parsed.success) return { ok: false, message: "Nothing to dismiss." };
  const userId = await currentUserId();
  if (!userId) return { ok: false, message: "Sign in again." };
  const { error } = await createAdminClient().from("bank_transactions").update({ status: "ignored" }).eq("user_id", userId).eq("status", "needs_review").in("id", parsed.data);
  if (error) return { ok: false, message: "Couldn’t dismiss those. Try again." };
  revalidatePath("/app/settings");
  return { ok: true, message: "Dismissed." };
}
