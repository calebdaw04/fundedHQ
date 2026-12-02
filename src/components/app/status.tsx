import { Badge, Meter } from "@/components/ui/primitives";
import { formatCents, type DrawdownResult, type PayoutStatus, type RiskStatus } from "@/lib/engine";
import { STATUS_LABEL, TYPE_LABEL, TYPE_SHORT, type DisplayStatus } from "@/lib/demo/model";
import type { AccountType } from "@/lib/engine";
import { cn } from "@/lib/utils";

export const RISK_LABEL: Record<RiskStatus, string> = {
  healthy: "Healthy",
  caution: "Caution",
  high_risk: "High risk",
  potential_breach: "Potential breach",
};

export const riskTone = (s: RiskStatus) =>
  ({ healthy: "accent", caution: "warn", high_risk: "loss", potential_breach: "loss" } as const)[s];

export function RiskBadge({ status }: { status: RiskStatus }) {
  return <Badge tone={riskTone(status)}>{RISK_LABEL[status]}</Badge>;
}

export function AccountStatusBadge({ status }: { status: DisplayStatus }) {
  const tone = (
    {
      active: "neutral",
      evaluation_passed: "info",
      funded: "neutral",
      payout_eligible: "accent",
      at_risk: "warn",
      failed: "loss",
      archived: "neutral",
    } as const
  )[status];
  return <Badge tone={tone}>{STATUS_LABEL[status]}</Badge>;
}

/** Evaluation / Funded / Live, shown next to account names everywhere. */
export function AccountTypeBadge({ type }: { type: AccountType }) {
  const tone = ({ evaluation: "info", sim_funded: "neutral", live_funded: "accent" } as const)[type];
  return (
    <Badge tone={tone} title={TYPE_LABEL[type]} className="shrink-0">
      {TYPE_SHORT[type]}
    </Badge>
  );
}

export const PAYOUT_LABEL: Record<PayoutStatus, string> = {
  eligible_estimate: "Estimated eligible",
  not_yet_eligible: "Not yet eligible",
  unable_to_verify: "Unable to verify eligibility",
  blocked_by_drawdown: "Blocked by drawdown",
};

export function PayoutBadge({ status }: { status: PayoutStatus }) {
  const tone = ({ eligible_estimate: "accent", not_yet_eligible: "neutral", unable_to_verify: "warn", blocked_by_drawdown: "loss" } as const)[status];
  return <Badge tone={tone}>{PAYOUT_LABEL[status]}</Badge>;
}

export function DrawdownCell({ dd, compact = false }: { dd: DrawdownResult; compact?: boolean }) {
  return (
    <div className={cn("min-w-[120px]", compact ? "space-y-1" : "space-y-1.5")}>
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className={cn("num font-medium", dd.remainingCushion <= 0 ? "text-loss" : "text-fg")}>
          {formatCents(dd.remainingCushion, { whole: true })} left
        </span>
        {!compact ? <span className="num text-subtle">{Math.round(dd.utilizationBps / 100)}% used</span> : null}
      </div>
      <Meter valueBps={dd.utilizationBps} tone={riskTone(dd.status) === "accent" ? "neutral" : riskTone(dd.status)} />
      {!compact ? (
        <div className="text-[11px] text-subtle">
          Threshold <span className="num">{formatCents(dd.failureThreshold, { whole: true })}</span>
          {dd.thresholdLocked ? " · locked" : ""}
          {dd.isEstimate ? " · estimate" : ""}
        </div>
      ) : null}
    </div>
  );
}

export function Pnl({ cents, whole = true, className }: { cents: number; whole?: boolean; className?: string }) {
  return (
    <span className={cn("num", cents > 0 ? "text-accent" : cents < 0 ? "text-loss" : "text-muted", className)}>
      {formatCents(cents, { signed: true, whole })}
    </span>
  );
}
