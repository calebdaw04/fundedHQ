import { addDays, formatBps, formatCents, isWeekday, type IsoDate } from "@/lib/engine";
import type { DerivedAccount } from "@/lib/demo/model";
import { newerVersion, type RuleTemplate } from "@/lib/rules/template";

export type NotificationType =
  | "account_breached"
  | "drawdown_high_risk"
  | "drawdown_caution"
  | "daily_loss_near"
  | "payout_eligible"
  | "consistency_exceeds"
  | "evaluation_passed"
  | "stale_data"
  | "rule_update";

export const NOTIFICATION_TYPES: { type: NotificationType; label: string; description: string }[] = [
  { type: "account_breached", label: "Account breached", description: "An account reached its failure threshold or a hard daily-loss limit." },
  { type: "drawdown_high_risk", label: "Drawdown: high risk", description: "Less than the high-risk share of an account’s loss allowance is left." },
  { type: "drawdown_caution", label: "Drawdown: caution", description: "An account has used half or more of its loss allowance (your caution level)." },
  { type: "daily_loss_near", label: "Daily loss limit", description: "Today’s loss is approaching an account’s daily loss limit." },
  { type: "payout_eligible", label: "Payout may be available", description: "Every requirement FundedHQ can check is met (an estimate; your firm decides)." },
  { type: "consistency_exceeds", label: "Consistency rule", description: "Your largest day is above an account’s consistency limit." },
  { type: "evaluation_passed", label: "Evaluation target reached", description: "An evaluation reached its profit target and minimum days." },
  { type: "stale_data", label: "Data not updated", description: "No trading day recorded for an account in 3 or more trading days." },
  { type: "rule_update", label: "Rule update", description: "A newer version of the rules an account uses has been published." },
];

export interface Alert {
  type: NotificationType;
  accountId: string;
  title: string;
  body: string;
  /** One notification per key: the same situation never alerts twice. */
  dedupeKey: string;
}

/** Weekdays strictly after `from` up to and including `to`. */
function tradingDaysBetween(from: IsoDate, to: IsoDate): number {
  let n = 0;
  for (let d = addDays(from, 1); d <= to; d = addDays(d, 1)) if (isWeekday(d)) n++;
  return n;
}

const money = (c: number) => formatCents(c, { whole: c % 100 === 0 });

/**
 * Alerts for the current state of the accounts. Pure and deterministic: the
 * same inputs always give the same alerts and keys, so storing them with
 * "insert if the key is new" never duplicates anything.
 */
