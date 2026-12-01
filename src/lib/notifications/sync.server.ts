import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { deriveAccount } from "@/lib/demo/model";
import { DEFAULT_WARNING_LEVELS } from "@/lib/engine";
import { entitlementsFor, can, type PlanTier } from "@/lib/billing/plans";
import { loadRuleTemplates, loadWorkspace } from "@/lib/data/workspace.server";
import { sendAlertDigest } from "@/lib/email/send.server";
import { siteUrl } from "@/lib/billing/stripe.server";
import { computeAlerts, todayIn, typeEnabled } from "./rules";

type Admin = ReturnType<typeof createAdminClient>;

/**
 * Work out a user's alerts and store the new ones. Uses the service-role
 * client (users can't create notifications themselves), so every query is
 * filtered to `userId`. Safe to call often: existing keys are skipped.
 */
export async function syncNotifications(userId: string, opts: { admin?: Admin; sendEmail: boolean }): Promise<{ created: number; emailed: boolean }> {
  const admin = opts.admin ?? createAdminClient();
  const [{ data: profile }, { data: prefs }, { data: sub }] = await Promise.all([
    admin.from("profiles").select("role, timezone, caution_at_or_below_bps, high_risk_below_bps").eq("id", userId).maybeSingle(),
    admin.from("notification_preferences").select("in_app_enabled, email_enabled, types").eq("user_id", userId).maybeSingle(),
    admin.from("subscriptions").select("plan, status").eq("user_id", userId).maybeSingle(),
  ]);
  const p = profile as { role: string; timezone: string; caution_at_or_below_bps: number; high_risk_below_bps: number } | null;
  const pr = prefs as { in_app_enabled: boolean; email_enabled: boolean; types: Record<string, boolean> } | null;
  const s = sub as { plan: PlanTier; status: string | null } | null;
  if (!p || !pr || (!pr.in_app_enabled && !pr.email_enabled)) return { created: 0, emailed: false };
  if (!can(entitlementsFor(s, p.role === "admin"), "notifications")) return { created: 0, emailed: false };

  const today = todayIn(p.timezone || "UTC");
  const [workspace, templates] = await Promise.all([loadWorkspace(admin, undefined, userId), loadRuleTemplates(admin, { publishedOnly: true })]);
  const levels = { cautionAtOrBelowBps: p.caution_at_or_below_bps ?? DEFAULT_WARNING_LEVELS.cautionAtOrBelowBps, highRiskBelowBps: p.high_risk_below_bps ?? DEFAULT_WARNING_LEVELS.highRiskBelowBps };
  const derived = workspace.accounts.map((a) => deriveAccount(a, today, levels));
  const alerts = computeAlerts(derived, templates, today).filter((a) => typeEnabled(pr.types, a.type));
  if (!alerts.length) return { created: 0, emailed: false };

  const rows = alerts.map((a) => ({
    user_id: userId,
    account_id: a.accountId,
    type: a.type,
    title: a.title.slice(0, 160),
    body: a.body.slice(0, 2000),
    dedupe_key: a.dedupeKey.slice(0, 200),
    // In-app turned off: keep the record (so emails aren't repeated) but don't show it as unread.
    read_at: pr.in_app_enabled ? null : new Date().toISOString(),
  }));
  const { data: inserted, error } = await admin
    .from("notifications")
    .upsert(rows, { onConflict: "user_id,dedupe_key", ignoreDuplicates: true })
    .select("title, body");
  if (error) {
    console.error("[notifications] store failed:", error.message);
    return { created: 0, emailed: false };
  }
  const created = (inserted ?? []) as { title: string; body: string }[];
  let emailed = false;
  if (opts.sendEmail && pr.email_enabled && created.length) {
    const { data: user } = await admin.auth.admin.getUserById(userId);
    if (user.user?.email) emailed = await sendAlertDigest(user.user.email, created, siteUrl());
  }
  return { created: created.length, emailed };
}
