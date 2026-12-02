"use client";

import * as React from "react";
import { useWorkspace } from "@/lib/workspace/context";
import { TYPE_SHORT, type DerivedAccount } from "@/lib/demo/model";
import {
  computeConsistency,
  addDays,
  consistencyPeriodDays,
  evaluationConsistency,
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
import { consistencyForFirm, guessConsistencyPlan, limitFor, type ConsistencyStage, type FirmConsistency, type FirmConsistencyPlan, type PublishedConsistency } from "@/lib/firm-consistency";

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
  const stage: ConsistencyStage = d.account.type === "evaluation" ? "evaluation" : "funded";
  // The rule saved on the account (set in My Accounts): evaluations keep it on the account, funded accounts in their payout rules.
  const accountRule = stage === "evaluation" ? d.account.evaluationConsistency ?? null : d.account.payoutRules?.consistency ?? null;
  const savedRule = accountRule && accountRule !== "none" ? accountRule : null;

  // The firm's published rule for this plan and stage (see src/lib/firm-consistency.ts).
  const firmRules = consistencyForFirm(d.account.firm);
  const [planChoice, setPlanChoice] = React.useState<string>(() => {
    try {
      return window.localStorage.getItem(`fundedhq.consistencyPlan.${d.account.id}`) ?? "";
    } catch {
      return "";
    }
  });
  const choosePlan = (v: string) => {
    setPlanChoice(v);
    try {
      window.localStorage.setItem(`fundedhq.consistencyPlan.${d.account.id}`, v);
    } catch {
      /* storage unavailable: the choice lasts for this visit */
    }
  };
  const firmPlan = firmRules ? (firmRules.plans.find((x) => x.plan === planChoice) ?? guessConsistencyPlan(firmRules, d.account.plan)) : null;
  const payoutNumber = d.account.ledger.payouts.length + 1;
  const published = firmPlan ? limitFor(firmPlan[stage], payoutNumber) : null;
  const publishedLimit = published && published.kind === "limit" ? published : null;
  // The account's own saved rule wins over the published list.
  const baseRule: ConsistencyRuleSet | null = accountRule === "none" ? null : savedRule ?? (publishedLimit ? { maxLargestDayBps: publishedLimit.bps, period: stage === "evaluation" ? "all_time" : "since_last_payout", qualifyingDayMinimum: 0 } : null);
  const noRuleAtStage = !savedRule && (accountRule === "none" || published?.kind === "none");
  // Only used for the maths when no rule is known; never shown as the firm's limit.
  const defaults: ConsistencyRuleSet = baseRule ?? { maxLargestDayBps: 10_000, period: stage === "evaluation" ? "all_time" : "since_last_payout", qualifyingDayMinimum: 0 };

  const [threshold, setThreshold] = React.useState("");
  const [customLimit, setCustomLimit] = React.useState(false);
  // Firms that sell a choice of limits (for now Tradeify Select: 40%, or 50% with the add-on).
  const limitOptions = !noRuleAtStage && publishedLimit?.options ? publishedLimit.options : null;
  const pickLimit = (value: string) => {
    if (value === "custom") {
      setCustomLimit(true);
      setThreshold("");
    } else {
      setCustomLimit(false);
      setThreshold(String(Number(value) / 100));
    }
  };
  const [period, setPeriod] = React.useState<ConsistencyRuleSet["period"] | "">("");
  const [minDay, setMinDay] = React.useState("");
  const [hypo, setHypo] = React.useState("");

  const thresholdBps = threshold ? Math.round(Number(threshold) * 100) : defaults.maxLargestDayBps;
  // A limit is known when the account's rules have one, or the trader typed one in.
  const typed = threshold.trim() !== "" && Number.isFinite(Number(threshold)) && thresholdBps > 0 && thresholdBps <= 10_000;
  const limitKnown = baseRule !== null || typed;
  const limitSource = typed ? "Entered above" : savedRule ? "Saved on the account" : firmPlan && firmRules ? `${firmRules.firm} ${firmPlan.plan}, checked ${shortDate(firmRules.checkedOn)}` : "";
  // Topstep and FundedNext measure evaluations against the profit target instead of total profit.
  const minCents = minDay ? parseMoneyToCents(minDay) : defaults.qualifyingDayMinimum;
  const ruleError =
    !Number.isInteger(thresholdBps) || thresholdBps <= 0 || thresholdBps > 10_000 ? "Threshold must be between 0.01% and 100%."
      : minCents === null || minCents < 0 ? "Qualifying minimum must be a positive dollar amount." : null;
  const rule: ConsistencyRuleSet = { maxLargestDayBps: ruleError ? defaults.maxLargestDayBps : thresholdBps, period: period || defaults.period, qualifyingDayMinimum: ruleError ? defaults.qualifyingDayMinimum : (minCents ?? 0) };

  const { days, periodStart } = consistencyPeriodDays(d.account.ledger.days, d.account.ledger.payouts, rule.period);
  const result = computeConsistency(days, rule, periodStart);
  const hypoCents = hypo.trim() ? parseMoneyToCents(hypo) : null;
  // The hypothetical is an extra day: today if nothing is logged for today yet, otherwise
  // the next trading day, so a result already logged for today is kept, not replaced.
  const todayLogged = days.some((x) => x.date === today);
  const hypoDate = todayLogged ? nextWeekday(today) : today;
  const hypoResult = hypoCents !== null ? hypotheticalConsistency(days, rule, { date: hypoDate, netPnl: hypoCents }) : null;
  const maxAbs = Math.max(1, ...result.days.map((x) => Math.abs(x.netPnl)));
  const target = d.account.profitTarget;
  // Evaluations: consistency is checked when you reach the profit target, so the best day
  // is measured against the target (or your profit, once it's above the target).
  const evalView = stage === "evaluation" && limitKnown && target !== null && target > 0;
  const targetCheck = evalView ? evaluationConsistency(result.largestDay, result.netProfit, target!, rule.maxLargestDayBps) : null;
  const hypoCheck = evalView && hypoResult ? evaluationConsistency(hypoResult.largestDay, hypoResult.netProfit, target!, rule.maxLargestDayBps) : null;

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
          {limitOptions ? (
            <Field label="Firm’s limit" hint={`${firmRules?.firm} lets you choose this when you buy the account`}>
              <Select
                aria-label="Firm’s limit"
                value={customLimit ? "custom" : String(rule.maxLargestDayBps)}
                onChange={(e) => pickLimit(e.target.value)}
              >
                {limitOptions.map((o) => <option key={o.bps} value={String(o.bps)}>{o.label}</option>)}
                <option value="custom">Another %…</option>
              </Select>
              {customLimit ? <Input inputMode="decimal" aria-label="Firm’s limit (%)" placeholder="e.g. 45" value={threshold} onChange={(e) => setThreshold(e.target.value)} /> : null}
            </Field>
          ) : (
            <Field label="Firm’s limit (%)" hint={limitSource ? `${limitSource}. Type to try another %` : noRuleAtStage ? "No consistency rule at this stage" : "Not known for this account. Type your firm’s %"}>
              <Input inputMode="decimal" placeholder={baseRule ? String(baseRule.maxLargestDayBps / 100) : "e.g. 40"} value={threshold} onChange={(e) => setThreshold(e.target.value)} />
            </Field>
          )}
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

      <FirmRuleCard limitOptions={limitOptions} selectedLimit={customLimit ? "custom" : String(rule.maxLargestDayBps)} onPickLimit={pickLimit} firm={d.account.firm} firmRules={firmRules} firmPlan={firmPlan} stage={stage} published={published} payoutNumber={payoutNumber} savedRule={savedRule !== null} onChoose={choosePlan} />

      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line md:grid-cols-5">
        <Kpi label="Largest profitable day" value={<span className="num">{formatCents(result.largestDay)}</span>} sub={result.largestDayDate ? shortDate(result.largestDayDate) : "—"} />
        <Kpi label="Net profit in period" value={<span className={cn("num", result.netProfit < 0 && "text-loss")}>{formatCents(result.netProfit)}</span>} sub={periodStart ? `Since ${shortDate(periodStart)}` : "No days yet"} />
        <Kpi label={targetCheck ? "Best day vs target" : "Current consistency"} value={<span className="num">{targetCheck ? formatBps(targetCheck.percentageBps) : result.percentageBps === null ? "n/a" : formatBps(result.percentageBps)}</span>} sub={targetCheck ? <Badge tone={targetCheck.within ? "accent" : "warn"}>{targetCheck.within ? "Within the limit" : "Over: target raised"}</Badge> : limitKnown ? <Badge tone={result.status === "within" ? "accent" : result.status === "exceeds" ? "warn" : "neutral"}>{STATUS_TEXT[result.status]}</Badge> : <Badge tone={noRuleAtStage ? "accent" : "neutral"}>{noRuleAtStage ? "No rule at this stage" : "Limit not known"}</Badge>} />
        <Kpi label="Firm’s limit" value={<span className="num">{limitKnown ? formatBps(rule.maxLargestDayBps, 0) : noRuleAtStage ? "None" : "Not set"}</span>} sub={limitKnown ? (targetCheck ? `Best day can be up to ${formatCents(targetCheck.maxBestDay)} at the ${formatCents(target!)} target` : limitSource) : noRuleAtStage ? "Nothing to meet" : "Pick your plan below or type it"} />
        {targetCheck ? (
          <Kpi label="Profit still needed to pass" value={<span className="num">{formatCents(targetCheck.neededToPass)}</span>} sub={targetCheck.within ? `To reach the ${formatCents(target!)} target` : `Target raised to ${formatCents(targetCheck.effectiveTarget)} by your best day`} />
        ) : (
          <Kpi label="Additional net profit needed" value={<span className="num">{limitKnown ? formatCents(result.additionalProfitNeeded) : "—"}</span>} sub={limitKnown ? "If the largest day stays the same" : noRuleAtStage ? "No rule to meet" : "Needs the firm’s limit"} />
        )}
      </div>
      {targetCheck ? (
        <p className="rounded-md border border-line px-3 py-2 text-sm text-muted">
          Consistency is checked when you reach the profit target. With a {formatCents(target!)} target and a {formatBps(rule.maxLargestDayBps, 0)} limit, your best day can be up to {formatCents(targetCheck.maxBestDay)}.
          Your best day so far is {formatCents(result.largestDay)} ({formatBps(targetCheck.percentageBps)} of the target).
          {targetCheck.within ? " You’re within it." : ` That’s over, so you’d need ${formatCents(targetCheck.effectiveTarget)} total profit (best day ÷ ${formatBps(rule.maxLargestDayBps, 0)}) before it counts as passed.`}
        </p>
      ) : stage === "evaluation" && limitKnown && !target ? (
        <p className="rounded-md border border-line px-3 py-2 text-sm text-muted">Add the profit target to this account to see the largest day you can have and how much profit you still need to pass.</p>
      ) : null}
      {!limitKnown && !noRuleAtStage ? (
        <p className="rounded-md border border-line px-3 py-2 text-sm text-muted">
          This account doesn’t have a consistency limit saved, so FundedHQ won’t say whether you’re within it. Consistency limits differ by firm, plan and account type (and many evaluations have none).
          Edit the account’s payout rules, apply your firm’s rule template, or type the % above from your firm’s rules page.
        </p>
      ) : null}
      {!targetCheck && limitKnown && result.status === "no_net_profit" ? (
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
            <Field label={`Net P&L for ${shortDate(hypoDate)} ($)`} hint={todayLogged ? `Your next trading day. Today’s logged ${formatCents(days.find((x) => x.date === today)!.netPnl)} stays in. Negative for a loss.` : "Negative for a loss."}>
              <Input inputMode="decimal" placeholder="e.g. 400" value={hypo} onChange={(e) => setHypo(e.target.value)} />
            </Field>
            {hypo.trim() && hypoCents === null ? <p className="text-sm text-loss">Enter a dollar amount.</p> : null}
            {hypoResult ? (
              <div className="space-y-3" aria-live="polite">
                <dl className="grid grid-cols-2 gap-3 text-sm">
                  <div><dt className="text-[11px] text-subtle">{hypoCheck ? "Best day vs target" : "Consistency would be"}</dt><dd className="num font-medium">{hypoCheck ? formatBps(hypoCheck.percentageBps) : hypoResult.percentageBps === null ? "n/a" : formatBps(hypoResult.percentageBps)}</dd></div>
                  <div><dt className="text-[11px] text-subtle">Firm’s limit</dt><dd className="num font-medium">{limitKnown ? formatBps(hypoResult.thresholdBps, 0) : "Not set"}</dd></div>
                  <div><dt className="text-[11px] text-subtle">Net profit</dt><dd className="num font-medium">{formatCents(hypoResult.netProfit)}</dd></div>
                  <div><dt className="text-[11px] text-subtle">Largest day</dt><dd className="num font-medium">{formatCents(hypoResult.largestDay)}</dd></div>
                </dl>
                <p className={cn("rounded-md border px-3 py-2 text-sm", !limitKnown ? "border-line text-muted" : hypoCheck ? (hypoCheck.within ? "border-accent/30 bg-accent/10 text-fg" : "border-warn/30 bg-warn/10 text-fg") : hypoResult.status === "within" ? "border-accent/30 bg-accent/10 text-fg" : hypoResult.status === "exceeds" ? "border-warn/30 bg-warn/10 text-fg" : "border-line text-muted")}>
                  {hypoCheck ? <><span className="font-medium">{hypoCheck.within ? "Within the limit." : "Over the limit."}</span>{" "}Your best day would be {formatCents(hypoResult.largestDay)}, {formatBps(hypoCheck.percentageBps)} of the {formatCents(target!)} target (up to {formatCents(hypoCheck.maxBestDay)} is allowed).{hypoCheck.within ? ` You’d still need ${formatCents(hypoCheck.neededToPass)} to pass.` : ` You’d need ${formatCents(hypoCheck.effectiveTarget)} total profit to pass, so ${formatCents(hypoCheck.neededToPass)} more.`}</> : limitKnown ? <><span className="font-medium">{STATUS_TEXT[hypoResult.status]}.</span>{" "}{hypoExplanation(hypoResult)}</> : noRuleAtStage ? "This account has no consistency rule at this stage, so any day is fine as far as consistency goes." : "The firm’s limit isn’t known for this account. Pick your plan above or type the % to check."}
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


function describeRule(r: PublishedConsistency | null): string {
  if (!r) return "Not published";
  if (r.kind === "none") return "No consistency rule";
  if (r.byPayout) {
    const last = r.byPayout[r.byPayout.length - 1]!.fromPayout;
    return r.byPayout.map((t) => `${formatBps(t.bps, 0)} (payout ${t.fromPayout}${t.fromPayout === last ? "+" : ""})`).join(" → ") + " of total profit";
  }
  return `${formatBps(r.bps, 0)} of ${r.basis === "profit_target" ? "the profit target" : "total profit"}`;
}

/** The firm's published rule for this account's plan, with the source, and a plan picker. */
function FirmRuleCard({
  firm,
  firmRules,
  firmPlan,
  stage,
  published,
  payoutNumber,
  savedRule,
  onChoose,
  limitOptions,
  selectedLimit,
  onPickLimit,
}: {
  limitOptions: { bps: number; label: string }[] | null;
  selectedLimit: string;
  onPickLimit: (value: string) => void;
  firm: string;
  firmRules: FirmConsistency | null;
  firmPlan: FirmConsistencyPlan | null;
  stage: ConsistencyStage;
  published: PublishedConsistency | null;
  payoutNumber: number;
  savedRule: boolean;
  onChoose: (plan: string) => void;
}) {
  if (!firmRules) {
    return <p className="text-sm text-muted">FundedHQ doesn’t have {firm || "this firm"}’s published consistency rules yet. Type the % from your firm’s rules page above.</p>;
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>{firmRules.firm}’s published rule</CardTitle>
        <span className="text-xs text-subtle">Checked {shortDate(firmRules.checkedOn)} {firmRules.checkedOn.slice(0, 4)}</span>
      </CardHeader>
      <CardBody className="space-y-3 text-sm">
        <Field label="Your plan with this firm" hint={firmPlan ? undefined : "Pick your plan so the right limit is used"}>
          <Select value={firmPlan?.plan ?? ""} onChange={(e) => onChoose(e.target.value)}>
            {firmPlan ? null : <option value="">Choose a plan…</option>}
            {firmRules.plans.map((x) => <option key={x.plan} value={x.plan}>{x.plan}</option>)}
          </Select>
        </Field>
        {firmPlan ? (
          <>
            <dl className="grid gap-2 sm:grid-cols-2">
              <div className="rounded-md border border-line px-3 py-2">
                <dt className="text-[11px] text-subtle">Evaluation{stage === "evaluation" ? " (this account)" : ""}</dt>
                {stage === "evaluation" && limitOptions ? (
                  <dd className="mt-1">
                    <Select aria-label="Evaluation consistency limit" value={selectedLimit} onChange={(e) => onPickLimit(e.target.value)}>
                      {limitOptions.map((o) => <option key={o.bps} value={String(o.bps)}>{o.label} of total profit</option>)}
                      <option value="custom">Another %…</option>
                    </Select>
                  </dd>
                ) : (
                  <dd className="font-medium">{firmPlan.evaluation === null ? "No evaluation on this plan" : describeRule(firmPlan.evaluation)}</dd>
                )}
              </div>
              <div className="rounded-md border border-line px-3 py-2">
                <dt className="text-[11px] text-subtle">Funded{stage === "funded" ? ` (this account, payout ${payoutNumber})` : ""}</dt>
                <dd className="font-medium">{describeRule(firmPlan.funded)}</dd>
              </div>
            </dl>
            {firmPlan.note ? <p className="text-muted">{firmPlan.note}</p> : null}
            {savedRule && published ? <p className="text-xs text-warn">This account has its own consistency rule saved, which is used instead. Change it under My Accounts → Edit if it’s out of date.</p> : null}
            <p className="text-xs text-subtle">
              Source: <a href={firmPlan.source.url} target="_blank" rel="noopener noreferrer" className="underline">{firmPlan.source.label}</a>. Firms change rules often; your firm’s dashboard decides.
            </p>
          </>
        ) : null}
      </CardBody>
    </Card>
  );
}

/** The next Monday–Friday date after `date`. */
function nextWeekday(date: string): string {
  let next = addDays(date, 1);
  for (let i = 0; i < 3; i++) {
    const dow = new Date(`${next}T00:00:00Z`).getUTCDay();
    if (dow !== 0 && dow !== 6) break;
    next = addDays(next, 1);
  }
  return next;
}
