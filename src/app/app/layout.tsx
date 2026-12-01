import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Sidebar } from "@/components/app/sidebar";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { loadRuleTemplates, loadWorkspace } from "@/lib/data/workspace.server";
import { DEFAULT_WARNING_LEVELS } from "@/lib/engine";
import { LiveWorkspaceProvider } from "@/lib/workspace/live-provider";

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

  const [workspace, ruleTemplates] = await Promise.all([loadWorkspace(supabase), loadRuleTemplates(supabase, { publishedOnly: true })]);
  const canEditRules = profile.role === "admin";
  const warningLevels = {
    cautionAtOrBelowBps: (profile.caution_at_or_below_bps as number | null) ?? DEFAULT_WARNING_LEVELS.cautionAtOrBelowBps,
    highRiskBelowBps: (profile.high_risk_below_bps as number | null) ?? DEFAULT_WARNING_LEVELS.highRiskBelowBps,
  };
  const name = (profile.display_name as string | null) || user.email || "Your account";

  return (
    <LiveWorkspaceProvider accounts={workspace.accounts} expenses={workspace.expenses} warningLevels={warningLevels} ruleTemplates={ruleTemplates} canEditRules={canEditRules}>
      <div className="flex min-h-dvh flex-col lg:flex-row">
        <Sidebar basePath="/app" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-end gap-3 border-b border-line px-4 py-2 text-xs text-muted sm:px-6">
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
