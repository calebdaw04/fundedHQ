/**
 * What each plan includes. Mirrors the published pricing in src/lib/site.ts
 * (plans). Change both together. Admins get everything.
 */
export type PlanTier = "free" | "pro" | "elite";

export type Feature =
  | "payouts"
  | "consistency"
  | "calendar"
  | "expenses"
  | "csv"
  | "notifications"
  | "analytics"
  | "bulk";

export interface Entitlements {
  plan: PlanTier;
  /** Maximum active (non-archived) accounts; null = no fixed limit (fair use). */
  accountLimit: number | null;
  features: ReadonlySet<Feature>;
  /** True when the plan comes from the admin role rather than a subscription. */
  viaAdmin: boolean;
}

const PRO_FEATURES: Feature[] = ["payouts", "consistency", "calendar", "expenses", "csv", "notifications"];
const ELITE_FEATURES: Feature[] = [...PRO_FEATURES, "analytics", "bulk"];

export const PLAN_LIMITS: Record<PlanTier, { accountLimit: number | null; features: Feature[] }> = {
  free: { accountLimit: 2, features: [] },
  pro: { accountLimit: 10, features: PRO_FEATURES },
  elite: { accountLimit: null, features: ELITE_FEATURES },
};

/** Fair-use ceiling for unlimited plans, enforced in the database. */
export const FAIR_USE_ACCOUNT_LIMIT = 500;

export const FEATURE_LABEL: Record<Feature, string> = {
  payouts: "Payout calculator",
  consistency: "Consistency tracker",
  calendar: "Trading calendar",
  expenses: "Expense tracking",
  csv: "CSV import and export",
  notifications: "Notifications",
  analytics: "Advanced analytics",
  bulk: "Bulk account management",
};

export const PLAN_NAME: Record<PlanTier, string> = { free: "Free", pro: "Pro", elite: "Elite" };

/** The lowest plan that includes a feature. */
export function planFor(feature: Feature): PlanTier {
  return PLAN_LIMITS.pro.features.includes(feature) ? "pro" : "elite";
}

/** Subscription statuses that keep paid features on. Past-due keeps them while Stripe retries payment. */
const PAID_STATUSES = new Set(["active", "trialing", "past_due"]);

export function entitlementsFor(sub: { plan: PlanTier; status: string | null } | null, isAdmin = false): Entitlements {
  if (isAdmin) return { plan: "elite", accountLimit: null, features: new Set(ELITE_FEATURES), viaAdmin: true };
  const paid = sub && sub.plan !== "free" && sub.status !== null && PAID_STATUSES.has(sub.status);
  const plan: PlanTier = paid ? sub!.plan : "free";
  return { plan, accountLimit: PLAN_LIMITS[plan].accountLimit, features: new Set(PLAN_LIMITS[plan].features), viaAdmin: false };
}

/** Everything unlocked (the demo). */
export const ALL_ACCESS: Entitlements = { plan: "elite", accountLimit: null, features: new Set(ELITE_FEATURES), viaAdmin: false };

export function can(e: Entitlements, f: Feature): boolean {
  return e.features.has(f);
}

/** How many more accounts can be added (Infinity when there's no fixed limit). */
export function accountsLeft(e: Entitlements, activeAccounts: number): number {
  return e.accountLimit === null ? Infinity : Math.max(0, e.accountLimit - activeAccounts);
}
