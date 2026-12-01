"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getStripe, stripeMode } from "@/lib/billing/stripe.server";
import type { ActionResult } from "@/lib/validation/result";

const profileSchema = z.object({
  displayName: z.string().trim().max(80, "Use 80 characters or fewer."),
  cautionPct: z.coerce.number().min(1).max(100),
  highRiskPct: z.coerce.number().min(1).max(100),
  timezone: z.string().max(64).refine((tz) => {
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: tz });
      return true;
    } catch {
      return false;
    }
  }, "Choose a time zone from the list."),
});

export async function updateProfileAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { ok: false, error: "Your session has ended. Sign in again." };
  const parsed = profileSchema.safeParse({
    displayName: formData.get("displayName") ?? "",
    cautionPct: formData.get("cautionPct"),
    highRiskPct: formData.get("highRiskPct"),
    timezone: formData.get("timezone") ?? "America/Chicago",
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form." };
  const caution = Math.round(parsed.data.cautionPct * 100);
  const high = Math.round(parsed.data.highRiskPct * 100);
  if (high > caution) return { ok: false, error: "High risk must be at or below the caution level." };
  const { error } = await supabase
    .from("profiles")
    .update({ display_name: parsed.data.displayName || null, caution_at_or_below_bps: caution, high_risk_below_bps: high, timezone: parsed.data.timezone })
    .eq("id", data.user.id);
  if (error) return { ok: false, error: "We couldn’t save your settings. Try again." };
  revalidatePath("/app", "layout");
  return { ok: true, message: "Saved." };
}

export async function deleteUserAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { ok: false, error: "Your session has ended. Sign in again." };
  if (String(formData.get("confirm") ?? "").trim() !== "DELETE") return { ok: false, error: "Type DELETE to confirm." };

  let admin;
  try {
    admin = createAdminClient();
  } catch {
    return { ok: false, error: "Account deletion isn’t set up on this server yet (SUPABASE_SERVICE_ROLE_KEY is missing)." };
  }
  // Stop any paid subscription first, so the card isn't charged after the account is gone.
  const { data: sub } = await supabase.from("subscriptions").select("stripe_subscription_id, status").eq("user_id", data.user.id).maybeSingle();
  const subscription = sub as { stripe_subscription_id: string | null; status: string | null } | null;
  if (subscription?.stripe_subscription_id && subscription.status && !["canceled", "incomplete_expired"].includes(subscription.status)) {
    if (stripeMode() !== "test" && stripeMode() !== "live") {
      return { ok: false, error: "You have an active subscription, and billing isn’t reachable right now. Cancel it under Billing first, then delete your account." };
    }
    try {
      await getStripe().subscriptions.cancel(subscription.stripe_subscription_id);
    } catch (e) {
      console.error("[delete user] cancel subscription:", e instanceof Error ? e.message : "unknown");
      return { ok: false, error: "We couldn’t cancel your subscription, so your account wasn’t deleted. Cancel it under Billing, then try again." };
    }
  }
  await supabase.from("audit_logs").insert({ user_id: data.user.id, action: "user.delete" });
  // Deleting the auth user cascades to every row the user owns.
  const { error } = await admin.auth.admin.deleteUser(data.user.id);
  if (error) {
    console.error("[delete user]", error.message);
    return { ok: false, error: "We couldn’t delete your account. Try again, or contact support." };
  }
  await supabase.auth.signOut();
  redirect("/?account=deleted");
}
