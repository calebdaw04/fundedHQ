"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isTradovateConfigured } from "@/lib/integrations/tradovate/config.server";
import { syncTradovateForUser } from "@/lib/integrations/tradovate/sync.server";

export type ConnectionActionResult = { ok: boolean; message: string };

async function currentUserId(): Promise<string | null> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return data.user?.id ?? null;
}

/** Pulls the latest balances from Tradovate now. */
export async function syncTradovateAction(): Promise<ConnectionActionResult> {
  const userId = await currentUserId();
  if (!userId) return { ok: false, message: "Sign in again." };
  if (!isTradovateConfigured()) return { ok: false, message: "Tradovate syncing isn’t switched on yet." };
  try {
    const r = await syncTradovateForUser(createAdminClient(), userId);
    revalidatePath("/app", "layout");
    return { ok: r.ok, message: r.message };
  } catch (e) {
    console.error("[tradovate sync]", e instanceof Error ? e.message : "unknown");
    return { ok: false, message: "Couldn’t reach Tradovate. Try again in a minute." };
  }
}

const linkSchema = z.object({ linkId: z.string().uuid(), tradingAccountId: z.union([z.string().uuid(), z.literal("")]) });

/** Chooses which FundedHQ account a Tradovate account feeds (or none). */
export async function linkTradovateAccountAction(input: { linkId: string; tradingAccountId: string }): Promise<ConnectionActionResult> {
  const parsed = linkSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Choose an account from the list." };
  const userId = await currentUserId();
  if (!userId) return { ok: false, message: "Sign in again." };
  const supabase = await createClient();
  // Both must belong to this user (checked with their own session, so RLS applies).
  const { data: link } = await supabase.from("integration_account_links").select("id").eq("id", parsed.data.linkId).maybeSingle();
  if (!link) return { ok: false, message: "That Tradovate account isn’t connected." };
  if (parsed.data.tradingAccountId) {
    const { data: acct } = await supabase.from("trading_accounts").select("id").eq("id", parsed.data.tradingAccountId).maybeSingle();
    if (!acct) return { ok: false, message: "Choose one of your accounts." };
  }
  const admin = createAdminClient();
  if (parsed.data.tradingAccountId) {
    // One Tradovate account per FundedHQ account: unlink it from any other first.
    await admin.from("integration_account_links").update({ trading_account_id: null }).eq("user_id", userId).eq("trading_account_id", parsed.data.tradingAccountId).neq("id", parsed.data.linkId);
  }
  const { error } = await admin
    .from("integration_account_links")
    .update({ trading_account_id: parsed.data.tradingAccountId || null })
    .eq("id", parsed.data.linkId)
    .eq("user_id", userId);
  if (error) return { ok: false, message: "Couldn’t save that link." };
  revalidatePath("/app/settings");
  if (parsed.data.tradingAccountId && isTradovateConfigured()) return syncTradovateAction();
  return { ok: true, message: parsed.data.tradingAccountId ? "Linked." : "Unlinked." };
}

/** Disconnects Tradovate: deletes the stored token and account links. Synced days stay. */
export async function disconnectTradovateAction(): Promise<ConnectionActionResult> {
  const userId = await currentUserId();
  if (!userId) return { ok: false, message: "Sign in again." };
  const admin = createAdminClient();
  const { data: conn } = await admin.from("integration_connections").select("id").eq("user_id", userId).eq("provider", "tradovate").maybeSingle();
  if (!conn) return { ok: true, message: "Tradovate wasn’t connected." };
  await admin.from("integration_secrets").delete().eq("connection_id", conn.id);
  await admin.from("integration_account_links").delete().eq("connection_id", conn.id);
  await admin.from("integration_connections").update({ status: "revoked", last_error: null }).eq("id", conn.id);
  await admin.from("audit_logs").insert({ user_id: userId, action: "integration.disconnected", entity_type: "integration", entity_id: conn.id, metadata: { provider: "tradovate" } });
  revalidatePath("/app", "layout");
  return { ok: true, message: "Tradovate disconnected. Days already synced are kept." };
}
