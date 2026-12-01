import "server-only";
import { entitlementsFor, type Entitlements, type PlanTier } from "@/lib/billing/plans";
import type { Supabase } from "./session.server";

export interface PlanState {
  plan: PlanTier;
  status: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  hasCustomer: boolean;
}

/** The user's subscription row and role, read with their own session (RLS). */
export async function loadPlanState(supabase: Supabase, userId: string): Promise<{ sub: PlanState; isAdmin: boolean }> {
  const [{ data: sub }, { data: profile }] = await Promise.all([
    supabase.from("subscriptions").select("plan, status, current_period_end, cancel_at_period_end, stripe_customer_id").eq("user_id", userId).maybeSingle(),
    supabase.from("profiles").select("role").eq("id", userId).maybeSingle(),
  ]);
  const s = sub as { plan: PlanTier; status: string | null; current_period_end: string | null; cancel_at_period_end: boolean; stripe_customer_id: string | null } | null;
  return {
    sub: {
      plan: s?.plan ?? "free",
      status: s?.status ?? null,
      currentPeriodEnd: s?.current_period_end ?? null,
      cancelAtPeriodEnd: s?.cancel_at_period_end ?? false,
      hasCustomer: Boolean(s?.stripe_customer_id),
    },
    isAdmin: (profile as { role?: string } | null)?.role === "admin",
  };
}

export async function loadEntitlements(supabase: Supabase, userId: string): Promise<Entitlements> {
  const { sub, isAdmin } = await loadPlanState(supabase, userId);
  return entitlementsFor(sub, isAdmin);
}
