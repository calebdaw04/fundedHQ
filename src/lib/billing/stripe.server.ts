import "server-only";
import Stripe from "stripe";
import type { PlanTier } from "./plans";

/**
 * Stripe is used in TEST MODE only. A live secret key (sk_live_…) is refused
 * unless STRIPE_ALLOW_LIVE=true is set deliberately, so live payments can't be
 * switched on by accident.
 */
export type StripeMode = "not_configured" | "test" | "live" | "live_blocked";

export function stripeMode(): StripeMode {
  const key = process.env.STRIPE_SECRET_KEY ?? "";
  if (!key) return "not_configured";
  if (key.startsWith("sk_test_") || key.startsWith("rk_test_")) return "test";
  if (key.startsWith("sk_live_") || key.startsWith("rk_live_")) return process.env.STRIPE_ALLOW_LIVE === "true" ? "live" : "live_blocked";
  return "not_configured";
}

export function liveAllowed(): boolean {
  return stripeMode() === "live";
}

let client: Stripe | null = null;

export function getStripe(): Stripe {
  const mode = stripeMode();
  if (mode === "not_configured") throw new Error("Stripe isn’t set up (STRIPE_SECRET_KEY is missing).");
  if (mode === "live_blocked") throw new Error("A live Stripe key is set but live payments aren’t authorised (STRIPE_ALLOW_LIVE).");
  client ??= new Stripe(process.env.STRIPE_SECRET_KEY!, { appInfo: { name: "FundedHQ" } });
  return client;
}

/** The Stripe price for each paid plan, from the environment. */
export function priceIdFor(plan: Exclude<PlanTier, "free">): string | null {
  return (plan === "pro" ? process.env.STRIPE_PRICE_PRO_MONTHLY : process.env.STRIPE_PRICE_ELITE_MONTHLY) || null;
}

export function planForPrice(priceId: string | null | undefined): PlanTier | null {
  if (!priceId) return null;
  if (priceId === process.env.STRIPE_PRICE_PRO_MONTHLY) return "pro";
  if (priceId === process.env.STRIPE_PRICE_ELITE_MONTHLY) return "elite";
  return null;
}

export function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
}
