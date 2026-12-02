import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { loadPlanState } from "@/lib/data/entitlements.server";
import { priceIdFor, stripeMode } from "@/lib/billing/stripe.server";
import { BillingView } from "@/components/billing/billing-view";

export const metadata: Metadata = { title: "Billing" };

export default async function Page({ searchParams }: { searchParams: Promise<{ checkout?: string }> }) {
  if (!isSupabaseConfigured()) redirect("/login");
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login?next=/app/billing");
  const [{ sub, isAdmin }, { count }, { checkout }] = await Promise.all([
    loadPlanState(supabase, data.user.id),
    supabase.from("trading_accounts").select("id", { count: "exact", head: true }).is("archived_at", null),
    searchParams,
  ]);
  return (
    <BillingView
      mode="live"
      stripeMode={stripeMode()}
      plan={sub.plan}
      status={sub.status}
      currentPeriodEnd={sub.currentPeriodEnd}
      cancelAtPeriodEnd={sub.cancelAtPeriodEnd}
      hasCustomer={sub.hasCustomer}
      isAdmin={isAdmin}
      activeAccounts={count ?? 0}
      pricesReady={{ pro: Boolean(priceIdFor("pro")), elite: Boolean(priceIdFor("elite")) }}
      checkout={checkout === "success" || checkout === "cancelled" ? checkout : null}
    />
  );
}
