import { compareDates, type IsoDate } from "./dates";
import type { DrawdownRuleSet, PayoutRuleSet } from "./types";

export type AccountType = "evaluation" | "sim_funded" | "live_funded";
export type VerificationStatus = "verified" | "unverified" | "user_confirmed";

/**
 * One published version of a firm's rules for a plan and account type.
 * Rule values are never invented: an unverified template leaves unknown values
 * as null and must be confirmed by the user before results are shown as verified.
 */
export interface RuleVersion {
  id: string;
  firmName: string;
  planName: string;
  accountType: AccountType;
  version: number;
  effectiveDate: IsoDate;
  /** Accounts purchased in this range use this version. null = open-ended. */
  purchasedFrom: IsoDate | null;
  purchasedTo: IsoDate | null;
  drawdown: Partial<DrawdownRuleSet>;
  payout: Partial<PayoutRuleSet>;
  profitTarget: number | null;
  minTradingDaysToPass: number | null;
  newsTradingRestriction: string | null;
  positionLimit: string | null;
  sourceUrl: string | null;
  lastVerifiedDate: IsoDate | null;
  verificationStatus: VerificationStatus;
  status: "draft" | "published" | "archived";
}

export interface AccountRuleSelector {
  firmName: string;
  planName: string;
  accountType: AccountType;
  purchaseDate: IsoDate;
  /** Set when the account was pinned to a version; it is kept unless explicitly migrated. */
  pinnedVersionId?: string | null;
}

/**
 * Pick the rule version for an account. A pinned version always wins, so
 * historical accounts keep the rules they were bought under. Otherwise the
 * newest published version whose purchase window contains the purchase date
 * and whose effective date is on or before it.
 */
export function resolveRuleVersion(versions: readonly RuleVersion[], account: AccountRuleSelector): RuleVersion | null {
  if (account.pinnedVersionId) {
    return versions.find((v) => v.id === account.pinnedVersionId) ?? null;
  }
  const candidates = versions.filter(
    (v) =>
      v.status === "published" &&
      v.firmName === account.firmName &&
      v.planName === account.planName &&
      v.accountType === account.accountType &&
      v.effectiveDate <= account.purchaseDate &&
      (v.purchasedFrom === null || v.purchasedFrom <= account.purchaseDate) &&
      (v.purchasedTo === null || account.purchaseDate <= v.purchasedTo),
  );
  candidates.sort((a, b) => compareDates(b.effectiveDate, a.effectiveDate) || b.version - a.version);
  return candidates[0] ?? null;
}

/** Account-level overrides replace template values key by key. */
export function applyOverrides<T extends object>(base: Partial<T>, overrides: Partial<T> | null | undefined): Partial<T> {
  if (!overrides) return { ...base };
  const out: Partial<T> = { ...base };
  for (const key of Object.keys(overrides) as (keyof T)[]) {
    if (overrides[key] !== undefined) out[key] = overrides[key];
  }
  return out;
}
