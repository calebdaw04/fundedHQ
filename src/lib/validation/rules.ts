import { z } from "zod";
import { isoDate, payoutRulesSchema } from "./account";

const cents = z.number().int().min(-9e13).max(9e13);
const positive = cents.refine((v) => v > 0, "Must be greater than zero.");

/**
 * Drawdown values a template knows, as entered in the editor. null = not on
 * record (left for the trader to enter). For the trailing stop and the daily
 * loss limit, "none" means the firm has none, which is different from unknown.
 */
export const templateDrawdownSchema = z
  .object({
    method: z.enum(["static", "eod_trailing", "intraday_trailing"]).nullable(),
    maxDrawdown: positive.nullable(),
    trailingStopsAt: z.union([cents, z.literal("none")]).nullable(),
    dailyLossLimit: z.union([positive, z.literal("none")]).nullable(),
    basis: z.enum(["balance", "equity"]).nullable(),
    withdrawalResetsHighWater: z.boolean().nullable(),
    dailyLossHardBreach: z.boolean().nullable(),
  })
  .refine((d) => d.dailyLossHardBreach !== true || typeof d.dailyLossLimit === "number", { message: "A hard daily-loss breach needs a daily loss limit.", path: ["dailyLossLimit"] });

export type TemplateDrawdownInput = z.infer<typeof templateDrawdownSchema>;

/**
 * Stored form (rule_versions.drawdown): a key is present only when known; for
 * the trailing stop and daily loss limit a stored null means "none".
 */
export function storedDrawdown(d: TemplateDrawdownInput): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, val] of Object.entries(d)) {
    if (val === null) continue;
    out[k] = val === "none" ? null : val;
  }
  return out;
}

const storedField = {
  method: z.enum(["static", "eod_trailing", "intraday_trailing"]),
  maxDrawdown: positive,
  trailingStopsAt: cents.nullable(),
  dailyLossLimit: positive.nullable(),
  basis: z.enum(["balance", "equity"]),
  withdrawalResetsHighWater: z.boolean(),
  dailyLossHardBreach: z.boolean(),
} as const;

/** Read a stored drawdown object, keeping each field only if it's valid; anything else is treated as unknown. */
export function readStoredDrawdown(value: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!value || typeof value !== "object") return out;
  for (const [k, schema] of Object.entries(storedField)) {
    if (!(k in value)) continue;
    const r = (schema as z.ZodTypeAny).safeParse((value as Record<string, unknown>)[k]);
    if (r.success) out[k] = r.data;
  }
  return out;
}

const httpsUrl = z
  .string()
  .trim()
  .max(500)
  .refine((u) => {
    try {
      return new URL(u).protocol === "https:";
    } catch {
      return false;
    }
  }, "Use the firm’s official https:// page.");

export const ruleVersionInputSchema = z
  .object({
    firmId: z.uuid("Choose a firm."),
    planName: z.string().trim().min(1, "Enter the plan name.").max(80),
    accountSize: positive.nullable(),
    accountType: z.enum(["evaluation", "sim_funded", "live_funded"]),
    effectiveDate: isoDate,
    purchasedFrom: isoDate.nullable(),
    purchasedTo: isoDate.nullable(),
    drawdown: templateDrawdownSchema,
    payout: payoutRulesSchema.nullable(),
    profitTarget: z.number().int().min(0).max(9e13).nullable(),
    minTradingDaysToPass: z.number().int().min(0).max(365).nullable(),
    newsTradingRestriction: z.string().trim().max(500).nullable(),
    positionLimit: z.string().trim().max(200).nullable(),
    sourceUrl: httpsUrl.nullable(),
    lastVerifiedOn: isoDate.nullable(),
    verification: z.enum(["verified", "unverified", "user_confirmed"]),
  })
  .refine((r) => r.accountType !== "evaluation" || r.payout === null, { message: "Evaluation templates don’t have payout rules.", path: ["payout"] })
  .refine((r) => !r.purchasedFrom || !r.purchasedTo || r.purchasedTo >= r.purchasedFrom, { message: "The purchase window ends before it starts.", path: ["purchasedTo"] })
  .refine((r) => r.verification !== "verified" || (r.sourceUrl !== null && r.lastVerifiedOn !== null), {
    message: "A verified template needs the source page and the date it was checked.",
    path: ["verification"],
  });

export type RuleVersionInput = z.infer<typeof ruleVersionInputSchema>;

export const firmInputSchema = z.object({
  name: z.string().trim().min(1, "Enter the firm’s name.").max(80),
  websiteUrl: httpsUrl.nullable(),
});
