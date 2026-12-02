"use client";

import * as React from "react";
import { useWorkspace } from "@/lib/workspace/context";
import { TYPE_SHORT, type DerivedAccount } from "@/lib/demo/model";
import {
  computeConsistency,
  consistencyPeriodDays,
  formatBps,
  formatCents,
  hypotheticalConsistency,
  parseMoneyToCents,
  type ConsistencyResult,
  type ConsistencyRuleSet,
} from "@/lib/engine";
import { Card, CardBody, CardHeader, CardTitle, Field, Input, Select, Badge } from "@/components/ui/primitives";
import { Kpi, PageHeader } from "@/components/app/page-header";
import { cn, shortDate } from "@/lib/utils";

const STATUS_TEXT: Record<ConsistencyResult["status"], string> = {
  within: "Within the limit",
  exceeds: "Over the limit",
  no_net_profit: "No net profit yet",
  no_profitable_days: "No qualifying day yet",
};

export function ConsistencyView() {
  const { ready, derived, today } = useWorkspace();
  const accounts = derived.filter((d) => !d.account.archived && !d.breached);
  const [id, setId] = React.useState<string>("");
  const d = accounts.find((a) => a.account.id === id) ?? accounts[0];
  if (!ready || !d) return <div className="h-72 animate-pulse rounded-lg bg-card" />;
  // Keyed by account so the overrides below start fresh for each account.
  return <ConsistencyPanel key={d.account.id} d={d} accounts={accounts} onSelect={setId} today={today} />;
}

