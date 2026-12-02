import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { PlanTier } from "@/lib/billing/plans";

/*
 * Read-only data for the admin dashboard. Uses the service-role client
 * (cross-user totals and sign-in emails aren't visible through RLS), so it
 * must only be called after the caller has been confirmed as an admin.
 * It returns counts and statuses — never anyone's trading figures.
 */

export interface AdminStats {
  users: number;
  signups7d: number;
  signups30d: number;
  onboarded: number;
  plans: Record<PlanTier, number>;
  paying: number;
  pastDue: number;
  accounts: number;
  activeAccounts: number;
  imports30d: { completed: number; failed: number; pending: number };
  notifications7d: number;
}

export interface AdminUser {
  id: string;
  email: string;
  createdAt: string;
  lastSignInAt: string | null;
  confirmed: boolean;
  role: string;
  plan: PlanTier;
  status: string | null;
  accounts: number;
  activeAccounts: number;
}

export interface AdminImport {
  id: string;
  userEmail: string;
  fileName: string | null;
  platform: string | null;
  rows: number;
  status: string;
  createdAt: string;
}

export interface AdminAuditEntry {
  id: number;
  userEmail: string | null;
  action: string;
  entityType: string | null;
  createdAt: string;
  metadata: Record<string, unknown>;
}

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();

async function count(q: PromiseLike<{ count: number | null }>): Promise<number> {
  return (await q).count ?? 0;
}

export async function loadAdminStats(): Promise<AdminStats> {
  const db = createAdminClient();
  const head = { count: "exact" as const, head: true };
  const [users, s7, s30, onboarded, accounts, active, notes, subs, imports] = await Promise.all([
    count(db.from("profiles").select("id", head)),
    count(db.from("profiles").select("id", head).gte("created_at", daysAgo(7))),
    count(db.from("profiles").select("id", head).gte("created_at", daysAgo(30))),
    count(db.from("profiles").select("id", head).not("onboarding_completed_at", "is", null)),
    count(db.from("trading_accounts").select("id", head)),
    count(db.from("trading_accounts").select("id", head).is("archived_at", null)),
    count(db.from("notifications").select("id", head).gte("created_at", daysAgo(7))),
    db.from("subscriptions").select("plan, status"),
    db.from("trade_imports").select("status").gte("created_at", daysAgo(30)),
  ]);
  const plans: Record<PlanTier, number> = { free: 0, pro: 0, elite: 0 };
  let paying = 0;
  let pastDue = 0;
  for (const s of (subs.data ?? []) as { plan: PlanTier; status: string | null }[]) {
    const good = s.status === "active" || s.status === "trialing" || s.status === "past_due";
    const plan: PlanTier = s.plan !== "free" && good ? s.plan : "free";
    plans[plan]++;
    if (plan !== "free") paying++;
    if (s.status === "past_due") pastDue++;
  }
  const imp = { completed: 0, failed: 0, pending: 0 };
  for (const i of (imports.data ?? []) as { status: keyof typeof imp }[]) if (i.status in imp) imp[i.status]++;
  return { users, signups7d: s7, signups30d: s30, onboarded, plans, paying, pastDue, accounts, activeAccounts: active, imports30d: imp, notifications7d: notes };
}

/** One page of users (newest first), optionally filtered by email. */
export async function loadAdminUsers(opts: { page: number; perPage: number; query: string }): Promise<{ users: AdminUser[]; hasMore: boolean }> {
  const db = createAdminClient();
  const { data, error } = await db.auth.admin.listUsers({ page: opts.page, perPage: opts.perPage });
  if (error) throw new Error("Couldn’t list users");
  const q = opts.query.trim().toLowerCase();
  const list = data.users
    .filter((u) => !q || (u.email ?? "").toLowerCase().includes(q))
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  const ids = list.map((u) => u.id);
  if (!ids.length) return { users: [], hasMore: data.users.length === opts.perPage };
  const [profiles, subs, accts] = await Promise.all([
    db.from("profiles").select("id, role").in("id", ids),
    db.from("subscriptions").select("user_id, plan, status").in("user_id", ids),
    db.from("trading_accounts").select("user_id, archived_at").in("user_id", ids),
  ]);
  const role = new Map(((profiles.data ?? []) as { id: string; role: string }[]).map((p) => [p.id, p.role]));
  const sub = new Map(((subs.data ?? []) as { user_id: string; plan: PlanTier; status: string | null }[]).map((s) => [s.user_id, s]));
  const counts = new Map<string, { all: number; active: number }>();
  for (const a of (accts.data ?? []) as { user_id: string; archived_at: string | null }[]) {
    const c = counts.get(a.user_id) ?? { all: 0, active: 0 };
    c.all++;
    if (!a.archived_at) c.active++;
    counts.set(a.user_id, c);
  }
  return {
    users: list.map((u) => ({
      id: u.id,
      email: u.email ?? "(no email)",
      createdAt: u.created_at,
      lastSignInAt: u.last_sign_in_at ?? null,
      confirmed: Boolean(u.email_confirmed_at),
      role: role.get(u.id) ?? "user",
      plan: sub.get(u.id)?.plan ?? "free",
      status: sub.get(u.id)?.status ?? null,
      accounts: counts.get(u.id)?.all ?? 0,
      activeAccounts: counts.get(u.id)?.active ?? 0,
    })),
    hasMore: data.users.length === opts.perPage,
  };
}

/** Emails for a set of user ids (looked up one by one; small sets only). */
async function emailsFor(ids: string[]): Promise<Map<string, string>> {
  const db = createAdminClient();
  const unique = [...new Set(ids)].slice(0, 100);
  const pairs = await Promise.all(unique.map(async (id) => [id, (await db.auth.admin.getUserById(id)).data.user?.email ?? "(deleted user)"] as const));
  return new Map(pairs);
}

export async function loadRecentImports(limit = 20): Promise<AdminImport[]> {
  const db = createAdminClient();
  const { data } = await db.from("trade_imports").select("id, user_id, file_name, platform, row_count, status, created_at").order("created_at", { ascending: false }).limit(limit);
  const rows = (data ?? []) as { id: string; user_id: string; file_name: string | null; platform: string | null; row_count: number; status: string; created_at: string }[];
  const emails = await emailsFor(rows.map((r) => r.user_id));
  return rows.map((r) => ({ id: r.id, userEmail: emails.get(r.user_id) ?? "", fileName: r.file_name, platform: r.platform, rows: r.row_count, status: r.status, createdAt: r.created_at }));
}

export async function loadAuditLog(opts: { limit: number; action: string }): Promise<AdminAuditEntry[]> {
  const db = createAdminClient();
  let q = db.from("audit_logs").select("id, user_id, action, entity_type, metadata, created_at").order("id", { ascending: false }).limit(opts.limit);
  if (opts.action) q = q.like("action", `${opts.action.replace(/[%_]/g, "")}%`);
  const { data } = await q;
  const rows = (data ?? []) as { id: number; user_id: string | null; action: string; entity_type: string | null; metadata: Record<string, unknown>; created_at: string }[];
  const emails = await emailsFor(rows.flatMap((r) => (r.user_id ? [r.user_id] : [])));
  return rows.map((r) => ({ id: r.id, userEmail: r.user_id ? emails.get(r.user_id) ?? null : null, action: r.action, entityType: r.entity_type, createdAt: r.created_at, metadata: r.metadata }));
}
