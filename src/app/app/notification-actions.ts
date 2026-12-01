"use server";

import { z } from "zod";
import { invalid, revalidateWorkspace, session, SIGNED_OUT } from "@/lib/data/session.server";
import { loadEntitlements } from "@/lib/data/entitlements.server";
import { can } from "@/lib/billing/plans";
import { NOTIFICATION_TYPES } from "@/lib/notifications/rules";
import type { ActionResult } from "@/lib/validation/result";

/* Users read, mark read and delete their own notifications (RLS). Creating them is the server's job. */

const idsSchema = z.union([z.literal("all"), z.array(z.uuid()).min(1).max(200)]);

export async function markNotificationsReadAction(input: unknown): Promise<ActionResult> {
  const s = await session();
  if (!s) return SIGNED_OUT;
  const ids = idsSchema.safeParse(input);
  if (!ids.success) return invalid("Nothing to mark as read.");
  let q = s.supabase.from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null);
  if (ids.data !== "all") q = q.in("id", ids.data);
  const { error } = await q;
  if (error) return invalid("We couldn’t update your notifications. Try again.");
  revalidateWorkspace();
  return { ok: true };
}

export async function deleteNotificationAction(input: unknown): Promise<ActionResult> {
  const s = await session();
  if (!s) return SIGNED_OUT;
  const id = z.uuid().safeParse(input);
  if (!id.success) return invalid("That notification no longer exists.");
  const { error } = await s.supabase.from("notifications").delete().eq("id", id.data);
  if (error) return invalid("We couldn’t delete the notification. Try again.");
  revalidateWorkspace();
  return { ok: true };
}

const typeKeys = NOTIFICATION_TYPES.map((t) => t.type) as [string, ...string[]];
const prefsSchema = z.object({
  inApp: z.boolean(),
  email: z.boolean(),
  types: z.record(z.enum(typeKeys), z.boolean()),
});

export async function updateNotificationPrefsAction(input: unknown): Promise<ActionResult> {
  const s = await session();
  if (!s) return SIGNED_OUT;
  const ent = await loadEntitlements(s.supabase, s.user.id);
  if (!can(ent, "notifications")) return invalid("Notifications are part of the Pro plan. Upgrade under Billing to use them.");
  const p = prefsSchema.safeParse(input);
  if (!p.success) return invalid("Those settings aren’t valid.");
  const { error } = await s.supabase
    .from("notification_preferences")
    .update({ in_app_enabled: p.data.inApp, email_enabled: p.data.email, types: p.data.types })
    .eq("user_id", s.user.id);
  if (error) return invalid("We couldn’t save your notification settings. Try again.");
  revalidateWorkspace();
  return { ok: true, message: "Saved." };
}
