"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { inboundConfig, isInboundConfigured } from "@/lib/inbound/config.server";
import { processReceivedEmail } from "@/lib/inbound/process.server";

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
