"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { inboundConfig, isInboundConfigured } from "@/lib/inbound/config.server";
import { processReceivedEmail } from "@/lib/inbound/process.server";
import { FIRM_EMAIL_IDENTITIES, TOOL_VENDORS } from "@/lib/inbound/parse";
import { EXPENSE_CATEGORIES } from "@/lib/demo/model";

export type ForwardingResult = { ok: boolean; message: string };

const ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";
/** 24 random lower-case letters and digits (about 124 bits). */
function newToken(): string {
  const bytes = randomBytes(24);
  return [...bytes].map((b) => ALPHABET[b % ALPHABET.length]).join("");
}

async function currentUserId(): Promise<string | null> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return data.user?.id ?? null;
}

/**
 * Creates the user's private forwarding address, or replaces it with a new one
 * (if the old one was shared by mistake, mail sent to it stops being read).
 */
export async function createForwardingAddressAction(replace = false): Promise<ForwardingResult> {
  const userId = await currentUserId();
  if (!userId) return { ok: false, message: "Sign in again." };
  if (!isInboundConfigured()) return { ok: false, message: "Email forwarding isn’t switched on yet." };
  const admin = createAdminClient();
  const token = newToken();
  const { error } = replace
    ? await admin.from("inbound_addresses").upsert({ user_id: userId, token, created_at: new Date().toISOString() }, { onConflict: "user_id" })
    : await admin.from("inbound_addresses").insert({ user_id: userId, token });
  if (error && error.code !== "23505") {
    console.error("[forwarding]", error.message);
    return { ok: false, message: "Couldn’t create your address. Try again." };
  }
  await admin.from("audit_logs").insert({ user_id: userId, action: replace ? "forwarding.address_replaced" : "forwarding.address_created", entity_type: "inbound_address" });
  revalidatePath("/app/settings");
  return { ok: true, message: replace ? "New address created. Update your Gmail forwarding to use it." : "Your forwarding address is ready." };
}

/** Removes one line from the forwarded email log (the fee or payout it added stays). */
export async function deleteForwardedEmailAction(id: string): Promise<ForwardingResult> {
  if (!z.uuid().safeParse(id).success) return { ok: false, message: "That entry no longer exists." };
  const supabase = await createClient();
  const { error } = await supabase.from("inbound_emails").delete().eq("id", id);
  if (error) return { ok: false, message: "Couldn’t remove it. Try again." };
  revalidatePath("/app/settings");
  return { ok: true, message: "Removed." };
}

/** Clears every "Needs review" line from the log (nothing on Expenses changes). */
export async function clearReviewEmailsAction(): Promise<ForwardingResult> {
  const supabase = await createClient();
  const { error } = await supabase.from("inbound_emails").delete().eq("status", "needs_review").or("note.is.null,note.neq.Processing");
  if (error) return { ok: false, message: "Couldn’t clear the list. Try again." };
  revalidatePath("/app/settings");
  return { ok: true, message: "Cleared. Forward those emails again to have them read with the latest fixes." };
}

/**
 * Reads a forwarded email again when an earlier attempt was cut off and it's stuck on
 * "Processing" (e.g. a large batch of past receipts). Nothing is counted twice.
 */
export async function retryForwardedEmailAction(id: string): Promise<ForwardingResult> {
  if (!z.uuid().safeParse(id).success) return { ok: false, message: "That entry no longer exists." };
  const cfg = inboundConfig();
  if (!cfg) return { ok: false, message: "Email forwarding isn’t switched on yet." };
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { ok: false, message: "Sign in again." };
  const [{ data: row }, { data: address }] = await Promise.all([
    supabase.from("inbound_emails").select("id, provider_email_id, note, created_at").eq("id", id).maybeSingle(),
    supabase.from("inbound_addresses").select("token").maybeSingle(),
  ]);
  const r = row as { id: string; provider_email_id: string; note: string | null; created_at: string } | null;
  const token = (address as { token: string } | null)?.token;
  if (!r || !token) return { ok: false, message: "That entry no longer exists." };
  if (r.note !== "Processing" || r.provider_email_id.includes(":")) return { ok: false, message: "This email has already been read." };
  // Give a first attempt time to finish, so two runs never read the same batch at once.
  if (Date.now() - Date.parse(r.created_at) < 3 * 60_000) return { ok: false, message: "It’s still being read. Give it a few minutes, then click Refresh." };
  const admin = createAdminClient();
  await admin.from("inbound_emails").delete().eq("id", r.id).eq("user_id", auth.user.id);
  try {
    const result = await processReceivedEmail(admin, { type: "email.received", data: { email_id: r.provider_email_id, to: [`${token}@${cfg.domain}`] } }, cfg);
    console.info("[inbound email retry]", result);
  } catch (e) {
    console.error("[inbound email retry] failed:", e instanceof Error ? e.message : "unknown");
    revalidatePath("/app/settings");
    return { ok: false, message: "Still couldn’t read it. Wait a few minutes and try again." };
  }
  revalidatePath("/app/settings");
  revalidatePath("/app/expenses");
  return { ok: true, message: "Done. Your receipts and payouts are on the Expenses page." };
}

