"use client";

import * as React from "react";
import { Check, X, AlertTriangle } from "lucide-react";
import { useWorkspace } from "@/lib/workspace/context";
import {
  describeSplit,
  formatBps,
  formatCents,
  parseMoneyToCents,
  PAYOUT_DISCLAIMER,
  priorPayouts,
  simulateWithdrawal,
  splitForPayout,
  splitScheduleOf,
  type WithdrawalScenario,
} from "@/lib/engine";
import { FIRM_SPLITS } from "@/lib/firm-splits";
import { Badge, Card, CardBody, CardHeader, CardTitle, Field, Input, Select } from "@/components/ui/primitives";
import { Kpi, PageHeader, EmptyState } from "@/components/app/page-header";
import { AccountTypeBadge, PayoutBadge, Pnl } from "@/components/app/status";
import { TYPE_SHORT } from "@/lib/demo/model";
import { cn, shortDate } from "@/lib/utils";

export function PayoutsView() {
  const { ready, derived, today } = useWorkspace();
  const funded = derived.filter((d) => d.payout && !d.account.archived && !d.breached);
  const eligible = funded.filter((d) => d.payout!.status === "eligible_estimate");
  const unverifiable = funded.filter((d) => d.payout!.status === "unable_to_verify");

  return (
    <div className="space-y-6">
      <PageHeader title="Payout Center" description={PAYOUT_DISCLAIMER} />
      {!ready ? <div className="h-72 animate-pulse rounded-lg bg-card" /> : funded.length === 0 ? (
        <EmptyState title="No funded accounts" body="Payout tracking applies to simulated and live funded accounts." />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line md:grid-cols-4">
            <Kpi label="Estimated eligible accounts" value={<span className="num">{eligible.length}</span>} />
            <Kpi label="Not yet eligible" value={<span className="num">{funded.length - eligible.length - unverifiable.length}</span>} />
            <Kpi label="Unable to verify" value={<span className={cn("num", unverifiable.length && "text-warn")}>{unverifiable.length}</span>} sub="Missing rules or data" />
            <Kpi tone="cash" label="You’d receive · after profit split" value={<span className="num">{formatCents(eligible.reduce((s, d) => s + (d.payout!.estimatedTraderShare ?? 0), 0), { whole: true })}</span>} sub="Estimate, before firm approval" />
          </div>

          <ScenarioCalculator />

          <div className="grid gap-4 xl:grid-cols-2">
            {funded.map((d) => {
              const p = d.payout!;
              return (
                <Card key={d.account.id}>
                  <CardHeader>
                    <div>
                      <div className="flex items-center gap-2"><CardTitle>{d.account.nickname}</CardTitle><AccountTypeBadge type={d.account.type} /></div>
                      <p className="mt-0.5 text-[11px] text-subtle">{d.account.firm} · {d.account.identifier}</p>
                    </div>
                    <PayoutBadge status={p.status} />
                  </CardHeader>
                  <CardBody className="space-y-4">
                    {p.status === "unable_to_verify" ? (
                      <div className="rounded-md border border-warn/30 bg-warn/10 p-3 text-sm text-warn">
                        <div className="flex items-center gap-2 font-medium"><AlertTriangle className="size-4" /> Unable to verify eligibility</div>
                        <p className="mt-1 text-warn/90">Missing: {p.missing.join(", ")}. Add these rules to the account to get an estimate.</p>
                      </div>
                    ) : null}
                    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-3">
                      <Stat label="Balance" value={formatCents(p.balance)} />
                      <Stat label="Required balance" value={p.requiredBalance === null ? "Unknown" : formatCents(p.requiredBalance)} hint={p.safetyBuffer !== null ? `Includes ${formatCents(p.safetyBuffer, { whole: true })} buffer` : undefined} />
                      <Stat label="Withdrawable now (gross)" value={formatCents(p.maxWithdrawableNow)} />
                      <Stat label="Profit split" value={p.profitSplit ? p.profitSplit.description : "Unknown"} hint={(() => { const s = splitScheduleOf(d.account.payoutRules); return s && s.kind !== "flat" ? describeSplit(s) : undefined; })()} />
                      <Stat label="You receive" value={p.estimatedTraderShare === null ? "Unknown" : formatCents(p.estimatedTraderShare)} hint={p.estimatedTraderShare !== null && p.maxWithdrawableNow > 0 ? `${formatCents(p.maxWithdrawableNow)} × split` : undefined} accent={p.status === "eligible_estimate"} />
                      <Stat label="Minimum payout" value={p.minPayout === null ? "Unknown" : formatCents(p.minPayout, { whole: true })} />
                      <Stat label="Maximum payout" value={p.maxPayout === null ? (d.account.payoutRules?.maxPayout === "none" ? "No cap" : "Unknown") : formatCents(p.maxPayout, { whole: true })} />
                      <Stat label="Earliest estimated date" value={p.earliestEstimatedDate ? shortDate(p.earliestEstimatedDate) : "—"} hint="Assumes each remaining day qualifies" />
                      <Stat label="Trading days left" value={p.tradingDaysRemaining === null ? "Unknown" : String(p.tradingDaysRemaining)} />
                      <Stat label="Winning days left" value={p.winningDaysRemaining === null ? "Unknown" : String(p.winningDaysRemaining)} />
                      <Stat label="Consistency" value={p.consistency ? (p.consistency.percentageBps === null ? "n/a" : formatBps(p.consistency.percentageBps)) : "No rule"} hint={p.consistency ? `Limit ${formatBps(p.consistency.thresholdBps, 0)}` : undefined} />
                    </dl>
                    {p.postWithdrawal ? (
                      <div className="rounded-md border border-line bg-bg-2 p-3 text-xs text-muted">
                        After withdrawing {formatCents(p.maxWithdrawableNow)}: balance <span className="num text-fg">{formatCents(p.postWithdrawal.balance)}</span>, threshold{" "}
                        <span className="num text-fg">{formatCents(p.postWithdrawal.failureThreshold)}</span>, cushion{" "}
                        <span className={cn("num", p.postWithdrawal.remainingCushion <= 0 ? "text-loss" : "text-fg")}>{formatCents(p.postWithdrawal.remainingCushion)}</span>.
                      </div>
                    ) : null}
                    <ul className="divide-y divide-line rounded-md border border-line">
                      {p.checks.map((c) => (
                        <li key={c.key} className="flex items-start gap-2.5 px-3 py-2 text-sm">
                          {c.met ? <Check className="mt-0.5 size-4 text-accent" aria-label="Met" /> : <X className="mt-0.5 size-4 text-loss" aria-label="Not met" />}
                          <span className="flex-1">{c.label}</span>
                          <span className="text-right text-xs text-muted">{c.detail}</span>
                        </li>
                      ))}
                    </ul>
                    <p className="text-[11px] text-subtle">
                      Rule values: illustrative demo template, unverified. Cash received so far: {formatCents(d.cashReceived, { whole: true })} · P&amp;L on account <Pnl cents={d.accountPnl} />. Today {shortDate(today)}.
                    </p>
                  </CardBody>
                </Card>
              );
            })}
          </div>

          <FirmSplitTable />
        </>
      )}
    </div>
  );
}

