import "server-only";
import type Stripe from "stripe";
import { createAdminClient } from "@/lib/supabase/admin";
import { planForPrice } from "./stripe.server";
import type { PlanTier } from "./plans";

const STATUSES = new Set(["trialing", "active", "past_due", "canceled", "unpaid", "incomplete", "incomplete_expired", "paused"]);

/**
 * Write a Stripe subscription's current state to the user's subscriptions row.
 * Always called with a freshly retrieved subscription, so event order doesn't matter.
 * Uses the service-role client: users can't write their own subscription row.
 */
export async function syncSubscription(sub: Stripe.Subscription): Promise<{ ok: boolean; reason?: string }> {
  const admin = createAdminClient();
  const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  let userId = (sub.metadata?.user_id as string | undefined) ?? null;
  if (!userId) {
    const { data } = await admin.from("subscriptions").select("user_id").eq("stripe_customer_id", customerId).maybeSingle();
    userId = (data as { user_id: string } | null)?.user_id ?? null;
  }
  if (!userId) return { ok: false, reason: "no user for this customer" };

  const item = sub.items.data[0];
  const ended = sub.status === "canceled" || sub.status === "incomplete_expired";
  const plan: PlanTier = ended ? "free" : planForPrice(item?.price.id) ?? "free";
  const periodEnd = item?.current_period_end ? new Date(item.current_period_end * 1000).toISOString() : null;

  const { error } = await admin
    .from("subscriptions")
    .update({
      stripe_customer_id: customerId,
      stripe_subscription_id: sub.id,
      plan,
      status: STATUSES.has(sub.status) ? sub.status : null,
      current_period_end: periodEnd,
      cancel_at_period_end: sub.cancel_at_period_end,
    })
    .eq("user_id", userId);
  if (error) return { ok: false, reason: error.message };
  await admin.from("audit_logs").insert({ user_id: userId, action: "billing.sync", entity_type: "subscription", metadata: { plan, status: sub.status } });
  return { ok: true };
}
