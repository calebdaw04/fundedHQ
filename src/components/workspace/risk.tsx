"use client";

import * as React from "react";
import { useWorkspace } from "@/lib/workspace/context";
import {
  computeDrawdown,
  DEFAULT_WARNING_LEVELS,
  formatBps,
  formatCents,
  INSTRUMENTS,
  INSTRUMENT_SOURCE,
  parseMoneyToCents,
  pointsToTicks,
  positionRisk,
  type InstrumentSymbol,
  type WarningLevels,
} from "@/lib/engine";
import { Card, CardBody, CardHeader, CardTitle, Field, Input, Select } from "@/components/ui/primitives";
import { Kpi, PageHeader } from "@/components/app/page-header";
import { AccountTypeBadge, DrawdownCell, RiskBadge } from "@/components/app/status";
import { cn } from "@/lib/utils";
import { TYPE_SHORT } from "@/lib/demo/model";

const METHOD_LABEL = { static: "Static", eod_trailing: "EOD trailing", intraday_trailing: "Intraday trailing" } as const;

export function RiskView() {
  const { ready, derived, today, mode } = useWorkspace();
  const [caution, setCaution] = React.useState(String(DEFAULT_WARNING_LEVELS.cautionAtOrBelowBps / 100));
  const [high, setHigh] = React.useState(String(DEFAULT_WARNING_LEVELS.highRiskBelowBps / 100));

  const levels: WarningLevels | null = React.useMemo(() => {
    const c = Math.round(Number(caution) * 100);
    const h = Math.round(Number(high) * 100);
    if (!Number.isFinite(c) || !Number.isFinite(h) || h <= 0 || c > 10_000 || h > c) return null;
    return { cautionAtOrBelowBps: c, highRiskBelowBps: h };
  }, [caution, high]);

  const rows = React.useMemo(
    () =>
      derived
        .filter((d) => !d.account.archived && !d.breached)
        .map((d) => ({ d, dd: computeDrawdown(d.account.ledger, d.account.drawdownRules, { today, warningLevels: levels ?? DEFAULT_WARNING_LEVELS }) }))
        .sort((a, b) => a.dd.remainingShareBps - b.dd.remainingShareBps),
    [derived, today, levels],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Risk Monitor"
        description={`Failure thresholds, remaining cushion and daily loss for every active account. ${mode === "demo" ? "Demo data is fictional." : "Accounts updated by hand or by import aren’t monitored in real time."}`}
      />

      <Card>
        <CardHeader><CardTitle>Warning levels</CardTitle><span className="text-xs text-subtle">Share of loss allowance remaining</span></CardHeader>
        <CardBody className="flex flex-wrap items-end gap-4">
          <Field label="Caution at or below (%)" className="w-40"><Input inputMode="decimal" value={caution} onChange={(e) => setCaution(e.target.value)} /></Field>
          <Field label="High risk below (%)" className="w-40"><Input inputMode="decimal" value={high} onChange={(e) => setHigh(e.target.value)} /></Field>
          <p className={cn("text-xs", levels ? "text-subtle" : "text-loss")}>
            {levels
              ? `Healthy above ${formatBps(levels.cautionAtOrBelowBps, 0)} · caution ${formatBps(levels.highRiskBelowBps, 0)}–${formatBps(levels.cautionAtOrBelowBps, 0)} · high risk below ${formatBps(levels.highRiskBelowBps, 0)} · potential breach at the threshold`
              : "High risk must be above 0% and no higher than caution, which can be at most 100%. Using defaults."}
          </p>
        </CardBody>
      </Card>

      {!ready ? <div className="h-72 animate-pulse rounded-lg bg-card" /> : (
        <Card className="relative overflow-x-auto">
          <table className="w-full min-w-[900px] text-sm">
            <thead className="border-b border-line text-left text-xs text-subtle">
              <tr>
                <th className="px-4 py-2.5 font-medium">Account</th>
                <th className="px-3 py-2.5 font-medium">Method</th>
                <th className="px-3 py-2.5 text-right font-medium">Highest balance</th>
                <th className="px-3 py-2.5 text-right font-medium">Failure threshold</th>
                <th className="px-3 py-2.5 font-medium">Cushion</th>
                <th className="px-3 py-2.5 text-right font-medium">Daily loss left</th>
                <th className="px-3 py-2.5 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map(({ d, dd }) => (
                <tr key={d.account.id}>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2 font-medium">{d.account.nickname}<AccountTypeBadge type={d.account.type} /></div>
                    <div className="text-[11px] text-subtle">{d.account.firm}</div>
                  </td>
                  <td className="px-3 py-3 text-muted">
                    {METHOD_LABEL[dd.method]}
                    {dd.isEstimate ? <div className="text-[11px] text-warn">Estimate</div> : null}
                  </td>
                  <td className="num px-3 py-3 text-right">{formatCents(dd.highestRecordedBalance)}</td>
                  <td className="num px-3 py-3 text-right">{formatCents(dd.failureThreshold)}{dd.thresholdLocked ? <div className="text-[11px] text-subtle">Locked</div> : null}</td>
                  <td className="px-3 py-3"><DrawdownCell dd={dd} /></td>
                  <td className="num px-3 py-3 text-right">
                    {dd.daily ? <span className={cn(dd.daily.status !== "healthy" && "text-warn", dd.daily.remaining <= 0 && "text-loss")}>{formatCents(dd.daily.remaining)}</span> : <span className="text-subtle">No limit</span>}
                    {dd.daily && d.account.drawdownRules.dailyLossHardBreach ? <div className="text-[11px] font-medium text-loss">Hard breach</div> : null}
                  </td>
                  <td className="px-3 py-3"><RiskBadge status={dd.overallStatus} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {ready ? <PositionRiskCalculator accounts={rows.map(({ d, dd }) => ({ id: d.account.id, name: `${d.account.nickname} (${TYPE_SHORT[d.account.type]})`, cushion: dd.daily ? Math.min(dd.remainingCushion, dd.daily.remaining) : dd.remainingCushion }))} /> : null}
    </div>
  );
}

function PositionRiskCalculator({ accounts }: { accounts: { id: string; name: string; cushion: number }[] }) {
  const [symbol, setSymbol] = React.useState<InstrumentSymbol>("MNQ");
  const [contracts, setContracts] = React.useState("2");
  const [stopPoints, setStopPoints] = React.useState("20");
  const [commission, setCommission] = React.useState("1.50");
  const [slippage, setSlippage] = React.useState("1");
  const [accountId, setAccountId] = React.useState(accounts[0]?.id ?? "");

  const spec = INSTRUMENTS[symbol];
  const account = accounts.find((a) => a.id === accountId) ?? accounts[0];
  const ticks = pointsToTicks(symbol, stopPoints);
  const comm = parseMoneyToCents(commission);
  const n = Number(contracts);
  const slip = Number(slippage);

  let error: string | null = null;
  let result: ReturnType<typeof positionRisk> | null = null;
  if (ticks === null) error = "Enter the stop distance in points.";
  else if (!Number.isInteger(n) || n < 1) error = "Contracts must be a whole number of at least 1.";
  else if (!Number.isInteger(slip) || slip < 0) error = "Slippage must be a whole number of ticks.";
  else if (comm === null || comm < 0) error = "Enter the round-turn commission per contract.";
  else result = positionRisk({ symbol, contracts: n, stopTicks: ticks, commissionPerContract: comm, slippageTicks: slip, remainingCushion: account ? account.cushion : null });

  return (
    <Card>
      <CardHeader><CardTitle>Position risk calculator</CardTitle><span className="text-xs text-subtle">Estimate · not a recommendation</span></CardHeader>
      <CardBody className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Instrument">
            <Select value={symbol} onChange={(e) => setSymbol(e.target.value as InstrumentSymbol)}>
              {Object.values(INSTRUMENTS).map((i) => <option key={i.symbol} value={i.symbol}>{i.symbol} · {i.name}</option>)}
            </Select>
          </Field>
          <Field label="Contracts"><Input inputMode="numeric" value={contracts} onChange={(e) => setContracts(e.target.value)} /></Field>
          <Field label="Stop-loss distance (points)" hint={ticks !== null ? `${ticks} ticks of ${spec.tickSize}` : undefined}><Input inputMode="decimal" value={stopPoints} onChange={(e) => setStopPoints(e.target.value)} /></Field>
          <Field label="Commission per contract, round turn ($)"><Input inputMode="decimal" value={commission} onChange={(e) => setCommission(e.target.value)} /></Field>
          <Field label="Estimated slippage (ticks)"><Input inputMode="numeric" value={slippage} onChange={(e) => setSlippage(e.target.value)} /></Field>
          <Field label="Measure against account" hint="Uses the smaller of drawdown cushion and daily loss left">
            <Select value={account?.id ?? ""} onChange={(e) => setAccountId(e.target.value)}>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </Select>
          </Field>
        </div>
        <div aria-live="polite" className="space-y-3">
          {error ? <p className="text-sm text-loss">{error}</p> : result ? (
            <>
              <div className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-line bg-line">
                <Kpi label="Estimated dollar risk" value={<span className="num">{formatCents(result.estimatedRisk)}</span>} sub={`Stop ${formatCents(result.stopLoss)} + slippage ${formatCents(result.slippage)} + fees ${formatCents(result.commissions)}`} />
                <Kpi label="Share of remaining cushion" value={<span className={cn("num", (result.shareOfCushionBps ?? 10_001) > 5_000 && "text-warn", (result.cushionAfterLoss ?? 1) <= 0 && "text-loss")}>{result.shareOfCushionBps === null ? "—" : formatBps(result.shareOfCushionBps)}</span>} />
                <Kpi label="Cushion now" value={<span className="num">{account ? formatCents(account.cushion) : "—"}</span>} />
                <Kpi label="Cushion after a full loss" value={<span className={cn("num", (result.cushionAfterLoss ?? 1) <= 0 && "text-loss")}>{result.cushionAfterLoss === null ? "—" : formatCents(result.cushionAfterLoss)}</span>} />
              </div>
              <p className="text-xs text-subtle">
                {spec.name}: tick {spec.tickSize} = {formatCents(spec.tickValue)} per contract. {result.notes[0]}{" "}
                <a href={INSTRUMENT_SOURCE.url} className="underline underline-offset-2 hover:text-fg" target="_blank" rel="noreferrer">Contract specs source</a>.
              </p>
            </>
          ) : null}
        </div>
      </CardBody>
    </Card>
  );
}
