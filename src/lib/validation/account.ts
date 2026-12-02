import { z } from "zod";

/** Whole cents within the safe integer range. */
const cents = z.number().int("Must be a whole number of cents.").min(-9e15).max(9e15);
const positiveCents = cents.refine((v) => v > 0, "Must be greater than zero.");
const nonNegCents = cents.refine((v) => v >= 0, "Can’t be negative.");
const bps = z.number().int().min(0).max(10_000);
export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a YYYY-MM-DD date.").refine((d) => !Number.isNaN(Date.parse(`${d}T00:00:00Z`)), "Not a real date.");

/** A rule that may be a value, confirmed absent ("none"), or unknown (null). */
const requirement = <T extends z.ZodTypeAny>(inner: T) => z.union([inner, z.literal("none"), z.null()]);

export const splitScheduleSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("flat"), bps }),
  z.object({
    kind: z.literal("by_payout_number"),
    tiers: z.array(z.object({ fromPayout: z.number().int().min(1), bps })).min(1).max(20),
  }),
  z.object({ kind: z.literal("first_amount_then"), firstAmount: positiveCents, firstBps: bps, thenBps: bps }),
]);

export const consistencyRuleSchema = z.object({
  maxLargestDayBps: z.number().int().min(1).max(10_000),
  period: z.enum(["since_last_payout", "all_time"]),
  qualifyingDayMinimum: nonNegCents,
  basis: z.enum(["period_profit", "profit_target"]).optional(),
});

/** An evaluation's consistency rule: a rule, "none" (the firm has none) or null (unknown). */
export const evaluationConsistencySchema = requirement(consistencyRuleSchema);

export const payoutRulesSchema = z.object({
  profitSplitBps: bps.nullable(),
  splitSchedule: splitScheduleSchema.nullable().optional(),
  minPayout: requirement(nonNegCents),
  maxPayout: requirement(nonNegCents),
  requiredTradingDays: requirement(z.number().int().min(0).max(1000)),
  requiredWinningDays: requirement(z.number().int().min(0).max(1000)),
  minWinningDayProfit: nonNegCents.nullable(),
  payoutFrequencyDays: requirement(z.number().int().min(0).max(366)),
  consistency: requirement(consistencyRuleSchema),
  safetyBuffer: requirement(nonNegCents),
  maxPayoutCount: requirement(z.number().int().min(0).max(1000)),
  countsResetAfterPayout: z.boolean(),
});

export const drawdownRulesSchema = z
  .object({
    method: z.enum(["static", "eod_trailing", "intraday_trailing"]),
    maxDrawdown: positiveCents,
    trailingStopsAt: cents.nullable(),
    dailyLossLimit: positiveCents.nullable(),
    basis: z.enum(["balance", "equity"]),
    withdrawalResetsHighWater: z.boolean(),
    dailyLossHardBreach: z.boolean(),
  })
  .refine((r) => !r.dailyLossHardBreach || r.dailyLossLimit !== null, {
    message: "A hard daily-loss breach needs a daily loss limit.",
    path: ["dailyLossLimit"],
  });

const text = (max: number) => z.string().trim().max(max);

/** Everything needed to create an account (no id, history or status). */
export const accountDraftSchema = z
  .object({
    nickname: text(80).min(1, "Enter a nickname."),
    identifier: text(80),
    firm: text(80).min(1, "Choose a firm."),
    plan: text(120),
    type: z.enum(["evaluation", "sim_funded", "live_funded"]),
    platform: text(60),
    purchaseDate: isoDate.nullable(),
    activationDate: isoDate.nullable(),
    accountSize: positiveCents,
    startingBalance: cents,
    drawdownRules: drawdownRulesSchema,
    payoutRules: payoutRulesSchema.nullable(),
    evaluationConsistency: evaluationConsistencySchema.optional(),
    profitTarget: nonNegCents.nullable(),
    minTradingDaysToPass: z.number().int().min(0).max(365).nullable(),
    feesPaid: nonNegCents,
    notes: text(2000),
    /** Template version the rules came from, or null when entered by hand. */
    ruleVersionId: z.string().min(1).max(64).nullable().default(null),
  })
  .refine((a) => a.type !== "evaluation" || a.payoutRules === null, {
    message: "Evaluation accounts don’t have payout rules.",
    path: ["payoutRules"],
  });

export type AccountDraft = z.infer<typeof accountDraftSchema>;

export const bulkCountSchema = z.number().int().min(1, "Add at least 1 account.").max(50, "Add up to 50 accounts at a time.");

export const dayEntrySchema = z.object({ accountId: z.uuid(), date: isoDate, netPnl: cents });
export const balanceEntrySchema = z.object({ accountId: z.uuid(), date: isoDate, balance: cents });
export const payoutEntrySchema = z
  .object({ accountId: z.uuid(), date: isoDate, grossAmount: positiveCents, netReceived: nonNegCents.nullable() })
  .refine((p) => p.netReceived === null || p.netReceived <= p.grossAmount, {
    message: "Cash received can’t be more than the amount withdrawn.",
    path: ["netReceived"],
  });
export const accountIdSchema = z.uuid();

/** The latest date an entry can use: tomorrow in UTC, to allow for time zones ahead of the server. */
export function latestAllowedDate(now = new Date()): string {
  return new Date(now.getTime() + 86_400_000).toISOString().slice(0, 10);
}