export function computeAlerts(accounts: readonly DerivedAccount[], templates: readonly RuleTemplate[], today: IsoDate, opts: { staleTradingDays?: number } = {}): Alert[] {
  const stale = opts.staleTradingDays ?? 3;
  const out: Alert[] = [];
  for (const d of accounts) {
    const a = d.account;
    if (a.archived) continue;
    const name = a.nickname;
    if (d.breached) {
      if (d.breachReason !== "manual") {
        out.push({
          type: "account_breached",
          accountId: a.id,
          title: `${name} has breached`,
          body: d.breachReason === "daily_loss"
            ? `The logged loss on ${d.drawdown.dailyLossBreachDate} reached the daily loss limit, which is a hard breach for this account. It’s been removed from your dashboard.`
            : `The recorded balance reached the failure threshold of ${money(d.drawdown.failureThreshold)}. It’s been removed from your dashboard.`,
          dedupeKey: `breached:${a.id}`,
        });
      }
      continue;
    }

    const dd = d.drawdown;
    if (dd.status === "high_risk" || dd.status === "potential_breach") {
      out.push({ type: "drawdown_high_risk", accountId: a.id, title: `${name}: ${money(dd.remainingCushion)} left before the threshold`, body: `Only ${formatBps(Math.max(0, dd.remainingShareBps), 0)} of the loss allowance remains. Failure threshold: ${money(dd.failureThreshold)}.`, dedupeKey: `dd-high:${a.id}:${today}` });
    } else if (dd.status === "caution") {
      out.push({ type: "drawdown_caution", accountId: a.id, title: `${name}: drawdown caution`, body: `${formatBps(dd.remainingShareBps, 0)} of the loss allowance remains (${money(dd.remainingCushion)} above the threshold of ${money(dd.failureThreshold)}).`, dedupeKey: `dd-caution:${a.id}:${today}` });
    }

    const daily = dd.daily;
    if (daily && daily.date === today && daily.status !== "healthy") {
      out.push({
        type: "daily_loss_near",
        accountId: a.id,
        title: `${name}: ${money(Math.max(0, daily.remaining))} of today’s loss limit left`,
        body: `Today’s logged P&L is ${money(daily.todayPnl)} against a daily loss limit of ${money(daily.limit)}.${a.drawdownRules.dailyLossHardBreach ? " Reaching it fails this account." : ""}`,
        dedupeKey: `daily:${a.id}:${today}`,
      });
    }

    const p = d.payout;
    if (p?.status === "eligible_estimate") {
      out.push({
        type: "payout_eligible",
        accountId: a.id,
        title: `${name} may be eligible for a payout`,
        body: `Every requirement FundedHQ can check is met. Up to ${money(p.maxWithdrawableNow)} could be withdrawn${p.estimatedTraderShare !== null ? ` (about ${money(p.estimatedTraderShare)} to you after the split)` : ""}. Estimate only — your firm approves payouts.`,
        dedupeKey: `payout:${a.id}:${p.payoutCount}`,
      });
    }
    const c = p?.consistency;
    if (c?.status === "exceeds") {
      out.push({
        type: "consistency_exceeds",
        accountId: a.id,
        title: `${name}: consistency above the limit`,
        body: `Your largest day is ${c.percentageBps === null ? "above" : formatBps(c.percentageBps, 0) + " of net profit, above"} the ${formatBps(c.thresholdBps, 0)} limit. About ${money(c.additionalProfitNeeded)} more profit would bring it within.`,
        dedupeKey: `consistency:${a.id}:${a.ledger.days.at(-1)?.date ?? "none"}`,
      });
    }

    if (d.status === "evaluation_passed") {
      out.push({ type: "evaluation_passed", accountId: a.id, title: `${name} reached its evaluation target`, body: "The profit target and minimum days look met by your records. Check your firm’s dashboard for the official result.", dedupeKey: `eval-passed:${a.id}` });
    }

    const last = a.ledger.days.at(-1)?.date ?? null;
    const since = last ?? a.purchaseDate;
    if (since && since <= today && tradingDaysBetween(since, today) >= stale) {
      out.push({
        type: "stale_data",
        accountId: a.id,
        title: `${name} hasn’t been updated`,
        body: last ? `The last trading day recorded is ${last}. Log recent days or import a CSV so drawdown and payout figures stay accurate.` : "No trading days recorded yet. Log a day or import a CSV to start tracking it.",
        dedupeKey: `stale:${a.id}:${last ?? "none"}`,
      });
    }

    if (a.ruleVersionId) {
      const pinned = templates.find((t) => t.id === a.ruleVersionId);
      const newer = pinned ? newerVersion(templates, pinned) : null;
      if (newer) {
        out.push({ type: "rule_update", accountId: a.id, title: `New ${newer.firmName} rules for ${name}`, body: `Version ${newer.version} of the ${newer.planName} rules is published (effective ${newer.effectiveDate}). The account keeps its current version until you apply the new one from its Edit screen.`, dedupeKey: `rules:${a.id}:${newer.id}` });
      }
    }
  }
  return out;
}

/** Per-type switches; types not set are on. */
export function typeEnabled(types: Record<string, boolean> | null | undefined, t: NotificationType): boolean {
  return types?.[t] !== false;
}

/** Today's date in an IANA time zone (falls back to UTC for unknown zones). */
export function todayIn(timeZone: string, now = new Date()): IsoDate {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}
