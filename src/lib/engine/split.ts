import { applyBps, assertCents, type Bps, type Cents } from "./money";
import type { PayoutRecord, PayoutRuleSet } from "./types";

/**
 * How a firm splits a withdrawal between trader and firm.
 *  - flat: one percentage for every payout
 *  - by_payout_number: the split depends on which payout this is (e.g. 70% for
 *    payouts 1–2, 80% for 3–4, 90% from 5)
 *  - first_amount_then: one split until lifetime gross payouts reach an amount,
 *    then another (e.g. 100% of the first $10,000, then 90%)
 */
export type SplitSchedule =
  | { kind: "flat"; bps: Bps }
  | { kind: "by_payout_number"; tiers: { fromPayout: number; bps: Bps }[] }
  | { kind: "first_amount_then"; firstAmount: Cents; firstBps: Bps; thenBps: Bps };

export interface PriorPayouts {
  /** Number of payouts already taken from this account. */
  count: number;
  /** Total gross already withdrawn from this account. */
  grossTotal: Cents;
}

export interface SplitResult {
  traderShare: Cents;
  /** Trader share ÷ amount, for display. */
  effectiveBps: Bps;
  /** Plain description of the split applied to this payout. */
  description: string;
}

const pct = (bps: Bps) => `${bps % 100 === 0 ? bps / 100 : (bps / 100).toFixed(1)}%`;
const usd = (c: Cents) => `$${(c / 100).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;

function assertBps(bps: number, label: string) {
  if (!Number.isInteger(bps) || bps < 0 || bps > 10_000) throw new RangeError(`${label} must be between 0% and 100%`);
}

export function validateSplitSchedule(s: SplitSchedule): void {
  if (s.kind === "flat") assertBps(s.bps, "profit split");
  else if (s.kind === "by_payout_number") {
    if (s.tiers.length === 0) throw new RangeError("a tiered split needs at least one tier");
    let last = 0;
    for (const t of s.tiers) {
      assertBps(t.bps, "profit split tier");
      if (!Number.isInteger(t.fromPayout) || t.fromPayout <= last) throw new RangeError("tiers must start at increasing payout numbers");
      last = t.fromPayout;
    }
    if (s.tiers[0]!.fromPayout !== 1) throw new RangeError("the first tier must start at payout 1");
  } else {
    assertCents(s.firstAmount, "firstAmount");
    if (s.firstAmount <= 0) throw new RangeError("firstAmount must be greater than zero");
    assertBps(s.firstBps, "first split");
    assertBps(s.thenBps, "later split");
  }
}

/** A short description of the whole schedule, e.g. "100% of first $10,000, then 90%". */
export function describeSplit(s: SplitSchedule): string {
  if (s.kind === "flat") return pct(s.bps);
  if (s.kind === "first_amount_then") return `${pct(s.firstBps)} of first ${usd(s.firstAmount)}, then ${pct(s.thenBps)}`;
  return s.tiers
    .map((t, i) => {
      const next = s.tiers[i + 1];
      const range = next ? (next.fromPayout - 1 === t.fromPayout ? `payout ${t.fromPayout}` : `payouts ${t.fromPayout}–${next.fromPayout - 1}`) : `payout ${t.fromPayout}+`;
      return `${pct(t.bps)} (${range})`;
    })
    .join(", ");
}

/** The trader's share of a withdrawal of `amount`, given the payouts already taken. */
export function splitForPayout(s: SplitSchedule, prior: PriorPayouts, amount: Cents): SplitResult {
  validateSplitSchedule(s);
  assertCents(amount, "payout amount");
  if (amount < 0) throw new RangeError("payout amount cannot be negative");
  let share: Cents;
  let description: string;
  if (s.kind === "flat") {
    share = applyBps(amount, s.bps);
    description = pct(s.bps);
  } else if (s.kind === "by_payout_number") {
    const n = prior.count + 1;
    const tier = [...s.tiers].reverse().find((t) => t.fromPayout <= n)!;
    share = applyBps(amount, tier.bps);
    description = `${pct(tier.bps)} (payout ${n})`;
  } else {
    const allowanceLeft = Math.max(0, s.firstAmount - prior.grossTotal);
    const atFirst = Math.min(amount, allowanceLeft);
    share = applyBps(atFirst, s.firstBps) + applyBps(amount - atFirst, s.thenBps);
    description =
      atFirst === amount ? `${pct(s.firstBps)} (within first ${usd(s.firstAmount)})`
        : atFirst === 0 ? pct(s.thenBps)
          : `${pct(s.firstBps)} on ${usd(atFirst)}, ${pct(s.thenBps)} on the rest`;
  }
  return { traderShare: share, effectiveBps: amount > 0 ? Math.round((share * 10_000) / amount) : 0, description };
}

/** The account's split schedule: an explicit schedule, else its flat split, else unknown. */
export function splitScheduleOf(rules: PayoutRuleSet | null | undefined): SplitSchedule | null {
  if (!rules) return null;
  if (rules.splitSchedule) return rules.splitSchedule;
  return rules.profitSplitBps === null ? null : { kind: "flat", bps: rules.profitSplitBps };
}

/** Prior-payout totals from a ledger's payouts. */
export function priorPayouts(payouts: readonly PayoutRecord[]): PriorPayouts {
  return { count: payouts.length, grossTotal: payouts.reduce((s, p) => s + p.grossAmount, 0) };
}

/**
 * Cash the trader received from each recorded payout: the recorded net amount
 * when there is one, otherwise the schedule applied in date order.
 */
export function cashReceivedFromPayouts(payouts: readonly PayoutRecord[], schedule: SplitSchedule | null): Cents | null {
  let total = 0;
  for (const { cash } of cashPerPayout(payouts, schedule)) {
    if (cash === null) return null;
    total += cash;
  }
  return total;
}

/**
 * Cash from each payout, in date order: the recorded net amount, otherwise the
 * split schedule applied in payout order, otherwise null (unknown).
 */
export function cashPerPayout(payouts: readonly PayoutRecord[], schedule: SplitSchedule | null): { payout: PayoutRecord; cash: Cents | null; estimated: boolean }[] {
  const sorted = [...payouts].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  let count = 0;
  let gross = 0;
  return sorted.map((p) => {
    let cash: Cents | null = null;
    let estimated = false;
    if (p.netReceived != null) cash = p.netReceived;
    else if (schedule) {
      cash = splitForPayout(schedule, { count, grossTotal: gross }, p.grossAmount).traderShare;
      estimated = true;
    }
    count += 1;
    gross += p.grossAmount;
    return { payout: p, cash, estimated };
  });
}
