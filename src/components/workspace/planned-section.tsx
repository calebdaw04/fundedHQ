import Link from "next/link";
import { notFound } from "next/navigation";
import { navHref, WORKSPACE_NAV } from "@/components/app/nav";
import { Button } from "@/components/ui/button";

const DESCRIPTIONS: Record<string, string> = {
  calendar: "A monthly calendar of daily net P&L, winning and losing days, trade counts, payout and activation dates, filterable by account and firm, with manual entries and CSV imports that never double-count.",
  expenses: "Record evaluation, activation, reset and monthly fees, platform and market-data subscriptions and other costs, and see gross payouts, net cash profit and return on fees by month, firm and account.",
  analytics: "Profitability by month, firm and account, and portfolio reporting across your whole account stack.",
  rules: "A versioned library of firm rule templates with official source links, verification dates and per-account overrides.",
  notifications: "In-app and email alerts for drawdown and daily-loss proximity, estimated payout eligibility, consistency, stale data and rule updates.",
  billing: "Plans, upgrades and downgrades, and the Stripe billing portal.",
};

export function plannedSegments(): string[] {
  return WORKSPACE_NAV.filter((n) => n.milestone).map((n) => n.segment);
}

export function plannedLabel(segment: string): string | null {
  return WORKSPACE_NAV.find((n) => n.segment === segment && n.milestone)?.label ?? null;
}

/** Placeholder for a section that isn't built yet. Says so plainly. */
export function PlannedSection({ segment, basePath }: { segment: string; basePath: string }) {
  const item = WORKSPACE_NAV.find((n) => n.segment === segment && n.milestone);
  if (!item) notFound();
  const Icon = item.icon;
  return (
    <div className="mx-auto max-w-xl py-16 text-center">
      <Icon className="mx-auto size-6 text-accent" aria-hidden />
      <h1 className="mt-4 text-xl font-semibold">{item.label}</h1>
      <p className="mt-2 text-sm text-muted">{DESCRIPTIONS[segment]}</p>
      <p className="mt-4 text-sm text-subtle">Not built yet — planned for Milestone {item.milestone}.</p>
      <Button asChild variant="secondary" className="mt-6"><Link href={navHref(basePath, "")}>Back to overview</Link></Button>
    </div>
  );
}