const priceSchema = z.object({ ids: z.array(z.uuid()).min(1).max(100), dollars: z.number().finite().min(0.01).max(10_000) });

/**
 * Some firms' order emails (FundedNext, Lucid) don't show a price. The trader types it in
 * and each of those emails becomes a fee on Expenses, dated as the email was. Emails that
 * are already recorded (the same email forwarded twice) are not counted again.
 */
export async function addReviewedFeesAction(ids: string[], dollars: number): Promise<ForwardingResult> {
  const input = priceSchema.safeParse({ ids, dollars });
  if (!input.success) return { ok: false, message: "Enter a price between $0.01 and $10,000." };
  const cents = Math.round(input.data.dollars * 100);
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { ok: false, message: "Sign in again." };
  const userId = auth.user.id;

  const { data } = await supabase.from("inbound_emails").select("id, received_at, subject, firm_name, kind, category, status, amount_cents").in("id", input.data.ids);
  type Row = { id: string; received_at: string; subject: string | null; firm_name: string | null; kind: string; category: string | null; status: string; amount_cents: number | null };
  const firms = new Set(FIRM_EMAIL_IDENTITIES.map((f) => f.firm));
  const vendors = new Set(TOOL_VENDORS.map((v) => v.name));
  const rows = ((data ?? []) as Row[]).filter(
    (r) => r.status === "needs_review" && r.kind === "fee" && r.amount_cents === null && !!r.firm_name && !!r.category && EXPENSE_CATEGORIES.includes(r.category as never) && (firms.has(r.firm_name) || vendors.has(r.firm_name)),
  );
  if (!rows.length) return { ok: false, message: "Those emails can’t be added from here. Use Add expense on the Expenses page." };

  const admin = createAdminClient();
  let added = 0;
  let already = 0;
  for (const r of rows) {
    const isVendor = !firms.has(r.firm_name!);
    const description = (isVendor ? `${r.firm_name}: ${r.subject ?? ""}` : `From email: ${r.subject ?? ""}`).slice(0, 200);
    const incurredOn = r.received_at.slice(0, 10);
    // The same email forwarded twice has the same subject and date.
    const { data: dupe } = await admin.from("expenses").select("id").eq("user_id", userId).eq("description", description).eq("incurred_on", incurredOn).eq("category", r.category!).limit(1);
    if (dupe?.length) {
      already++;
      await admin.from("inbound_emails").update({ status: "duplicate", note: "Already recorded" }).eq("id", r.id).eq("user_id", userId);
      continue;
    }
    const fee = { user_id: userId, account_id: null, firm_name: isVendor ? null : r.firm_name, category: r.category!, description, amount_cents: cents, incurred_on: incurredOn, source: "email" as const };
    const { data: row, error } = await admin.from("expenses").insert(fee).select("id").single();
    if (error) {
      console.error("[forwarding] add price", error.message);
      revalidatePath("/app/settings");
      revalidatePath("/app/expenses");
      return { ok: false, message: added ? `Added ${added}, then something went wrong. Click Refresh and try again.` : "Couldn’t add it. Try again." };
    }
    added++;
    await admin.from("inbound_emails").update({ status: "added", amount_cents: cents, note: null, expense_id: (row as { id: string }).id }).eq("id", r.id).eq("user_id", userId);
  }
  await admin.from("audit_logs").insert({ user_id: userId, action: "forwarding.price_added", entity_type: "expense", metadata: { count: added } });
  revalidatePath("/app/settings");
  revalidatePath("/app/expenses");
  const parts = [`Added ${added} ${added === 1 ? "fee" : "fees"} to Expenses.`];
  if (already) parts.push(`${already} ${already === 1 ? "was" : "were"} already recorded.`);
  return { ok: true, message: parts.join(" ") };
}
