import * as React from "react";
import { describeSplit, formatBps, formatCents, type Requirement } from "@/lib/engine";
import { TYPE_LABEL } from "@/lib/demo/model";
import { VERIFICATION_LABEL, type RuleTemplate } from "@/lib/rules/template";
import { Badge } from "@/components/ui/primitives";
import { shortDate } from "@/lib/utils";

const METHOD_LABEL = { static: "Static", eod_trailing: "End-of-day trailing", intraday_trailing: "Intraday trailing" } as const;
const UNKNOWN = <span className="text-subtle">Not on record</span>;

const money = (c: number | null | undefined) => (c === null || c === undefined ? UNKNOWN : formatCents(c, { whole: c % 100 === 0 }));
function req<T>(r: Requirement<T> | undefined, show: (v: T) => React.ReactNode) {
  if (r === undefined || r === null) return UNKNOWN;
  if (r === "none") return "None";
  return show(r);
}
const longDate = (d: string) => `${shortDate(d)}, ${d.slice(0, 4)}`;

export function VerificationBadge({ t }: { t: RuleTemplate }) {
  if (t.fictional) return <Badge tone="warn">Fictional demo template</Badge>;
  return <Badge tone={t.verificationStatus === "verified" ? "accent" : t.verificationStatus === "user_confirmed" ? "neutral" : "warn"}>{VERIFICATION_LABEL[t.verificationStatus]}</Badge>;
}

/** When the version applies, in words. */
export function appliesTo(t: RuleTemplate): string {
  const parts = [`Effective ${longDate(t.effectiveDate)}`];
  if (t.purchasedFrom && t.purchasedTo) parts.push(`accounts bought ${longDate(t.purchasedFrom)} – ${longDate(t.purchasedTo)}`);
  else if (t.purchasedFrom) parts.push(`accounts bought from ${longDate(t.purchasedFrom)}`);
  else if (t.purchasedTo) parts.push(`accounts bought until ${longDate(t.purchasedTo)}`);
  return parts.join(" · ");
}

/** Every rule in a template. Values the template doesn't know show as "Not on record". */
export function RuleTemplateDetails({ t }: { t: RuleTemplate }) {
  const d = t.drawdown;
  const p = t.payout;
  const rows: [string, React.ReactNode][] = [
    ["Account size", money(t.accountSize)],
    ["Drawdown method", d.method ? METHOD_LABEL[d.method] : UNKNOWN],
    ["Maximum drawdown", money(d.maxDrawdown)],
    ["Trailing stops at", d.trailingStopsAt === undefined ? UNKNOWN : d.trailingStopsAt === null ? "Never stops" : money(d.trailingStopsAt)],
    ["Daily loss limit", d.dailyLossLimit === undefined ? UNKNOWN : d.dailyLossLimit === null ? "None" : <>{money(d.dailyLossLimit)}{d.dailyLossHardBreach ? <span className="text-warn"> · hard breach</span> : d.dailyLossHardBreach === false ? " · locks for the day" : ""}</>],
    ["Measured on", d.basis ? (d.basis === "equity" ? "Equity (includes open P&L)" : "Balance") : UNKNOWN],
  ];
  if (t.accountType === "evaluation") {
    rows.push(["Profit target", money(t.profitTarget)], ["Minimum trading days", t.minTradingDaysToPass ?? UNKNOWN]);
  } else {
    const split = p.splitSchedule ? describeSplit(p.splitSchedule) : p.profitSplitBps != null ? formatBps(p.profitSplitBps, 0) : null;
    rows.push(
      ["Profit split (you keep)", split ?? UNKNOWN],
      ["Minimum payout", req(p.minPayout, (v) => money(v))],
      ["Maximum payout", req(p.maxPayout, (v) => money(v))],
      ["Trading days required", req(p.requiredTradingDays, (v) => v)],
      ["Winning days required", req(p.requiredWinningDays, (v) => `${v}${p.minWinningDayProfit ? ` (≥ ${formatCents(p.minWinningDayProfit, { whole: true })} each)` : ""}`)],
      ["Consistency", req(p.consistency, (c) => `Largest day ≤ ${formatBps(c.maxLargestDayBps, 0)} of profit${c.period === "since_last_payout" ? " since last payout" : ""}`)],
      ["Days between payouts", req(p.payoutFrequencyDays, (v) => v)],
      ["Safety buffer", req(p.safetyBuffer, (v) => money(v))],
      ["Maximum payouts", req(p.maxPayoutCount, (v) => v)],
    );
  }
  if (t.newsTradingRestriction) rows.push(["News trading", t.newsTradingRestriction]);
  if (t.positionLimit) rows.push(["Position limit", t.positionLimit]);
  return (
    <dl className="grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
      {rows.map(([k, v]) => (
        <div key={k} className="flex justify-between gap-3 border-b border-line/60 py-1">
          <dt className="text-muted">{k}</dt>
          <dd className="text-right">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function TemplateSource({ t }: { t: RuleTemplate }) {
  if (t.fictional) return <p className="text-[11px] text-subtle">Invented for the demo. Not any firm’s rules.</p>;
  return (
    <p className="text-[11px] text-subtle">
      {t.sourceUrl ? <>Source: <a href={t.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline">{new URL(t.sourceUrl).hostname}</a></> : "No source on record"}
      {t.lastVerifiedDate ? ` · checked ${longDate(t.lastVerifiedDate)}` : ""}
      {" · "}Your firm’s dashboard and current rules always take priority.
    </p>
  );
}

export function TemplateHeading({ t }: { t: RuleTemplate }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="font-medium">{t.planName}</span>
      <Badge tone="neutral">{TYPE_LABEL[t.accountType]}</Badge>
      <span className="text-xs text-subtle">Version {t.version}</span>
      <VerificationBadge t={t} />
    </div>
  );
}
