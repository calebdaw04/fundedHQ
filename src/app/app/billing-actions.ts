"use server";

import { getStripe, priceIdFor, siteUrl, stripeMode } from "@/lib/billing/stripe.server";
import { createAdminClient } from "@/lib/supabase/admin";
import { session, SIGNED_OUT } from "@/lib/data/session.server";
import { audit } from "@/lib/data/accounts.server";
import type { ActionResult } from "@/lib/validation/result";

type UrlResult = ActionResult<{ url: string }>;

function notReady(): UrlResult | null {
  const mode = stripeMode();
  if (mode === "not_configured") return { ok: false, error: "Billing isn’t set up on this server yet." };
  if (mode === "live_blocked") return { ok: false, error: "Live payments aren’t enabled." };
  return null;
}

/** The user's Stripe customer, created on first use. Stored with the service role (users can't edit billing rows). */
async function customerFor(userId: string, email: string | undefined): Promise<string> {
  const admin = createAdminClient();
  const { data } = await admin.from("subscriptions").select("stripe_customer_id").eq("user_id", userId).maybeSingle();
  const existing = (data as { stripe_customer_id: string | null } | null)?.stripe_customer_id;
  if (existing) return existing;
  const customer = await getStripe().customers.create({ email, metadata: { user_id: userId } });
  await admin.from("subscriptions").update({ stripe_customer_id: customer.id }).eq("user_id", userId);
  return customer.id;
}

/** Start Stripe Checkout for Pro or Elite. Existing subscribers change plan in the billing portal instead. */
export async function startCheckoutAction(planInput: unknown): Promise<UrlResult> {
  const s = await session();
  if (!s) return SIGNED_OUT as UrlResult;
  const blocked = notReady();
  if (blocked) return blocked;
  if (planInput !== "pro" && planInput !== "elite") return { ok: false, error: "Choose Pro or Elite." };
  const price = priceIdFor(planInput);
  if (!price) return { ok: false, error: "This plan’s Stripe price isn’t set up yet." };

  const { data: sub } = await s.supabase.from("subscriptions").select("plan, status").eq("user_id", s.user.id).maybeSingle();
  const current = sub as { plan: string; status: string | null } | null;
  if (current && current.plan !== "free" && current.status && ["active", "trialing", "past_due"].includes(current.status)) {
    return { ok: false, error: "You already have a subscription. Use “Manage billing” to change or cancel it." };
  }

  try {
    const customer = await customerFor(s.user.id, s.user.email);
    const checkout = await getStripe().checkout.sessions.create({
      mode: "subscription",
      customer,
      line_items: [{ price, quantity: 1 }],
      client_reference_id: s.user.id,
      subscription_data: { metadata: { user_id: s.user.id } },
      success_url: `${siteUrl()}/app/billing?checkout=success`,
      cancel_url: `${siteUrl()}/app/billing?checkout=cancelled`,
    });
    await audit(s.supabase, s.user.id, "billing.checkout_started", null, { plan: planInput });
    if (!checkout.url) return { ok: false, error: "Stripe didn’t return a checkout page. Try again." };
    return { ok: true, data: { url: checkout.url } };
  } catch (e) {
    console.error("[billing] checkout:", e instanceof Error ? e.message : "unknown");
    return { ok: false, error: "We couldn’t start checkout. Try again." };
  }
}

/** Open Stripe's billing portal to change plan, update the card or cancel. */
export async function openBillingPortalAction(): Promise<UrlResult> {
  const s = await session();
  if (!s) return SIGNED_OUT as UrlResult;
  const blocked = notReady();
  if (blocked) return blocked;
  const { data } = await s.supabase.from("subscriptions").select("stripe_customer_id").eq("user_id", s.user.id).maybeSingle();
  const customer = (data as { stripe_customer_id: string | null } | null)?.stripe_customer_id;
  if (!customer) return { ok: false, error: "There’s no billing account yet. Choose a plan first." };
  try {
    const portal = await getStripe().billingPortal.sessions.create({ customer, return_url: `${siteUrl()}/app/billing` });
    return { ok: true, data: { url: portal.url } };
  } catch (e) {
    console.error("[billing] portal:", e instanceof Error ? e.message : "unknown");
    return { ok: false, error: "We couldn’t open the billing portal. Check that it’s enabled in Stripe, then try again." };
  }
}
