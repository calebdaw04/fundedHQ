import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { loadAdminStats, loadAdminUsers, loadAuditLog, loadRecentImports } from "@/lib/admin/data.server";
import { PLAN_NAME } from "@/lib/billing/plans";
import { stripeMode } from "@/lib/billing/stripe.server";
import { emailConfigured } from "@/lib/email/send.server";
import { Badge, Card, CardBody, CardHeader, CardTitle, Input, Select } from "@/components/ui/primitives";
import { Kpi, PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Admin" };

const AUDIT_FILTERS = [
  ["", "All activity"],
  ["account.", "Accounts"],
  ["expense.", "Expenses"],
  ["import.", "Imports"],
  ["rules.", "Firm rules"],
  ["billing.", "Billing"],
  ["user.", "User (export, delete)"],
] as const;

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }) + " UTC" : "—");

/** Admins only; everyone else gets "not found". All data here is read-only. */
export default async function AdminPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string; audit?: string }> }) {
  if (!isSupabaseConfigured()) redirect("/login");
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login?next=/app/admin");
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", data.user.id).maybeSingle();
  if ((profile as { role?: string } | null)?.role !== "admin") notFound();
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return <PageHeader title="Admin" description="The admin dashboard needs SUPABASE_SERVICE_ROLE_KEY on the server." />;
  }

  const sp = await searchParams;
  const query = (sp.q ?? "").slice(0, 120);
  const page = Math.max(1, Math.min(1000, Number(sp.page) || 1));
  const audit = AUDIT_FILTERS.some(([k]) => k === sp.audit) ? (sp.audit as string) : "";
  const [stats, users, imports, log] = await Promise.all([
    loadAdminStats(),
    loadAdminUsers({ page, perPage: 50, query }),
    loadRecentImports(15),
    loadAuditLog({ limit: 60, action: audit }),
  ]);
  const href = (p: Record<string, string | number>) => `/app/admin?${new URLSearchParams(Object.entries({ q: query, page, audit, ...p }).filter(([, v]) => v !== "" && v !== 1).map(([k, v]) => [k, String(v)]))}`;
  const stripe = stripeMode();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Admin"
        description="Read-only overview of users, plans, imports and activity. Trading figures stay private to each user."
        actions={<Button asChild variant="secondary" size="sm" className="h-9"><Link href="/app/admin/rules">Rule editor</Link></Button>}
      />

      <section aria-label="Service status" className="flex flex-wrap gap-2 text-xs">
        <Badge tone={stripe === "test" ? "warn" : stripe === "live" ? "accent" : "neutral"}>Stripe: {stripe === "not_configured" ? "not set up" : stripe === "live_blocked" ? "live key blocked" : `${stripe} mode`}</Badge>
        <Badge tone={emailConfigured() ? "accent" : "neutral"}>Email: {emailConfigured() ? "set up" : "not set up"}</Badge>
        <Badge tone={process.env.CRON_SECRET ? "accent" : "neutral"}>Scheduled alerts: {process.env.CRON_SECRET ? "secret set" : "no CRON_SECRET"}</Badge>
      </section>

      <section aria-label="Totals" className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line md:grid-cols-4">
        <Kpi label="Users" value={<span className="num">{stats.users}</span>} sub={`${stats.signups7d} new this week · ${stats.signups30d} in 30 days`} />
        <Kpi label="Finished onboarding" value={<span className="num">{stats.onboarded}</span>} sub={stats.users ? `${Math.round((stats.onboarded / stats.users) * 100)}% of users` : undefined} />
        <Kpi label="Paying subscribers" value={<span className="num">{stats.paying}</span>} sub={`Free ${stats.plans.free} · Pro ${stats.plans.pro} · Elite ${stats.plans.elite}${stats.pastDue ? ` · ${stats.pastDue} past due` : ""}`} />
        <Kpi label="Trading accounts" value={<span className="num">{stats.activeAccounts}</span>} sub={`${stats.accounts} including archived`} />
        <Kpi label="Imports (30 days)" value={<span className="num">{stats.imports30d.completed}</span>} sub={`${stats.imports30d.failed} failed · ${stats.imports30d.pending} pending`} />
        <Kpi label="Alerts sent (7 days)" value={<span className="num">{stats.notifications7d}</span>} />
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Users</CardTitle>
          <form className="flex gap-2" action="/app/admin" method="get">
            <Input name="q" defaultValue={query} placeholder="Search email" aria-label="Search users by email" className="h-8 w-56 text-xs" />
            <Button type="submit" size="sm" variant="secondary">Search</Button>
          </form>
        </CardHeader>
        <div className="relative overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-[11px] text-subtle">
              <tr className="border-b border-line">
                {["Email", "Plan", "Accounts", "Joined", "Last sign-in", ""].map((h) => <th key={h} scope="col" className="px-4 py-2 text-left font-medium">{h}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {users.users.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-6 text-center text-muted">No users match.</td></tr>
              ) : users.users.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-2">{u.email}{!u.confirmed ? <span className="ml-2 text-[11px] text-warn">unconfirmed</span> : null}</td>
                  <td className="px-4 py-2">{PLAN_NAME[u.plan]}{u.status && u.status !== "active" ? <span className="ml-1 text-[11px] text-subtle">({u.status})</span> : null}</td>
                  <td className="num px-4 py-2 text-muted">{u.activeAccounts}{u.accounts !== u.activeAccounts ? ` / ${u.accounts}` : ""}</td>
                  <td className="px-4 py-2 text-muted">{when(u.createdAt)}</td>
                  <td className="px-4 py-2 text-muted">{when(u.lastSignInAt)}</td>
                  <td className="px-4 py-2">{u.role === "admin" ? <Badge tone="accent">admin</Badge> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <CardBody className="flex justify-between text-xs text-muted">
          <span>{query ? `Search covers this page of users (page ${page}).` : `Page ${page}`}</span>
          <span className="flex gap-3">
            {page > 1 ? <Link className="underline" href={href({ page: page - 1 })}>Newer</Link> : null}
            {users.hasMore ? <Link className="underline" href={href({ page: page + 1 })}>Older</Link> : null}
          </span>
        </CardBody>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Recent imports</CardTitle></CardHeader>
          <ul className="divide-y divide-line text-sm">
            {imports.length === 0 ? <li className="px-4 py-6 text-center text-muted">No imports yet.</li> : imports.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-3 px-4 py-2">
                <div className="min-w-0">
                  <div className="truncate">{i.fileName ?? "(unnamed file)"}</div>
                  <div className="text-[11px] text-subtle">{i.userEmail} · {i.platform || "platform not given"} · {i.rows} rows · {when(i.createdAt)}</div>
                </div>
                <Badge tone={i.status === "completed" ? "accent" : i.status === "failed" ? "loss" : "neutral"}>{i.status}</Badge>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Audit log</CardTitle>
            <form action="/app/admin" method="get" className="flex gap-2">
              {query ? <input type="hidden" name="q" value={query} /> : null}
              <Select name="audit" defaultValue={audit} aria-label="Filter activity" className="h-8 w-auto text-xs">
                {AUDIT_FILTERS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
              </Select>
              <Button type="submit" size="sm" variant="secondary">Filter</Button>
            </form>
          </CardHeader>
          <ul className="max-h-[28rem] divide-y divide-line overflow-y-auto text-sm">
            {log.length === 0 ? <li className="px-4 py-6 text-center text-muted">No activity.</li> : log.map((e) => (
              <li key={e.id} className="px-4 py-2">
                <div className="flex justify-between gap-3"><span className="font-mono text-xs">{e.action}</span><span className="text-[11px] text-subtle">{when(e.createdAt)}</span></div>
                <div className="text-[11px] text-subtle">{e.userEmail ?? "deleted user"}{e.entityType ? ` · ${e.entityType}` : ""}</div>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
