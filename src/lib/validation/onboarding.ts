import { z } from "zod";

export const ACCOUNT_COUNT_OPTIONS = ["1-2", "3-5", "6-10", "11-20", "20+"] as const;
export const PLATFORM_OPTIONS = ["Tradovate", "Rithmic", "NinjaTrader", "TradingView", "ProjectX", "Quantower", "Other"] as const;
export const GOAL_OPTIONS = [
  { value: "track_drawdown", label: "Stay clear of drawdown limits" },
  { value: "payout_timing", label: "Know when payouts are eligible" },
  { value: "net_profit", label: "See real net profit after fees" },
  { value: "consistency", label: "Meet consistency rules" },
  { value: "organize", label: "Keep many accounts organized" },
] as const;

const short = z.string().trim().min(1).max(60);

export const onboardingSchema = z.object({
  firms: z.array(short).max(20),
  otherFirm: z.string().trim().max(60).optional().default(""),
  accountCount: z.enum(ACCOUNT_COUNT_OPTIONS, { message: "Choose how many accounts you run." }),
  platforms: z.array(z.enum(PLATFORM_OPTIONS)).max(PLATFORM_OPTIONS.length),
  goals: z.array(z.enum(GOAL_OPTIONS.map((g) => g.value) as [string, ...string[]])).max(GOAL_OPTIONS.length),
  next: z.enum(["add_account", "dashboard"]).default("dashboard"),
});

export type OnboardingAnswers = {
  firms: string[];
  accountCount: (typeof ACCOUNT_COUNT_OPTIONS)[number];
  platforms: string[];
  goals: string[];
};

/** Parse the onboarding form. Firms merge the picked list and the "other" box, de-duplicated. */
export function parseOnboarding(formData: FormData) {
  const parsed = onboardingSchema.safeParse({
    firms: formData.getAll("firms").map(String),
    otherFirm: formData.get("otherFirm") ?? "",
    accountCount: formData.get("accountCount") ?? undefined,
    platforms: formData.getAll("platforms").map(String),
    goals: formData.getAll("goals").map(String),
    next: formData.get("next") ?? "dashboard",
  });
  if (!parsed.success) return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Check your answers." };
  const { otherFirm, next, ...rest } = parsed.data;
  const seen = new Set<string>();
  const firms = [...rest.firms, ...(otherFirm ? [otherFirm] : [])].filter((f) => {
    const k = f.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  const answers: OnboardingAnswers = { ...rest, firms };
  return { ok: true as const, answers, next };
}
