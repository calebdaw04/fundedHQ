import { addDays, isWeekday, type Cents, type DayRecord, type DrawdownRuleSet, type IsoDate, type PayoutRuleSet } from "@/lib/engine";
import type { Account } from "./model";
import { splitsForFirm } from "@/lib/firm-splits";

/**
 * Fictional demo accounts. Firm names identify the kind of account only; every
 * rule value below is ILLUSTRATIVE and is not any firm's actual rule.
 */
export const DEMO_RULES_NOTICE =
  "Demo accounts are fictional. Profit splits use each firm's published split; other rule values are illustrative.";

function rng(seed: number) {
  let s = seed;
  return () => (s = (s * 16_807) % 2_147_483_647) / 2_147_483_647;
}

function tradingDaysBack(today: IsoDate, n: number): IsoDate[] {
  const out: IsoDate[] = [];
  let d = today;
  while (out.length < n) {
    if (isWeekday(d)) out.unshift(d);
    d = addDays(d, -1);
  }
  return out;
}

function series(today: IsoDate, n: number, seed: number, biasCents: number, volCents: number): DayRecord[] {
  const r = rng(seed);
  return tradingDaysBack(today, n).map((date) => {
    const pnl = Math.round(((r() - 0.5) * volCents + biasCents) / 500) * 500;
    const trades = 2 + Math.floor(r() * 6);
    const winningTrades = pnl > 0 ? Math.ceil(trades * (0.5 + r() * 0.3)) : Math.floor(trades * r() * 0.4);
    return { date, netPnl: pnl, trades, winningTrades: Math.min(trades, winningTrades), source: "demo" };
  });
}

/** Fixed P&L for the most recent trading days, oldest first. */
function fixedSeries(today: IsoDate, pnls: Cents[]): DayRecord[] {
  return tradingDaysBack(today, pnls.length).map((date, i) => ({ date, netPnl: pnls[i]!, trades: 4, winningTrades: pnls[i]! > 0 ? 3 : 1, source: "demo" }));
}

const trailing = (max: Cents, stopsAt: Cents | null, daily: Cents | null = null): DrawdownRuleSet => ({
  method: "eod_trailing",
  maxDrawdown: max,
  trailingStopsAt: stopsAt,
  dailyLossLimit: daily,
  basis: "balance",
  withdrawalResetsHighWater: false,
  dailyLossHardBreach: false,
});

const illustrativePayout = (overrides: Partial<PayoutRuleSet> = {}): PayoutRuleSet => ({
  profitSplitBps: 9_000,
  minPayout: 50_000,
  maxPayout: 200_000,
  requiredTradingDays: 5,
  requiredWinningDays: 5,
  minWinningDayProfit: 5_000,
  payoutFrequencyDays: "none",
  consistency: { maxLargestDayBps: 3_000, period: "since_last_payout", qualifyingDayMinimum: 0 },
  safetyBuffer: 10_000,
  maxPayoutCount: "none",
  countsResetAfterPayout: true,
  ...overrides,
});

/** The firm's published split for a plan (see src/lib/firm-splits.ts). */
function publishedSplit(firm: string, planIndex?: number): Pick<PayoutRuleSet, "profitSplitBps" | "splitSchedule"> {
  const f = splitsForFirm(firm);
  const schedule = f?.plans[planIndex ?? f.defaultPlan]?.schedule ?? null;
  return { profitSplitBps: schedule?.kind === "flat" ? schedule.bps : null, splitSchedule: schedule };
}

let counter = 0;
export const newId = () => `demo-${Date.now().toString(36)}-${(counter++).toString(36)}`;

function account(today: IsoDate, a: Omit<Account, "id" | "updatedAt" | "dataSource" | "archived" | "failed" | "notes"> & Partial<Account>): Account {
  return { id: newId(), updatedAt: `${today}T00:00:00Z`, dataSource: "demo", archived: false, failed: false, notes: "", ...a };
}