/** Profit splits for the firms the trader has accounts with; other firms are left out. */
function FirmSplitTable() {
  const { derived } = useWorkspace();
  const firms = new Set(derived.filter((d) => !d.account.archived).map((d) => d.account.firm));
  const mine = FIRM_SPLITS.filter((f) => firms.has(f.firm));
  if (mine.length === 0) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Profit split by firm</CardTitle>
        <span className="text-xs text-subtle">Your firms · checked {mine[0]?.checkedOn}</span>
      </CardHeader>
      <div className="relative overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="border-b border-line text-left text-xs text-subtle">
            <tr>
              <th className="px-4 py-2.5 font-medium">Firm</th>
              <th className="px-3 py-2.5 font-medium">Plan</th>
              <th className="px-3 py-2.5 font-medium">You keep</th>
              <th className="px-3 py-2.5 font-medium">Source</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {mine.map((f) =>
              f.plans.map((plan, i) => (
                <tr key={`${f.firm}-${plan.plan}`}>
                  <td className="px-4 py-2.5 font-medium">{i === 0 ? f.firm : ""}</td>
                  <td className="px-3 py-2.5 text-muted">{plan.plan}{plan.note ? <div className="text-[11px] text-subtle">{plan.note}</div> : null}</td>
                  <td className="num px-3 py-2.5">{describeSplit(plan.schedule)}</td>
                  <td className="px-3 py-2.5 text-xs">
                    {i === 0 ? (
                      <>
                        <a href={f.source.url} target="_blank" rel="noreferrer" className="text-muted underline underline-offset-2 hover:text-fg">{f.source.label}</a>{" "}
                        <Badge tone={f.source.kind === "official" ? "accent" : "warn"}>{f.source.kind === "official" ? "Official" : "Third-party"}</Badge>
                        {f.caveat ? <div className="mt-1 text-[11px] text-warn">{f.caveat}</div> : null}
                      </>
                    ) : null}
                  </td>
                </tr>
              )),
            )}
          </tbody>
        </table>
      </div>
      <p className="border-t border-line px-4 py-3 text-[11px] text-subtle">
        Splits change often and can depend on when you bought the account. Third-party figures come from review sites; confirm them in your firm’s dashboard. Each account keeps its own split, so you can override it.
      </p>
    </Card>
  );
}

