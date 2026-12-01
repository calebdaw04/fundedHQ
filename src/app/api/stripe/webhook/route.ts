import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { getStripe, liveAllowed, stripeMode } from "@/lib/billing/stripe.server";
import { syncSubscription } from "@/lib/billing/sync.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Stripe webhook. The signature is verified against STRIPE_WEBHOOK_SECRET using
 * the raw body; anything unsigned or tampered with is rejected. Subscriptions
 * are re-read from Stripe before saving, so retries and out-of-order events are safe.
 */
export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret || stripeMode() === "not_configured") return NextResponse.json({ error: "Webhook not configured" }, { status: 503 });
  const signature = req.headers.get("stripe-signature");
  if (!signature) return NextResponse.json({ error: "Missing signature" }, { status: 400 });

  let stripe: Stripe;
  let event: Stripe.Event;
  try {
    stripe = getStripe();
    event = stripe.webhooks.constructEvent(await req.text(), signature, secret);
  } catch {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  // Live-mode events are ignored unless live payments were explicitly authorised.
  if (event.livemode && !liveAllowed()) return NextResponse.json({ received: true, ignored: "livemode" });

  let subscriptionId: string | null = null;
  switch (event.type) {
    case "checkout.session.completed": {
      const s = event.data.object as Stripe.Checkout.Session;
      subscriptionId = typeof s.subscription === "string" ? s.subscription : s.subscription?.id ?? null;
      break;
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
    case "customer.subscription.paused":
    case "customer.subscription.resumed":
      subscriptionId = (event.data.object as Stripe.Subscription).id;
      break;
    default:
      return NextResponse.json({ received: true });
  }
  if (!subscriptionId) return NextResponse.json({ received: true });

  try {
    const sub = await stripe.subscriptions.retrieve(subscriptionId);
    const result = await syncSubscription(sub);
    if (!result.ok) console.error("[stripe webhook] not synced:", event.type, result.reason);
  } catch (e) {
    console.error("[stripe webhook] failed:", event.type, e instanceof Error ? e.message : "unknown");
    // A 500 makes Stripe retry later.
    return NextResponse.json({ error: "Sync failed" }, { status: 500 });
  }
  return NextResponse.json({ received: true });
}
