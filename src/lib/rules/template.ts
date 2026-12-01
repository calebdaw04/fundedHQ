import {
  compareDates,
  resolveRuleVersion,
  type AccountType,
  type Cents,
  type DrawdownRuleSet,
  type IsoDate,
  type PayoutRuleSet,
  type RuleVersion,
} from "@/lib/engine";
import type { Account } from "@/lib/demo/model";

/** A firm's rules for one plan and account type, at one version. */
export interface RuleTemplate extends RuleVersion {
  firmId: string | null;
  planId: string | null;
  accountSize: Cents | null;
  /** Demo-only templates for a fictional firm. */
  fictional?: boolean;
}

const norm = (s: string) => s.trim().toLowerCase();

export function isSameSlot(a: Pick<RuleTemplate, "firmName" | "planName" | "accountType">, b: Pick<RuleTemplate, "firmName" | "planName" | "accountType">) {
  return norm(a.firmName) === norm(b.firmName) && norm(a.planName) === norm(b.planName) && a.accountType === b.accountType;
}

/** Published templates for a firm and account type, newest first. */
export function templatesFor(templates: readonly RuleTemplate[], firm: string, type: AccountType): RuleTemplate[] {
  return templates
    .filter((t) => t.status === "published" && norm(t.firmName) === norm(firm) && t.accountType === type)
    .sort((a, b) => a.planName.localeCompare(b.planName) || compareDates(b.effectiveDate, a.effectiveDate) || b.version - a.version);
}

/**
 * The template that applies to an account bought on `purchaseDate`, using the
 * engine's version resolution (effective date and purchase window).
 */
export function suggestTemplate(
  templates: readonly RuleTemplate[],
  account: { firm: string; plan: string; type: AccountType; purchaseDate: IsoDate },
): RuleTemplate | null {
  const plan = templates.find((t) => norm(t.firmName) === norm(account.firm) && norm(t.planName) === norm(account.plan));
  if (!plan) return null;
  return resolveRuleVersion(templates, { firmName: plan.firmName, planName: plan.planName, accountType: account.type, purchaseDate: account.purchaseDate }) as RuleTemplate | null;
}

/** A newer published version for the same firm, plan and type, if there is one. */
export function newerVersion(templates: readonly RuleTemplate[], current: RuleTemplate): RuleTemplate | null {
  const newer = templates
    .filter((t) => t.status === "published" && t.id !== current.id && isSameSlot(t, current))
    .filter((t) => compareDates(t.effectiveDate, current.effectiveDate) > 0 || (t.effectiveDate === current.effectiveDate && t.version > current.version))
    .sort((a, b) => compareDates(b.effectiveDate, a.effectiveDate) || b.version - a.version);
  return newer[0] ?? null;
}

/** Template payout rules as a complete rule set (unknown values stay null), or null for evaluations. */
export function templatePayout(t: RuleTemplate): PayoutRuleSet | null {
  if (t.accountType === "evaluation") return null;
  const p = t.payout;
  return {
    profitSplitBps: p.profitSplitBps ?? null,
    splitSchedule: p.splitSchedule ?? null,
    minPayout: p.minPayout ?? null,
    maxPayout: p.maxPayout ?? null,
    requiredTradingDays: p.requiredTradingDays ?? null,
    requiredWinningDays: p.requiredWinningDays ?? null,
    minWinningDayProfit: p.minWinningDayProfit ?? null,
    payoutFrequencyDays: p.payoutFrequencyDays ?? null,
    consistency: p.consistency ?? null,
    safetyBuffer: p.safetyBuffer ?? null,
    maxPayoutCount: p.maxPayoutCount ?? null,
    countsResetAfterPayout: p.countsResetAfterPayout ?? false,
  };
}

const DRAWDOWN_LABEL: Record<keyof DrawdownRuleSet, string> = {
  method: "Drawdown method",
  maxDrawdown: "Maximum drawdown",
  trailingStopsAt: "Trailing stop level",
  dailyLossLimit: "Daily loss limit",
  basis: "Threshold basis",
  withdrawalResetsHighWater: "Trailing after payouts",
  dailyLossHardBreach: "Daily loss hard breach",
};

const PAYOUT_LABEL: Partial<Record<keyof PayoutRuleSet, string>> = {
  profitSplitBps: "Profit split",
  splitSchedule: "Profit split",
  minPayout: "Minimum payout",
  maxPayout: "Maximum payout",
  requiredTradingDays: "Trading days required",
  requiredWinningDays: "Winning days required",
  minWinningDayProfit: "Winning day minimum",
  payoutFrequencyDays: "Days between payouts",
  consistency: "Consistency rule",
  safetyBuffer: "Safety buffer",
  maxPayoutCount: "Maximum number of payouts",
  countsResetAfterPayout: "Counts reset after payout",
};

/**
 * Rules where the account's values differ from the template's known values.
 * Values the template leaves unknown never count as differences.
 */
export function templateDifferences(t: RuleTemplate, a: Account): string[] {
  const out = new Set<string>();
  const same = (x: unknown, y: unknown) => JSON.stringify(x ?? null) === JSON.stringify(y ?? null);
  for (const [k, v] of Object.entries(t.drawdown) as [keyof DrawdownRuleSet, unknown][]) {
    if (v !== undefined && v !== null && !same(v, a.drawdownRules[k])) out.add(DRAWDOWN_LABEL[k]);
  }
  if (t.accountType === "evaluation") {
    if (t.profitTarget !== null && t.profitTarget !== a.profitTarget) out.add("Profit target");
    if (t.minTradingDaysToPass !== null && t.minTradingDaysToPass !== a.minTradingDaysToPass) out.add("Minimum trading days");
  } else if (a.payoutRules) {
    for (const [k, v] of Object.entries(t.payout) as [keyof PayoutRuleSet, unknown][]) {
      if (v !== undefined && v !== null && !same(v, a.payoutRules[k]) && PAYOUT_LABEL[k]) out.add(PAYOUT_LABEL[k]!);
    }
  }
  if (t.accountSize !== null && t.accountSize !== a.accountSize) out.add("Account size");
  return [...out];
}

export const VERIFICATION_LABEL: Record<RuleTemplate["verificationStatus"], string> = {
  verified: "Verified against the firm’s published rules",
  unverified: "Not yet verified",
  user_confirmed: "Confirmed by a trader",
};
