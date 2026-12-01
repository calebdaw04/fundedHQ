import type { RuleTemplate } from "@/lib/rules/template";

/**
 * Demo templates for a FICTIONAL firm, so the demo can show how rule templates
 * work without presenting any real firm's rules. Every value here is invented.
 */
export const DEMO_TEMPLATE_FIRM = "Demo Futures Co. (fictional)";

const base = {
  firmId: null,
  planId: null,
  firmName: DEMO_TEMPLATE_FIRM,
  planName: "50K",
  accountSize: 5_000_000,
  purchasedFrom: null,
  purchasedTo: null,
  newsTradingRestriction: null,
  positionLimit: "Up to 5 contracts (fictional)",
  sourceUrl: null,
  lastVerifiedDate: null,
  verificationStatus: "unverified" as const,
  status: "published" as const,
  fictional: true,
};

export function createDemoTemplates(): RuleTemplate[] {
  return [
    {
      ...base,
      id: "demo-rules-eval-v1",
      accountType: "evaluation",
      version: 1,
      effectiveDate: "2026-01-01",
      purchasedTo: "2026-08-31",
      drawdown: { method: "eod_trailing", maxDrawdown: 250_000, trailingStopsAt: 5_010_000, dailyLossLimit: null, basis: "balance", withdrawalResetsHighWater: false, dailyLossHardBreach: false },
      payout: {},
      profitTarget: 300_000,
      minTradingDaysToPass: 5,
    },
    {
      ...base,
      id: "demo-rules-eval-v2",
      accountType: "evaluation",
      version: 2,
      effectiveDate: "2026-09-01",
      drawdown: { method: "eod_trailing", maxDrawdown: 200_000, trailingStopsAt: 5_010_000, dailyLossLimit: 100_000, basis: "balance", withdrawalResetsHighWater: false, dailyLossHardBreach: false },
      payout: {},
      profitTarget: 300_000,
      minTradingDaysToPass: 3,
      newsTradingRestriction: "No trading 2 minutes either side of tier-1 news (fictional)",
    },
    {
      ...base,
      id: "demo-rules-funded-v1",
      accountType: "sim_funded",
      version: 1,
      effectiveDate: "2026-01-01",
      drawdown: { method: "eod_trailing", maxDrawdown: 200_000, trailingStopsAt: 5_010_000, dailyLossLimit: null, basis: "balance", withdrawalResetsHighWater: false, dailyLossHardBreach: false },
      payout: {
        profitSplitBps: 9_000,
        splitSchedule: { kind: "flat", bps: 9_000 },
        minPayout: 50_000,
        maxPayout: 200_000,
        requiredTradingDays: 5,
        requiredWinningDays: 5,
        minWinningDayProfit: 10_000,
        payoutFrequencyDays: null,
        consistency: { maxLargestDayBps: 4_000, period: "since_last_payout", qualifyingDayMinimum: 0 },
        safetyBuffer: null,
        maxPayoutCount: "none",
        countsResetAfterPayout: true,
      },
      profitTarget: null,
      minTradingDaysToPass: null,
    },
  ];
}
