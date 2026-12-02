import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { Sidebar } from "@/components/app/sidebar";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { loadRuleTemplates, loadWorkspace } from "@/lib/data/workspace.server";
import { loadPlanState } from "@/lib/data/entitlements.server";
import { DEFAULT_WARNING_LEVELS } from "@/lib/engine";
import { LiveWorkspaceProvider } from "@/lib/workspace/live-provider";
import { TradovateAutoSync } from "./settings/connections";
import { isTradovateConfigured } from "@/lib/integrations/tradovate/config.server";
import { syncNotifications } from "@/lib/notifications/sync.server";
import { emailConfigured } from "@/lib/email/send.server";
import { NotificationBell } from "@/components/app/notification-bell";
import type { AppNotification } from "@/lib/notifications/types";

// Per-user and cookie-based: never prerender.
export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: { default: "Overview", template: "%s · FundedHQ" }, robots: { index: false } };

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  if (!isSupabaseConfigured()) redirect("/login");
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  const user = data.user;
  if (!user) redirect("/login?next=/app");

  const { data: profile } = await supabase.from("profiles").select("display_name, role, onboarding_completed_at, caution_at_or_below_bps, high_risk_below_bps").eq("id", user.id).maybeSingle();
  if (!profile?.onboarding_completed_at) redirect("/onboarding");

  const [workspace, ruleTemplates, planState, notes, prefs, tradovate] = await Promise.all([
    loadWorkspace(supabase),
    loadRuleTemplates(supabase, { publishedOnly: true }),
    loadPlanState(supabase, user.id),
    supabase.from("notifications").select("id, type, title, body, account_id, read_at, created_at").order("created_at", { ascending: false }).limit(50),
    supabase.from("notification_preferences").select("in_app_enabled, email_enabled, types").eq("user_id", user.id).maybeSingle(),
    supabase.from("integration_connections").select("status").eq("provider", "tradovate").maybeSingle(),
  ]);
  // Keep Tradovate-linked accounts current while the app is open.
  const tradovateSyncing = isTradovateConfigured() && (tradovate.data?.status === "active" || tradovate.data?.status === "error");
  const notifications: AppNotification[] = ((notes.data ?? []) as { id: string; type: string; title: string; body: string | null; account_id: string | null; read_at: string | null; created_at: string }[]).map((n) => ({
    id: n.id, type: n.type, title: n.title, body: n.body ?? "", accountId: n.account_id, read: n.read_at !== null, createdAt: n.created_at,
  }));
  const pr = prefs.data as { in_app_enabled: boolean; email_enabled: boolean; types: Record<string, boolean> } | null;
  const notificationPrefs = { inApp: pr?.in_app_enabled ?? true, email: pr?.email_enabled ?? false, types: pr?.types ?? {} };

  // Check for new alerts after the page is sent, so it never slows the page down.
  // Layouts re-render on first load and after every saved change, which is when alerts can change.
  after(async () => {
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return;
    try {
      await syncNotifications(user.id, { sendEmail: true });
    } catch (e) {
      console.error("[notifications] sync failed:", e instanceof Error ? e.message : "unknown");
    }
  });
  const canEditRules = profile.role === "admin";
  const warningLevels = {
    cautionAtOrBelowBps: (profile.caution_at_or_below_bps as number | null) ?? DEFAULT_WARNING_LEVELS.cautionAtOrBelowBps,
    highRiskBelowBps: (profile.high_risk_below_bps as number | null) ?? DEFAULT_WARNING_LEVELS.highRiskBelowBps,
  };
  const name = (profile.display_name as string | null) || user.email || "Your account";

  return (
    <LiveWorkspaceProvider accounts={workspace.accounts} expenses={workspace.expenses} receivedPayouts={workspace.receivedPayouts} warningLevels={warningLevels} ruleTemplates={ruleTemplates} canEditRules={canEditRules} subscription={{ plan: planState.sub.plan, status: planState.sub.status }} notifications={notifications} notificationPrefs={notificationPrefs} emailAvailable={emailConfigured()}>
      {tradovateSyncing ? <TradovateAutoSync /> : null}
      <div className="flex min-h-dvh flex-col lg:flex-row">
        <Sidebar basePath="/app" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-end gap-3 border-b border-line px-4 py-2 text-xs text-muted sm:px-6">
            <NotificationBell />
            <span className="truncate" title={user.email ?? undefined}>{name}</span>
            <form action="/auth/signout" method="post">
              <button type="submit" className="rounded-md px-2 py-1 hover:bg-card hover:text-fg">Sign out</button>
            </form>
          </div>
          <main id="main" className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
            {children}
          </main>
        </div>
      </div>
    </LiveWorkspaceProvider>
  );
}
