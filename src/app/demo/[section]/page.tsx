import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DEMO_NAV } from "@/components/app/nav";
import { Button } from "@/components/ui/button";

const DESCRIPTIONS: Record<string, string> = {
  calendar: "A monthly calendar of daily net P&L, winning and losing days, trade counts, payout and activation dates, filterable by account and firm, with manual entries and CSV imports that never double-count.",
  expenses: "Record evaluation, activation, reset and monthly fees, platform and market-data subscriptions and other costs, and see gross payouts, net cash profit and return on fees by month, firm and account.",
  analytics: "Profitability by month, firm and account, and portfolio reporting across your whole account stack.",
  rules: "A versioned library of firm rule templates with official source links, verification dates and per-account overrides.",
  notifications: "In-app and email alerts for drawdown and daily-loss proximity, estimated payout eligibility, consistency, stale data and rule updates.",
  settings: "Profile, warning thresholds, notification preferences, data export and account deletion.",
  billing: "Plans, upgrades and downgrades, and the Stripe billing portal.",
};

export function generateStaticParams() {
  return DEMO_NAV.filter((n) => n.milestone).map((n) => ({ section: n.href.split("/").pop()! }));
}

export async function generateMetadata({ params }: { params: Promise<{ section: string }> }): Promise<Metadata> {
  const { section } = await params;
  const item = DEMO_NAV.find((n) => n.href === `/demo/${section}`);
  return { title: item ? `${item.label} · Demo` : "Demo" };
}

export default async function PlannedSectionPage({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  const item = DEMO_NAV.find((n) => n.href === `/demo/${section}` && n.milestone);
  if (!item) notFound();
  const Icon = item.icon;
  return (
    <div className="mx-auto max-w-xl py-16 text-center">
      <Icon className="mx-auto size-6 text-accent" aria-hidden />
      <h1 className="mt-4 text-xl font-semibold">{item.label}</h1>
      <p className="mt-2 text-sm text-muted">{DESCRIPTIONS[section]}</p>
      <p className="mt-4 text-sm text-subtle">Not built yet — planned for Milestone {item.milestone}.</p>
      <Button asChild variant="secondary" className="mt-6"><Link href="/demo">Back to overview</Link></Button>
    </div>
  );
}
