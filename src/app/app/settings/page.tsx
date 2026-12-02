import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { PageHeader } from "@/components/app/page-header";
import { SettingsForms } from "./settings-forms";
import { Connections, type TradovateLinkView } from "./connections";
import { isTradovateConfigured } from "@/lib/integrations/tradovate/config.server";

export const metadata: Metadata = { title: "Settings" };

type ConnectionsStatus = "active" | "error" | "revoked" | "pending";

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ tradovate?: string }> }) {
  const { tradovate } = await searchParams;
  if (!isSupabaseConfigured()) redirect("/login");
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login?next=/app/settings");
  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name, caution_at_or_below_bps, high_risk_below_bps, timezone")
    .eq("id", data.user.id)
    .maybeSingle();
  const [{ data: conn }, { data: links }, { data: accounts }] = await Promise.all([
    supabase.from("integration_connections").select("status, last_synced_at, last_error").eq("provider", "tradovate").maybeSingle(),
    supabase.from("integration_account_links").select("id, provider_account_name, environment, trading_account_id, last_balance_cents, last_synced_at").order("provider_account_name"),
    supabase.from("trading_accounts").select("id, nickname, firm_name").is("archived_at", null).order("nickname"),
  ]);
  const linkViews: TradovateLinkView[] = ((links ?? []) as Record<string, unknown>[]).map((l) => ({
    id: l.id as string,
    name: l.provider_account_name as string,
    environment: l.environment as "demo" | "live",
    tradingAccountId: (l.trading_account_id as string | null) ?? null,
    lastBalanceCents: (l.last_balance_cents as number | null) ?? null,
    lastSyncedAt: (l.last_synced_at as string | null) ?? null,
  }));
  return (
    <div className="space-y-6">
      <PageHeader title="Settings" description="Your profile, connected platforms, data export and account deletion." />
      <SettingsForms
        email={data.user.email ?? ""}
        displayName={(profile?.display_name as string | null) ?? ""}
        cautionPct={((profile?.caution_at_or_below_bps as number | undefined) ?? 5000) / 100}
        highRiskPct={((profile?.high_risk_below_bps as number | undefined) ?? 2500) / 100}
        timezone={(profile?.timezone as string | undefined) ?? "America/Chicago"}
      />
      <Connections
        available={isTradovateConfigured()}
        status={((conn?.status as ConnectionsStatus | undefined) ?? "none")}
        lastSyncedAt={(conn?.last_synced_at as string | null | undefined) ?? null}
        lastError={(conn?.last_error as string | null | undefined) ?? null}
        links={linkViews}
        accounts={((accounts ?? []) as { id: string; nickname: string; firm_name: string }[]).map((a) => ({ id: a.id, label: `${a.nickname} (${a.firm_name})` }))}
        notice={typeof tradovate === "string" ? tradovate.slice(0, 20) : null}
      />
    </div>
  );
}
