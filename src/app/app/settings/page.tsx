import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { PageHeader } from "@/components/app/page-header";
import { SettingsForms } from "./settings-forms";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  if (!isSupabaseConfigured()) redirect("/login");
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login?next=/app/settings");
  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name, caution_at_or_below_bps, high_risk_below_bps, timezone")
    .eq("id", data.user.id)
    .maybeSingle();
  return (
    <div className="space-y-6">
      <PageHeader title="Settings" description="Your profile, data export and account deletion." />
      <SettingsForms
        email={data.user.email ?? ""}
        displayName={(profile?.display_name as string | null) ?? ""}
        cautionPct={((profile?.caution_at_or_below_bps as number | undefined) ?? 5000) / 100}
        highRiskPct={((profile?.high_risk_below_bps as number | undefined) ?? 2500) / 100}
        timezone={(profile?.timezone as string | undefined) ?? "America/Chicago"}
      />
    </div>
  );
}
