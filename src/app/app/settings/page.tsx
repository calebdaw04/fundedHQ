import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { PageHeader } from "@/components/app/page-header";
import { SettingsForms } from "./settings-forms";
import { Connections, type TradovateLinkView } from "./connections";
import { isTradovateConfigured } from "@/lib/integrations/tradovate/config.server";
import { inboundAddress, inboundConfig, inboundSetupProblems } from "@/lib/inbound/config.server";
import { FIRM_EMAIL_IDENTITIES, FIRM_SEARCH_NAMES, PAYOUT_SERVICES, TOOL_VENDORS } from "@/lib/inbound/parse";
import { Forwarding, type ForwardedEmailView } from "./forwarding";
import { Bank, type BankItemView, type BankReviewView } from "./bank";
import { plaidConfig } from "@/lib/plaid/client.server";

// "Try again" on a large batch of forwarded past receipts reads them all in this request.
export const maxDuration = 60;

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
  const inbound = inboundConfig();
  const [{ data: conn }, { data: links }, { data: accounts }, { data: forwarding }, { data: forwarded }] = await Promise.all([
    supabase.from("integration_connections").select("status, last_synced_at, last_error").eq("provider", "tradovate").maybeSingle(),
    supabase.from("integration_account_links").select("id, provider_account_name, environment, trading_account_id, last_balance_cents, last_synced_at").order("provider_account_name"),
    supabase.from("trading_accounts").select("id, nickname, firm_name").is("archived_at", null).order("nickname"),
    // These tables come with the email forwarding migration; before it runs they're just empty.
    supabase.from("inbound_addresses").select("token").maybeSingle(),
    supabase.from("inbound_emails").select("id, received_at, subject, firm_name, kind, category, amount_cents, status, note").order("received_at", { ascending: false }).limit(300),
  ]);
  // Bank connection tables come with the bank migration; before it runs they're just empty.
  const [{ data: bankItems }, { data: bankReview }, { data: bankAdded }] = await Promise.all([
    supabase.from("plaid_items").select("id, institution_name, status, last_synced_at, last_error").order("created_at"),
    supabase.from("bank_transactions").select("id, kind, firm_name, description, amount_cents, posted_on").eq("status", "needs_review").order("posted_on", { ascending: false }).limit(300),
    supabase.from("bank_transactions").select("kind").eq("status", "added").limit(5000),
  ]);
  const token = (forwarding as { token: string } | null)?.token ?? null;
  const forwardedViews: ForwardedEmailView[] = ((forwarded ?? []) as Record<string, unknown>[]).map((e) => ({
    id: e.id as string,
    receivedAt: e.received_at as string,
    subject: (e.subject as string | null) ?? null,
    firm: (e.firm_name as string | null) ?? null,
    kind: e.kind as ForwardedEmailView["kind"],
    category: (e.category as ForwardedEmailView["category"]) ?? null,
    amountCents: (e.amount_cents as number | null) ?? null,
    status: e.status as ForwardedEmailView["status"],
    note: (e.note as string | null) ?? null,
  }));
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
      <PageHeader title="Settings" description="Your profile, connected platforms, forwarded firm emails, data export and account deletion." />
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
      <Bank
        available={plaidConfig() !== null}
        sandbox={plaidConfig()?.environment !== "production"}
        items={((bankItems ?? []) as { id: string; institution_name: string | null; status: BankItemView["status"]; last_synced_at: string | null; last_error: string | null }[]).map((i) => ({ id: i.id, institution: i.institution_name, status: i.status, lastSyncedAt: i.last_synced_at, lastError: i.last_error }))}
        review={((bankReview ?? []) as { id: string; kind: "fee" | "payout"; firm_name: string | null; description: string | null; amount_cents: number; posted_on: string }[]).map((r): BankReviewView => ({ id: r.id, kind: r.kind, firm: r.firm_name, description: r.description ?? "", amountCents: Math.abs(Number(r.amount_cents)), date: r.posted_on }))}
        counts={{ fees: ((bankAdded ?? []) as { kind: string }[]).filter((r) => r.kind === "fee").length, payouts: ((bankAdded ?? []) as { kind: string }[]).filter((r) => r.kind === "payout").length }}
        firms={FIRM_EMAIL_IDENTITIES.map((f) => f.firm)}
      />
      <Forwarding
        available={inbound !== null}
        setupProblems={inbound ? [] : inboundSetupProblems()}
        address={inbound && token ? inboundAddress(token, inbound.domain) : null}
        emails={forwardedViews}
        firmDomains={[...FIRM_EMAIL_IDENTITIES.map((f) => f.domains[0]!), ...TOOL_VENDORS.flatMap((v) => v.domains)]}
        payoutFilter={`from:(${PAYOUT_SERVICES.flatMap((p) => p.domains).join(" OR ")}) (${FIRM_SEARCH_NAMES.join(" OR ")})`}
      />
    </div>
  );
}