export function createDemoAccounts(today: IsoDate): Account[] {
  const apexDays = series(today, 24, 7, 9_000, 60_000);
  const apexPayoutDate = apexDays[apexDays.length - 9]!.date;
  const tptDays = series(today, 14, 21, 11_000, 50_000);
  const mffDays = series(today, 18, 3, -9_000, 70_000);
  const liveDays = series(today, 10, 11, 6_000, 40_000);

  return [
    account(today, {
      nickname: "Apex PA #1",
      identifier: "APX-50K-PA-0412",
      firm: "Apex Trader Funding",
      plan: "50K",
      type: "sim_funded",
      platform: "Rithmic",
      purchaseDate: addDays(today, -70),
      activationDate: addDays(today, -45),
      accountSize: 5_000_000,
      ledger: {
        startingBalance: 5_000_000,
        days: apexDays,
        payouts: [{ id: newId(), date: apexPayoutDate, grossAmount: 100_000, netReceived: null, deductedFromBalance: true }],
      },
      drawdownRules: trailing(250_000, 5_010_000),
      payoutRules: illustrativePayout(publishedSplit("Apex Trader Funding")),
      profitTarget: null,
      minTradingDaysToPass: null,
      feesPaid: 25_200,
    }),
    account(today, {
      nickname: "Apex PA #2",
      identifier: "APX-50K-PA-0413",
      firm: "Apex Trader Funding",
      plan: "50K",
      type: "sim_funded",
      platform: "Rithmic",
      purchaseDate: addDays(today, -70),
      activationDate: addDays(today, -44),
      accountSize: 5_000_000,
      ledger: { startingBalance: 5_000_000, days: series(today, 22, 8, 7_000, 60_000), payouts: [] },
      drawdownRules: trailing(250_000, 5_010_000),
      payoutRules: illustrativePayout(publishedSplit("Apex Trader Funding")),
      profitTarget: null,
      minTradingDaysToPass: null,
      feesPaid: 25_200,
    }),
    account(today, {
      nickname: "Tradeify 100K eval",
      identifier: "TDY-100K-EV-2207",
      firm: "Tradeify",
      plan: "100K",
      type: "evaluation",
      platform: "Tradovate",
      purchaseDate: addDays(today, -12),
      activationDate: null,
      accountSize: 10_000_000,
      ledger: { startingBalance: 10_000_000, days: series(today, 7, 5, 30_000, 120_000), payouts: [] },
      drawdownRules: trailing(300_000, 10_010_000, 200_000),
      payoutRules: null,
      profitTarget: 600_000,
      minTradingDaysToPass: 5,
      feesPaid: 20_700,
    }),
    account(today, {
      nickname: "MFFU 50K",
      identifier: "MFF-50K-SF-118",
      firm: "My Funded Futures",
      plan: "50K",
      type: "sim_funded",
      platform: "Tradovate",
      purchaseDate: addDays(today, -40),
      activationDate: addDays(today, -26),
      accountSize: 5_000_000,
      ledger: { startingBalance: 5_000_000, days: mffDays, payouts: [] },
      drawdownRules: trailing(200_000, 5_000_000, 100_000),
      payoutRules: illustrativePayout({ ...publishedSplit("My Funded Futures"), payoutFrequencyDays: 14, consistency: { maxLargestDayBps: 4_000, period: "since_last_payout", qualifyingDayMinimum: 0 } }),
      profitTarget: null,
      minTradingDaysToPass: null,
      feesPaid: 22_800,
    }),
    account(today, {
      nickname: "MFFU live",
      identifier: "MFF-LIVE-0007",
      firm: "My Funded Futures",
      plan: "Live",
      type: "live_funded",
      platform: "Tradovate",
      purchaseDate: addDays(today, -120),
      activationDate: addDays(today, -16),
      accountSize: 5_000_000,
      ledger: { startingBalance: 5_000_000, days: liveDays, payouts: [] },
      drawdownRules: { ...trailing(200_000, 5_000_000), method: "static" },
      // Plan not recorded, so the split is unknown (as is the safety buffer).
      payoutRules: illustrativePayout({ profitSplitBps: null, splitSchedule: null, safetyBuffer: null }),
      profitTarget: null,
      minTradingDaysToPass: null,
      feesPaid: 0,
      notes: "Plan and safety buffer not recorded yet, so the split and payout eligibility show as unknown.",
    }),
    account(today, {
      nickname: "TPT 25K",
      identifier: "TPT-25K-PRO-77",
      firm: "Take Profit Trader",
      plan: "25K",
      type: "sim_funded",
      platform: "Tradovate",
      purchaseDate: addDays(today, -35),
      activationDate: addDays(today, -21),
      accountSize: 2_500_000,
      ledger: { startingBalance: 2_500_000, days: tptDays, payouts: [] },
      drawdownRules: trailing(150_000, 2_500_000),
      payoutRules: illustrativePayout({ ...publishedSplit("Take Profit Trader"), requiredWinningDays: "none", requiredTradingDays: "none", consistency: "none", safetyBuffer: 50_000, minPayout: 25_000 }),
      profitTarget: null,
      minTradingDaysToPass: null,
      feesPaid: 28_000,
    }),
    account(today, {
      nickname: "Lucid 50K",
      identifier: "LUC-50K-FD-31",
      firm: "Lucid Trading",
      plan: "50K",
      type: "sim_funded",
      platform: "Not set",
      purchaseDate: addDays(today, -30),
      activationDate: addDays(today, -14),
      accountSize: 5_000_000,
      // Ends 20% from its floor: shows the high-risk state without being breached.
      ledger: { startingBalance: 5_000_000, days: fixedSeries(today, [40_000, 25_000, -30_000, -45_000, 10_000, -60_000, -35_000]), payouts: [] },
      drawdownRules: trailing(200_000, 5_000_000, 100_000),
      payoutRules: illustrativePayout(publishedSplit("Lucid Trading")),
      profitTarget: null,
      minTradingDaysToPass: null,
      feesPaid: 19_900,
    }),
    account(today, {
      nickname: "Alpha Funded 50K eval",
      identifier: "ALF-50K-EV-05",
      firm: "Alpha Funded",
      plan: "50K",
      type: "evaluation",
      platform: "Not set",
      purchaseDate: addDays(today, -9),
      activationDate: null,
      accountSize: 5_000_000,
      ledger: { startingBalance: 5_000_000, days: fixedSeries(today, [35_000, -42_000, 28_000, 51_000, -18_000]), payouts: [] },
      // One Step Flex 50K per Alpha Funded's help center (checked 2026-12-01): 5% EOD max loss
      // locking at the starting balance, 3% daily loss limit, and reaching it is a hard breach.
      drawdownRules: { ...trailing(250_000, 5_000_000, 150_000), dailyLossHardBreach: true },
      payoutRules: null,
      profitTarget: 300_000,
      minTradingDaysToPass: 5,
      feesPaid: 15_900,
    }),
    account(today, {
      nickname: "TPT 50K eval",
      identifier: "TPT-50K-EV-09",
      firm: "Take Profit Trader",
      plan: "50K",
      type: "evaluation",
      platform: "Tradovate",
      purchaseDate: addDays(today, -20),
      activationDate: null,
      accountSize: 5_000_000,
      ledger: { startingBalance: 5_000_000, days: series(today, 9, 13, -22_000, 90_000), payouts: [] },
      drawdownRules: trailing(200_000, 5_000_000),
      payoutRules: null,
      profitTarget: 300_000,
      minTradingDaysToPass: 5,
      feesPaid: 17_000,
      failed: true,
      notes: "Marked breached by the trader.",
    }),
  ];
}

export interface DemoExpense {
  id: string;
  date: IsoDate;
  category: "Platform subscription" | "Market data" | "Trade copier" | "Education" | "Other";
  description: string;
  amount: Cents;
}

export function createDemoExpenses(today: IsoDate): DemoExpense[] {
  return [
    { id: newId(), date: addDays(today, -28), category: "Platform subscription", description: "Charting platform (monthly)", amount: 9_900 },
    { id: newId(), date: addDays(today, -28), category: "Market data", description: "CME bundle (monthly)", amount: 3_900 },
  ];
}