function Stat({ label, value, hint, accent = false }: { label: string; value: string; hint?: string; accent?: boolean }) {
  return (
    <div>
      <dt className="text-[11px] text-subtle">{label}</dt>
      <dd className={cn("num mt-0.5 font-medium", accent && "text-accent")}>{value}</dd>
      {hint ? <dd className="text-[11px] text-subtle">{hint}</dd> : null}
    </div>
  );
}

function ScenarioCalculator() {
  const { derived, today } = useWorkspace();
  const funded = derived.filter((d) => d.payout && !d.account.archived && !d.breached);
  const [id, setId] = React.useState(funded[0]?.account.id ?? "");
  const [amount, setAmount] = React.useState("1000");
  const d = funded.find((x) => x.account.id === id) ?? funded[0];

  let scenario: WithdrawalScenario | null = null;
  let error: string | null = null;
  const cents = parseMoneyToCents(amount);
  if (d) {
    if (cents === null || cents <= 0) error = "Enter a withdrawal amount above zero.";
    else {
      try {
        scenario = simulateWithdrawal({ ledger: d.account.ledger, drawdownRules: d.account.drawdownRules, payoutRules: d.account.payoutRules, today }, cents);
      } catch (e) {
        error = e instanceof Error ? e.message : "Could not calculate this scenario.";
      }
    }
  }

  return (
    <Card>
      <CardHeader><CardTitle>Payout scenario calculator</CardTitle><span className="text-xs text-subtle">Hypothetical · not saved</span></CardHeader>
      <CardBody className="grid grid-cols-1 gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <div className="grid gap-3">
          <Field label="Account">
            <Select value={d?.account.id ?? ""} onChange={(e) => setId(e.target.value)}>
              {funded.map((x) => <option key={x.account.id} value={x.account.id}>{x.account.nickname} ({TYPE_SHORT[x.account.type]})</option>)}
            </Select>
          </Field>
          <Field label="Hypothetical withdrawal ($)"><Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        </div>
        <div aria-live="polite">
          {error ? <p className="text-sm text-loss">{error}</p> : scenario && d ? (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-line bg-line sm:grid-cols-4">
                <Kpi label="Balance after" value={<span className="num text-base">{formatCents(scenario.balanceAfter)}</span>} />
                <Kpi label="Threshold after" value={<span className="num text-base">{formatCents(scenario.failureThresholdAfter)}</span>} />
                <Kpi label="Cushion after" value={<span className={cn("num text-base", scenario.remainingCushionAfter <= 0 && "text-loss")}>{formatCents(scenario.remainingCushionAfter)}</span>} sub={`Now ${formatCents(d.drawdown.remainingCushion)}`} />
                <Kpi label="You’d receive" value={<span className="num text-base text-accent">{scenario.traderShare === null ? "Unknown" : formatCents(scenario.traderShare)}</span>} sub={(() => { const s = splitScheduleOf(d.account.payoutRules); return s && cents ? `Split: ${splitForPayout(s, priorPayouts(d.account.ledger.payouts), cents).description}` : "Split unknown"; })()} />
              </div>
              {scenario.warnings.length ? (
                <ul className="space-y-1 text-sm text-warn">{scenario.warnings.map((w) => <li key={w} className="flex gap-2"><AlertTriangle className="mt-0.5 size-4 shrink-0" />{w}</li>)}</ul>
              ) : <p className="text-sm text-accent">Within the account’s recorded payout limits.</p>}
            </div>
          ) : null}
        </div>
      </CardBody>
    </Card>
  );
}
