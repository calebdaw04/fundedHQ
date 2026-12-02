"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isInboundConfigured } from "@/lib/inbound/config.server";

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