function ConsistencyPanel({
  d,
  accounts,
  onSelect,
  today,
}: {
  d: DerivedAccount;
  accounts: DerivedAccount[];
  onSelect: (id: string) => void;
  today: string;
}) {
  const accountRule = d.account.payoutRules?.consistency;
  const savedRule = accountRule && accountRule !== "none" ? accountRule : null;
  // Only used for the maths when no rule is saved; never shown as the firm's limit.
  const defaults: ConsistencyRuleSet = savedRule ?? { maxLargestDayBps: 10_000, period: "since_last_payout", qualifyingDayMinimum: 0 };

  const [threshold, setThreshold] = React.useState("");
  const [period, setPeriod] = React.useState<ConsistencyRuleSet["period"] | "">("");
  const [minDay, setMinDay] = React.useState("");
  const [hypo, setHypo] = React.useState("");

  const thresholdBps = threshold ? Math.round(Number(threshold) * 100) : defaults.maxLargestDayBps;
  // A limit is known when the account's rules have one, or the trader typed one in.
  const limitKnown = savedRule !== null || (threshold.trim() !== "" && Number.isFinite(Number(threshold)) && thresholdBps > 0 && thresholdBps <= 10_000);
  const minCents = minDay ? parseMoneyToCents(minDay) : defaults.qualifyingDayMinimum;
  const ruleError =
    !Number.isInteger(thresholdBps) || thresholdBps <= 0 || thresholdBps > 10_000 ? "Threshold must be between 0.01% and 100%."
      : minCents === null || minCents < 0 ? "Qualifying minimum must be a positive dollar amount." : null;
  const rule: ConsistencyRuleSet = { maxLargestDayBps: ruleError ? defaults.maxLargestDayBps : thresholdBps, period: period || defaults.period, qualifyingDayMinimum: ruleError ? defaults.qualifyingDayMinimum : (minCents ?? 0) };

  const { days, periodStart } = consistencyPeriodDays(d.account.ledger.days, d.account.ledger.payouts, rule.period);
  const result = computeConsistency(days, rule, periodStart);
  const hypoCents = hypo.trim() ? parseMoneyToCents(hypo) : null;
  const hypoResult = hypoCents !== null ? hypotheticalConsistency(days, rule, { date: today, netPnl: hypoCents }) : null;
  const maxAbs = Math.max(1, ...result.days.map((x) => Math.abs(x.netPnl)));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Consistency Tracker"
        description="Consistency % = largest qualifying profitable day ÷ net profit for the period × 100. Hypothetical figures show the rule’s maths and are not trading targets."
      />

      <Card>
        <CardBody className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Account">
            <Select value={d.account.id} onChange={(e) => onSelect(e.target.value)}>
              {accounts.map((a) => <option key={a.account.id} value={a.account.id}>{a.account.nickname} ({TYPE_SHORT[a.account.type]})</option>)}
            </Select>
          </Field>
          <Field label="Firm’s limit (%)" hint={savedRule ? "From the account’s rules" : accountRule === "none" ? "This account’s rules have no consistency limit" : "Not saved for this account. Type your firm’s % to check against it"}>
            <Input inputMode="decimal" placeholder={savedRule ? String(savedRule.maxLargestDayBps / 100) : "e.g. 40"} value={threshold} onChange={(e) => setThreshold(e.target.value)} />
          </Field>
          <Field label="Calculation period">
            <Select value={period || defaults.period} onChange={(e) => setPeriod(e.target.value as ConsistencyRuleSet["period"])}>
              <option value="since_last_payout">Since last payout</option>
              <option value="all_time">All time</option>
            </Select>
          </Field>
          <Field label="Qualifying day minimum ($)" hint="0 = any profitable day">
            <Input inputMode="decimal" placeholder={String(defaults.qualifyingDayMinimum / 100)} value={minDay} onChange={(e) => setMinDay(e.target.value)} />
          </Field>
          {ruleError ? <p role="alert" className="text-sm text-loss sm:col-span-2 lg:col-span-4">{ruleError} Showing the account’s rule instead.</p> : null}
        </CardBody>
      </Card>

      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line md:grid-cols-5">
        <Kpi label="Largest profitable day" value={<span className="num">{formatCents(result.largestDay)}</span>} sub={result.largestDayDate ? shortDate(result.largestDayDate) : "—"} />
        <Kpi label="Net profit in period" value={<span className={cn("num", result.netProfit < 0 && "text-loss")}>{formatCents(result.netProfit)}</span>} sub={periodStart ? `Since ${shortDate(periodStart)}` : "No days yet"} />
        <Kpi label="Current consistency" value={<span className="num">{result.percentageBps === null ? "n/a" : formatBps(result.percentageBps)}</span>} sub={limitKnown ? <Badge tone={result.status === "within" ? "accent" : result.status === "exceeds" ? "warn" : "neutral"}>{STATUS_TEXT[result.status]}</Badge> : <Badge tone="neutral">{accountRule === "none" ? "No limit on this account" : "No limit saved"}</Badge>} />
        <Kpi label="Firm’s limit" value={<span className="num">{limitKnown ? formatBps(result.thresholdBps) : accountRule === "none" ? "None" : "Not set"}</span>} sub={limitKnown ? (savedRule && !threshold.trim() ? "From the account’s rules" : "Entered above") : "Add it in the account’s payout rules"} />
        <Kpi label="Additional net profit needed" value={<span className="num">{limitKnown ? formatCents(result.additionalProfitNeeded) : "—"}</span>} sub={limitKnown ? "If the largest day stays the same" : "Needs the firm’s limit"} />
      </div>
      {!limitKnown && accountRule !== "none" ? (
        <p className="rounded-md border border-line px-3 py-2 text-sm text-muted">
          This account doesn’t have a consistency limit saved, so FundedHQ won’t say whether you’re within it. Consistency limits differ by firm, plan and account type (and many evaluations have none).
          Edit the account’s payout rules, apply your firm’s rule template, or type the % above from your firm’s rules page.
        </p>
      ) : null}
      {limitKnown && result.status === "no_net_profit" ? (
        <p className="text-sm text-muted">Net profit for the period is zero or negative, so a percentage can’t be calculated. The figure above is how much net profit would be needed for the largest day to sit within the threshold.</p>
      ) : null}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader><CardTitle>Daily profit distribution</CardTitle><span className="text-xs text-subtle">Share of period net profit</span></CardHeader>
          <CardBody>
            {result.days.length === 0 ? <p className="text-sm text-muted">No trading days in this period.</p> : (
              <ul className="space-y-1.5">
                {result.days.map((x) => (
                  <li key={x.date} className="grid grid-cols-[56px_1fr_88px_52px] items-center gap-3 text-xs">
                    <span className="text-subtle">{shortDate(x.date)}</span>
                    <div className="h-2 overflow-hidden rounded-full bg-line">
                      <div className={cn("h-full rounded-full", x.netPnl < 0 ? "bg-loss/80" : x.date === result.largestDayDate ? "bg-warn" : "bg-accent/80")} style={{ width: `${(Math.abs(x.netPnl) / maxAbs) * 100}%` }} />
                    </div>
                    <span className={cn("num text-right", x.netPnl < 0 ? "text-loss" : "text-fg")}>{formatCents(x.netPnl, { signed: true, whole: true })}</span>
                    <span className="num text-right text-subtle">{x.shareBps === null ? "" : formatBps(x.shareBps, 0)}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader><CardTitle>Hypothetical day</CardTitle><span className="text-xs text-subtle">Illustration only</span></CardHeader>
          <CardBody className="space-y-4">
            <Field label={`Net P&L for ${shortDate(today)} ($)`} hint="Negative for a loss. Replaces today if already logged.">
              <Input inputMode="decimal" placeholder="e.g. 400" value={hypo} onChange={(e) => setHypo(e.target.value)} />
            </Field>
            {hypo.trim() && hypoCents === null ? <p className="text-sm text-loss">Enter a dollar amount.</p> : null}
            {hypoResult ? (
              <div className="space-y-3" aria-live="polite">
                <dl className="grid grid-cols-2 gap-3 text-sm">
                  <div><dt className="text-[11px] text-subtle">Consistency would be</dt><dd className="num font-medium">{hypoResult.percentageBps === null ? "n/a" : formatBps(hypoResult.percentageBps)}</dd></div>
                  <div><dt className="text-[11px] text-subtle">Firm’s limit</dt><dd className="num font-medium">{limitKnown ? formatBps(hypoResult.thresholdBps, 0) : "Not set"}</dd></div>
                  <div><dt className="text-[11px] text-subtle">Net profit</dt><dd className="num font-medium">{formatCents(hypoResult.netProfit)}</dd></div>
                  <div><dt className="text-[11px] text-subtle">Largest day</dt><dd className="num font-medium">{formatCents(hypoResult.largestDay)}</dd></div>
                </dl>
                <p className={cn("rounded-md border px-3 py-2 text-sm", !limitKnown ? "border-line text-muted" : hypoResult.status === "within" ? "border-accent/30 bg-accent/10 text-fg" : hypoResult.status === "exceeds" ? "border-warn/30 bg-warn/10 text-fg" : "border-line text-muted")}>
                  {limitKnown ? <><span className="font-medium">{STATUS_TEXT[hypoResult.status]}.</span>{" "}{hypoExplanation(hypoResult)}</> : "No consistency limit is saved for this account, so there’s nothing to compare against. Type your firm’s limit above to check."}
                </p>
              </div>
            ) : (
              <p className="text-xs text-subtle">Type a result for today to see how it would change your consistency. The firm’s limit is the most your single best day may be, as a share of your total net profit for the period.</p>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}

/** Plain-language reading of a consistency result, e.g. for the hypothetical day. */
function hypoExplanation(r: ConsistencyResult): string {
  const limit = formatBps(r.thresholdBps, 0);
  switch (r.status) {
    case "within":
      return `Your best day (${formatCents(r.largestDay)}) would be ${r.percentageBps === null ? "" : formatBps(r.percentageBps)} of your net profit, which is at or under the ${limit} limit.`;
    case "exceeds":
      return `Your best day (${formatCents(r.largestDay)}) would be ${r.percentageBps === null ? "" : formatBps(r.percentageBps)} of your net profit, more than the ${limit} limit. You’d need about ${formatCents(r.additionalProfitNeeded)} more net profit (without a bigger best day) to get back under it.`;
    case "no_net_profit":
      return `Net profit for the period would be zero or negative, so there’s no percentage yet. About ${formatCents(r.additionalProfitNeeded)} more net profit would put your best day within the ${limit} limit.`;
    default:
      return "There’d be no profitable day that counts toward the rule yet.";
  }
}
