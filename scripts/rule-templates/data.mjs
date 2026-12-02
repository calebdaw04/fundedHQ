// Published prop firm rules, read from each firm's own help center or website on
// 2026-12-01. Only numbers the firm's page states are filled in; anything the
// page doesn't state is left out, so FundedHQ shows it as "not on record" and the
// trader enters it. Run `node scripts/rule-templates/generate.mjs` after editing.
//
// Money is in dollars here (the generator converts to cents).
// drawdown.method: "static" | "eod_trailing" | "intraday_trailing"
// drawdown.stopsAtStartPlus: trailing stops at starting balance + this many dollars
// drawdown.dailyLoss: dollars, or "none" when the firm has no daily loss limit
// drawdown.dailyLossHard: true when hitting it fails the account

export const CHECKED_ON = "2026-12-01";

const sizes = (list, fn) => list.map((size, i) => ({ size, ...fn(i, size) }));

export const FIRMS = [
  {
    firm: "Apex Trader Funding",
    slug: "apex-trader-funding",
    website: "https://apextraderfunding.com",
    plans: [
      {
        plan: "EOD",
        type: "evaluation",
        source: "https://apextraderfunding.com/help-center/eod-trailing-drawdown-accounts/eod-evaluations/",
        rows: sizes([25_000, 50_000, 100_000, 150_000], (i) => ({
          profitTarget: [1_500, 3_000, 6_000, 9_000][i],
          minDays: 1,
          position: `${[4, 6, 8, 12][i]} contracts`,
          drawdown: { method: "eod_trailing", maxDrawdown: [1_000, 2_000, 3_000, 4_000][i], dailyLoss: [500, 1_000, 1_500, 2_000][i] },
        })),
      },
      {
        plan: "EOD",
        type: "sim_funded",
        source: "https://apextraderfunding.com/help-center/eod-trailing-drawdown-accounts/eod-performance-accounts-pa",
        rows: sizes([25_000, 50_000, 100_000, 150_000], (i) => ({
          position: `${[2, 4, 6, 10][i]} contracts`,
          drawdown: { method: "eod_trailing", maxDrawdown: [1_000, 2_000, 3_000, 4_000][i] },
          payout: { splitBps: 10_000, consistencyBps: 5_000 },
        })),
      },
      {
        plan: "Intraday",
        type: "evaluation",
        source: "https://apextraderfunding.com/help-center/intraday-trailing-drawdown-accounts/intraday-trailing-drawdown-evaluations",
        rows: sizes([25_000, 50_000, 100_000, 150_000], (i) => ({
          profitTarget: [1_500, 3_000, 6_000, 9_000][i],
          minDays: 1,
          drawdown: { method: "intraday_trailing", dailyLoss: "none", basis: "equity" },
        })),
      },
      {
        plan: "Intraday",
        type: "sim_funded",
        source: "https://apextraderfunding.com/help-center/intraday-trailing-drawdown-accounts/intraday-trailing-drawdown-performance-accounts-pa/",
        rows: sizes([25_000, 50_000, 100_000, 150_000], (i) => ({
          drawdown: { method: "intraday_trailing", maxDrawdown: [1_000, 2_000, 3_000, 4_000][i], stopsAtStartPlus: 100, basis: "equity" },
          payout: { splitBps: 10_000, consistencyBps: 5_000 },
        })),
      },
    ],
  },
  {
    firm: "Topstep",
    slug: "topstep",
    website: "https://topstep.com",
    plans: [
      {
        plan: "Trading Combine",
        type: "evaluation",
        source: "https://help.topstep.com/en/articles/8284197-trading-combine-parameters",
        rows: sizes([50_000, 100_000, 150_000], (i) => ({
          profitTarget: [3_000, 6_000, 9_000][i],
          minDays: 2,
          position: `${[5, 10, 15][i]} minis / ${[50, 100, 150][i]} micros`,
          // Trails with the end-of-day balance and locks at the starting balance. The daily
          // loss limit is optional at checkout, so it isn't filled in.
          drawdown: { method: "eod_trailing", maxDrawdown: [2_000, 3_000, 4_500][i], stopsAtStartPlus: 0 },
        })),
      },
      {
        plan: "Express Funded",
        type: "sim_funded",
        source: "https://topstep.com/express-funded-account-rules",
        rows: sizes([50_000, 100_000, 150_000], (i) => ({
          drawdown: { method: "eod_trailing", maxDrawdown: [2_000, 3_000, 4_500][i] },
          payout: { splitBps: 9_000, winningDays: 5, minWinningDay: 150, maxPayout: 5_000, consistency: "none" },
        })),
      },
    ],
  },
  {
    firm: "Tradeify",
    slug: "tradeify",
    website: "https://tradeify.co",
    plans: [
      {
        plan: "Select",
        type: "evaluation",
        source: "https://intercom.help/tradeify/en/articles/12853921-select-evaluation-accounts",
        rows: sizes([25_000, 50_000, 100_000, 150_000], (i) => ({
          profitTarget: [1_500, 3_000, 6_000, 9_000][i],
          minDays: 3,
          position: `${[1, 4, 8, 12][i]} minis / ${[10, 40, 80, 120][i]} micros`,
          drawdown: { method: "eod_trailing", maxDrawdown: [1_000, 2_000, 3_000, 4_500][i], stopsAtStartPlus: 100, dailyLoss: "none" },
        })),
      },
      {
        plan: "Select Flex",
        type: "sim_funded",
        source: "https://intercom.help/tradeify/en/articles/12853921-select-evaluation-accounts",
        rows: sizes([25_000, 50_000, 100_000, 150_000], (i) => ({
          drawdown: { method: "eod_trailing", maxDrawdown: [1_000, 2_000, 3_000, 4_500][i], stopsAtStartPlus: 100, dailyLoss: "none" },
          // Caps for accounts bought on or after Sep 1, 2026.
          payout: { splitBps: 9_000, winningDays: 5, maxPayout: [1_250, 2_500, 3_500, 4_500][i], consistency: "none" },
        })),
      },
      {
        plan: "Growth",
        type: "evaluation",
        source: "https://intercom.help/tradeify/en/articles/10495915-growth-evaluation-accounts",
        rows: sizes([25_000, 50_000, 100_000, 150_000], (i) => ({
          profitTarget: [1_500, 3_000, 6_000, 9_000][i],
          minDays: 1,
          position: `${[1, 4, 8, 12][i]} contracts`,
          drawdown: { method: "eod_trailing", maxDrawdown: [1_000, 2_000, 3_500, 5_000][i], dailyLoss: [600, 1_250, 2_500, 3_750][i], dailyLossHard: false },
        })),
      },
    ],
  },
  {
    firm: "My Funded Futures",
    slug: "my-funded-futures",
    website: "https://myfundedfutures.com",
    plans: [
      {
        plan: "Pro",
        type: "evaluation",
        source: "https://help.myfundedfutures.com/en/articles/17573707-comprehensive-look-into-redesigned-pro-plan",
        rows: sizes([50_000, 100_000, 150_000], (i) => ({
          profitTarget: [3_000, 6_000, 9_000][i],
          minDays: 2,
          drawdown: { method: "eod_trailing", maxDrawdown: [2_000, 3_000, 4_500][i], dailyLoss: "none" },
        })),
      },
      {
        plan: "Pro",
        type: "sim_funded",
        source: "https://help.myfundedfutures.com/en/articles/17573707-comprehensive-look-into-redesigned-pro-plan",
        rows: sizes([50_000, 100_000, 150_000], (i) => ({
          drawdown: { method: "eod_trailing", maxDrawdown: [2_000, 3_000, 4_500][i], dailyLoss: "none" },
          payout: { splitBps: 8_000, minPayout: 1_000, buffer: [2_100, 3_100, 4_600][i], consistency: "none" },
        })),
      },
      {
        plan: "Rapid EOD",
        type: "evaluation",
        source: "https://help.myfundedfutures.com/en/articles/16158363",
        rows: sizes([50_000], () => ({ profitTarget: 3_000, minDays: 4, drawdown: { method: "eod_trailing", maxDrawdown: 2_000, dailyLoss: "none" } })),
      },
      {
        plan: "Builder",
        type: "evaluation",
        source: "https://help.myfundedfutures.com/en/articles/14290805-builder-plan-50k-a-comprehensive-guide",
        rows: sizes([50_000], () => ({ profitTarget: 3_000, minDays: 1, drawdown: { method: "eod_trailing", maxDrawdown: 2_000, dailyLoss: 1_000, dailyLossHard: false } })),
      },
    ],
  },
  {
    firm: "Take Profit Trader",
    slug: "take-profit-trader",
    website: "https://takeprofittrader.com",
    plans: [
      {
        // TPT's own rules page lists only these two sizes; its daily loss limit figures
        // conflict with other TPT pages, so the daily loss limit is left out.
        plan: "Test",
        type: "evaluation",
        source: "https://takeprofittrader.crunch.help/test-rules/rule-4-do-not-hit-end-of-day-eod-maximum-trailing-drawdown",
        rows: sizes([25_000, 50_000], (i) => ({
          profitTarget: [1_500, 3_000][i],
          minDays: 5,
          position: `${[3, 6][i]} contracts`,
          drawdown: { method: "eod_trailing", maxDrawdown: [1_500, 2_000][i] },
        })),
      },
    ],
  },
  {
    firm: "Alpha Futures",
    slug: "alpha-futures",
    website: "https://alpha-futures.com",
    plans: [
      {
        plan: "Zero",
        type: "evaluation",
        source: "https://alpha-futures.com/posts/futures-prop-maximum-loss-limit-explained",
        rows: sizes([25_000, 50_000, 100_000], (i) => ({ profitTarget: [1_500, 3_000, 6_000][i], drawdown: { method: "eod_trailing", maxDrawdown: [1_000, 2_000, 3_000][i] } })),
      },
      {
        plan: "Advanced",
        type: "evaluation",
        source: "https://alpha-futures.com/posts/futures-prop-maximum-loss-limit-explained",
        rows: sizes([50_000, 100_000, 150_000], (i) => ({ profitTarget: [4_000, 8_000, 12_000][i], drawdown: { method: "eod_trailing", maxDrawdown: [1_750, 3_500, 5_250][i] } })),
      },
      {
        plan: "Premium",
        type: "evaluation",
        source: "https://alpha-futures.com/posts/futures-prop-maximum-loss-limit-explained",
        rows: sizes([50_000, 100_000, 150_000], (i) => ({ profitTarget: [3_000, 6_000, 9_000][i], drawdown: { method: "eod_trailing", maxDrawdown: [2_000, 3_000, 4_500][i] } })),
      },
    ],
  },
  {
    firm: "FundedNext Futures",
    slug: "fundednext-futures",
    website: "https://fundednext.com",
    plans: [
      {
        plan: "Flex",
        type: "evaluation",
        source: "https://helpfutures.fundednext.com/en/articles/17229829",
        rows: sizes([50_000, 100_000, 150_000], (i) => ({
          profitTarget: [2_500, 5_000, 8_000][i],
          drawdown: { method: "eod_trailing", maxDrawdown: [1_500, 2_500, 4_000][i], stopsAtStartPlus: 100, dailyLoss: "none" },
        })),
      },
    ],
  },
  {
    firm: "Lucid Trading",
    slug: "lucid-trading",
    website: "https://lucidtrading.com",
    plans: [
      {
        // The page doesn't say how the max loss limit trails, and the daily loss limit is
        // chosen at checkout, so both are left out.
        plan: "LucidFlex",
        type: "evaluation",
        source: "https://support.lucidtrading.com/en/articles/12945790-lucidflex-evaluation-account",
        rows: sizes([25_000, 50_000, 100_000, 150_000], (i) => ({
          profitTarget: [1_250, 3_000, 6_000, 9_000][i],
          position: `${[2, 4, 6, 10][i]} minis / ${[20, 40, 60, 100][i]} micros`,
          drawdown: { maxDrawdown: [1_000, 2_000, 3_000, 4_500][i] },
        })),
      },
    ],
  },
  {
    firm: "Alpha Funded",
    slug: "alpha-funded",
    website: "https://alphafunded.com",
    plans: [
      {
        plan: "Futures Flex",
        type: "evaluation",
        source: "https://faq.alphafunded.com/en/articles/15366088-futures-one-step-flex-program",
        rows: sizes([50_000, 100_000, 150_000], (i, size) => ({
          profitTarget: size * 0.06,
          minDays: 0,
          position: size === 50_000 ? "4 minis / 40 micros" : undefined,
          drawdown: { method: "eod_trailing", maxDrawdown: size * 0.05, stopsAtStartPlus: 0, dailyLoss: size * 0.03, dailyLossHard: true },
        })),
      },
      {
        plan: "Futures Flex",
        type: "sim_funded",
        source: "https://faq.alphafunded.com/en/articles/15366088-futures-one-step-flex-program",
        rows: sizes([50_000, 100_000, 150_000], (i, size) => ({
          drawdown: { method: "eod_trailing", maxDrawdown: size * 0.05, stopsAtStartPlus: 0, dailyLoss: size * 0.03, dailyLossHard: true },
          position: size === 50_000 ? "4 minis / 40 micros" : undefined,
          payout: { splitBps: 9_000, winningDays: 5, minWinningDay: size * 0.005, maxPayout: size === 50_000 ? 2_500 : undefined, consistency: "none" },
        })),
      },
      {
        plan: "Futures Daily",
        type: "evaluation",
        source: "https://faq.alphafunded.com/en/articles/17446916-futures-one-step-daily-program",
        rows: sizes([50_000, 100_000, 150_000], (i) => ({
          profitTarget: [3_000, 6_000, 9_000][i],
          position: i === 0 ? "4 minis / 40 micros" : undefined,
          drawdown: { method: "eod_trailing", maxDrawdown: [1_500, 3_000, 4_500][i], dailyLoss: [1_000, 1_500, 2_250][i], dailyLossHard: true },
        })),
      },
      {
        plan: "Futures Daily",
        type: "sim_funded",
        source: "https://faq.alphafunded.com/en/articles/17446916-futures-one-step-daily-program",
        rows: sizes([50_000, 100_000, 150_000], (i) => ({
          drawdown: { method: "eod_trailing", maxDrawdown: [1_500, 3_000, 4_500][i], dailyLoss: [1_000, 1_500, 2_250][i], dailyLossHard: true },
          payout: { splitBps: 9_000, consistency: "none" },
        })),
      },
      {
        plan: "Instant Flex",
        type: "sim_funded",
        source: "https://faq.alphafunded.com/en/articles/17755959-futures-instant-flex",
        rows: sizes([50_000, 100_000, 150_000], (i) => ({
          drawdown: { maxDrawdown: [2_500, 5_000, 7_500][i], dailyLoss: [1_500, 3_000, 4_500][i], dailyLossHard: true },
          payout: { splitBps: 9_000, consistency: "none" },
        })),
      },
      {
        plan: "Instant Zero",
        type: "sim_funded",
        source: "https://faq.alphafunded.com/en/articles/15366103-futures-instant-zero",
        rows: sizes([50_000, 100_000, 150_000], (i) => ({
          position: `${[4, 8, 12][i]} minis / ${[40, 80, 120][i]} micros`,
          drawdown: { maxDrawdown: [1_500, 3_000, 4_500][i], dailyLoss: [625, 1_250, 1_875][i], dailyLossHard: true, basis: "equity" },
          // 20% for the first payout, rising to 40% by the fifth (see firm-consistency.ts).
          payout: { splitBps: 9_000, consistencyBps: 2_000 },
        })),
      },
    ],
  },
];

// Firms added on 2026-12-02 so the Firm Rules search covers more of the futures
// firms traders use. Same rules as above: only what the firm's own page states.
// These go into their own migration (20261202040000_more_rule_templates.sql).
export const MORE_CHECKED_ON = "2026-12-02";

export const MORE_FIRMS = [
  {
    firm: "Bulenox",
    slug: "bulenox",
    website: "https://bulenox.com",
    plans: [
      {
        // The Qualification (evaluation) help page wasn't reachable, so only the Master
        // account is on record. The page covers both Option 1 (trailing) and Option 2 (EOD).
        plan: "Master",
        type: "sim_funded",
        source: "https://bulenox.com/help/master-account/",
        rows: sizes([10_000, 25_000, 50_000, 100_000, 150_000, 250_000], (i) => ({
          drawdown: { maxDrawdown: [1_000, 1_500, 2_500, 3_000, 4_500, 5_500][i], stopsAtStartPlus: 0 },
          payout: {
            // The first $10,000 is paid with no commission, then 90%.
            schedule: { kind: "first_amount_then", firstAmount: 10_000, firstBps: 10_000, thenBps: 9_000 },
            minPayout: i === 0 ? 500 : 1_000,
            // Maximum for each of the first three payouts; no maximum after that.
            maxPayout: [750, 1_000, 1_500, 1_750, 2_000, 2_500][i],
            buffer: [1_100, 1_600, 2_600, 3_100, 4_600, 5_600][i],
            tradingDays: 10,
            consistencyBps: 4_000,
          },
        })),
      },
    ],
  },
  {
    firm: "DayTraders.com",
    slug: "daytraders",
    website: "https://daytraders.com",
    plans: [
      {
        plan: "EOD",
        type: "evaluation",
        source: "https://intercom.help/daytraders/en/articles/14473672-eod-account-rules",
        rows: sizes([25_000, 50_000, 150_000, 300_000], (i) => ({
          profitTarget: [1_500, 3_000, 8_500, 15_000][i],
          minDays: 2,
          position: `${[6, 10, 12, 40][i]} contracts / ${[60, 100, 120, 400][i]} micros`,
          drawdown: { method: "eod_trailing", maxDrawdown: [1_500, 2_500, 4_000, 6_500][i], dailyLoss: [800, 1_250, 2_000, 3_250][i], dailyLossHard: true },
        })),
      },
      {
        plan: "EOD Pro",
        type: "sim_funded",
        source: "https://intercom.help/daytraders/en/articles/14473672-eod-account-rules",
        rows: sizes([25_000, 50_000, 150_000, 300_000], (i) => ({
          position: `${[6, 10, 12, 40][i]} contracts / ${[60, 100, 120, 400][i]} micros`,
          drawdown: { method: "eod_trailing", maxDrawdown: [1_500, 2_500, 4_000, 6_500][i], stopsAtStartPlus: 0, dailyLoss: [800, 1_250, 2_000, 3_250][i], dailyLossHard: true },
          // Payouts after 8 qualifying days; a qualifying day needs the minimum daily profit.
          payout: { winningDays: 8, minWinningDay: [100, 200, 300, 400][i], consistencyBps: 3_000 },
        })),
      },
    ],
  },
  {
    firm: "Earn2Trade",
    slug: "earn2trade",
    website: "https://earn2trade.com",
    plans: [
      {
        // Only the 25K size is detailed on the Trader Career Path page.
        plan: "Trader Career Path",
        type: "evaluation",
        source: "https://earn2trade.com/trader-career-path",
        rows: sizes([25_000], () => ({ profitTarget: 1_750, minDays: 1, position: "2 contracts", drawdown: { method: "eod_trailing", maxDrawdown: 1_500, dailyLoss: 550 } })),
      },
      {
        plan: "Trader Career Path LiveSim",
        type: "sim_funded",
        source: "https://earn2trade.com/trader-career-path",
        rows: sizes([25_000], () => ({ drawdown: { method: "eod_trailing", maxDrawdown: 1_500, dailyLoss: 550 }, payout: { minPayout: 100 } })),
      },
      {
        // Only the 50K size is detailed on the Gauntlet Mini page.
        plan: "Gauntlet Mini",
        type: "evaluation",
        source: "https://earn2trade.com/gauntlet-mini",
        rows: sizes([50_000], () => ({ profitTarget: 3_000, minDays: 1, position: "4 contracts", drawdown: { method: "eod_trailing", maxDrawdown: 2_000, dailyLoss: 1_100 } })),
      },
      {
        plan: "Gauntlet Mini LiveSim",
        type: "sim_funded",
        source: "https://earn2trade.com/gauntlet-mini",
        rows: sizes([50_000], () => ({ drawdown: { method: "eod_trailing", maxDrawdown: 2_000 }, payout: { minPayout: 100, winningDays: 5, minWinningDay: 150, consistency: "none" } })),
      },
    ],
  },
  {
    firm: "Elite Trader Funding",
    slug: "elite-trader-funding",
    website: "https://elitetraderfunding.com",
    plans: [
      {
        plan: "1 Step",
        type: "evaluation",
        source: "https://elitetraderfunding.app/1-step-evaluation",
        rows: sizes([50_000, 100_000, 250_000], (i) => ({
          profitTarget: [3_000, 6_000, 15_000][i],
          minDays: 5,
          position: `${[8, 14, 24][i]} minis / ${[80, 140, 240][i]} micros`,
          // Trails from the highest unrealized profit; no daily loss limit.
          drawdown: { method: "intraday_trailing", maxDrawdown: [2_000, 3_000, 6_500][i], dailyLoss: "none", basis: "equity" },
        })),
      },
      {
        plan: "1 Step Elite",
        type: "sim_funded",
        source: "https://elitetraderfunding.app/1-step-evaluation",
        rows: sizes([50_000, 100_000, 250_000], (i) => ({
          position: `${[8, 14, 24][i]} minis / ${[80, 140, 240][i]} micros`,
          drawdown: { maxDrawdown: [2_000, 3_000, 6_500][i], stopsAtStartPlus: 100 },
          // 8 qualified days for the first payout, up to $3,000 per cycle, safety net = drawdown + $100.
          payout: { winningDays: 8, maxPayout: 3_000, buffer: [2_100, 3_100, 6_600][i] },
        })),
      },
    ],
  },
  {
    firm: "Funded Futures Family",
    slug: "funded-futures-family",
    website: "https://fundedfuturesfamily.com",
    plans: [
      {
        plan: "Classic",
        type: "evaluation",
        source: "https://intercom.help/funded-futures-family/en/articles/11771280-evaluation-plans-details",
        rows: sizes([50_000, 100_000, 150_000], (i) => ({
          profitTarget: [3_000, 6_000, 9_000][i],
          minDays: 2,
          position: `${[5, 10, 15][i]} minis / ${[50, 100, 150][i]} micros`,
          drawdown: { method: "eod_trailing", maxDrawdown: [2_000, 3_000, 4_500][i] },
        })),
      },
      {
        plan: "Elite",
        type: "evaluation",
        source: "https://intercom.help/funded-futures-family/en/articles/11771280-evaluation-plans-details",
        rows: sizes([50_000, 100_000, 150_000], (i) => ({
          profitTarget: [3_000, 6_000, 9_000][i],
          minDays: 1,
          position: `${[5, 10, 15][i]} minis / ${[50, 100, 150][i]} micros`,
          drawdown: { method: "intraday_trailing", maxDrawdown: [2_000, 3_000, 4_500][i], dailyLoss: "none", basis: "equity" },
        })),
      },
      {
        plan: "Premiere",
        type: "evaluation",
        source: "https://intercom.help/funded-futures-family/en/articles/11771280-evaluation-plans-details",
        rows: sizes([50_000, 100_000, 150_000], (i) => ({
          profitTarget: [3_000, 6_000, 9_000][i],
          minDays: 1,
          position: `${[5, 10, 15][i]} minis / ${[50, 100, 150][i]} micros`,
          drawdown: { method: "eod_trailing", maxDrawdown: [1_500, 2_500, 4_000][i], dailyLoss: "none" },
        })),
      },
    ],
  },
  {
    firm: "Phidias Propfirm",
    slug: "phidias-propfirm",
    website: "https://phidiaspropfirm.com",
    plans: [
      {
        plan: "Express to Live",
        type: "evaluation",
        source: "https://phidiaspropfirm.com/regles",
        rows: sizes([25_000, 50_000, 100_000, 150_000], (i) => ({
          profitTarget: [1_500, 2_500, 3_500, 4_500][i],
          minDays: 1,
          position: `${[2, 5, 7, 9][i]} E-mini / ${[20, 50, 70, 90][i]} micros`,
          drawdown: { method: "static", maxDrawdown: [500, 650, 800, 1_000][i], dailyLoss: "none" },
        })),
      },
      {
        plan: "Fundamental",
        type: "evaluation",
        source: "https://phidiaspropfirm.com/regles",
        rows: sizes([50_000, 100_000, 150_000], (i) => ({
          profitTarget: [4_000, 6_000, 9_000][i],
          minDays: 3,
          position: `${[10, 14, 17][i]} E-mini / ${[100, 140, 170][i]} micros`,
          drawdown: { method: "eod_trailing", maxDrawdown: [2_500, 3_000, 4_500][i], dailyLoss: "none" },
        })),
      },
      {
        plan: "Fundamental",
        type: "sim_funded",
        source: "https://phidiaspropfirm.com/regles",
        rows: sizes([50_000, 100_000, 150_000], (i) => ({
          position: `${[10, 14, 17][i]} E-mini / ${[100, 140, 170][i]} micros`,
          drawdown: { method: "eod_trailing", maxDrawdown: [2_500, 3_000, 4_500][i], stopsAtStartPlus: i < 2 ? 100 : undefined, dailyLoss: "none" },
          payout: {
            splitBps: 8_000,
            minPayout: 500,
            maxPayout: [2_000, 2_500, 2_750][i],
            buffer: [2_600, 3_700, 4_500][i],
            minWinningDay: [150, 200, 250][i],
            tradingDays: 10,
            consistencyBps: 3_000,
          },
        })),
      },
      {
        plan: "Premium",
        type: "evaluation",
        source: "https://phidiaspropfirm.com/regles",
        rows: sizes([50_000, 100_000, 150_000], (i) => ({
          profitTarget: [4_000, 6_000, 9_000][i],
          minDays: 1,
          position: `${[10, 14, 17][i]} E-mini / ${[100, 140, 170][i]} micros`,
          drawdown: { method: "eod_trailing", maxDrawdown: [2_500, 3_000, 4_500][i], dailyLoss: "none" },
        })),
      },
      {
        plan: "Premium",
        type: "sim_funded",
        source: "https://phidiaspropfirm.com/regles",
        rows: sizes([50_000, 100_000, 150_000], (i) => ({
          position: `${[10, 14, 17][i]} E-mini / ${[100, 140, 170][i]} micros`,
          drawdown: { method: "eod_trailing", maxDrawdown: [2_500, 3_000, 4_500][i], dailyLoss: "none" },
          payout: {
            schedule: {
              kind: "by_payout_number",
              tiers: [{ fromPayout: 1, bps: 7_500 }, { fromPayout: 2, bps: 8_000 }, { fromPayout: 3, bps: 8_500 }, { fromPayout: 4, bps: 9_000 }, { fromPayout: 5, bps: 10_000 }],
            },
            minPayout: 500,
            maxPayout: [2_000, 2_500, 2_750][i],
            buffer: [2_600, 3_700, 4_500][i],
            minWinningDay: [150, 200, 250][i],
            consistencyBps: 3_000,
          },
        })),
      },
    ],
  },
  {
    firm: "Top One Futures",
    slug: "top-one-futures",
    website: "https://toponefutures.com",
    plans: [
      {
        plan: "Elite Challenge",
        type: "evaluation",
        source: "https://intercom.help/top-one-futures/en/articles/11020730-overview-of-the-elite-challenge",
        rows: sizes([25_000, 50_000, 100_000, 150_000], (i, size) => ({
          profitTarget: [1_500, 3_000, 6_000, 9_000][i],
          minDays: 1,
          // Moves up at the end of the day; locks at starting balance + $100. The 2.5% daily
          // drawdown pauses trading for the day rather than failing the account.
          drawdown: { method: "eod_trailing", maxDrawdown: [1_000, 2_000, 3_000, 4_500][i], stopsAtStartPlus: 100, dailyLoss: size * 0.025, dailyLossHard: false },
        })),
      },
    ],
  },
  {
    firm: "TradeDay",
    slug: "tradeday",
    website: "https://tradeday.com",
    plans: [
      ...["Intraday", "EOD"].map((kind) => ({
        plan: `Quick Pay ${kind}`,
        type: "evaluation",
        source: "https://tradeday.freshdesk.com/en/support/solutions/articles/103000405228-what-is-quick-pay-",
        rows: sizes([25_000, 50_000, 100_000, 150_000], (i) => ({
          profitTarget: [1_500, 3_000, 6_000, 9_000][i],
          minDays: 5,
          position: `${[2, 5, 10, 15][i]} contracts / ${[20, 50, 50, 50][i]} micros`,
          drawdown: { method: kind === "EOD" ? "eod_trailing" : "intraday_trailing", maxDrawdown: [1_000, 2_000, 3_000, 4_500][i] },
        })),
      })),
      {
        plan: "Quick Pay Funded Sim",
        type: "sim_funded",
        source: "https://tradeday.freshdesk.com/en/support/solutions/articles/103000405228-what-is-quick-pay-",
        // Intraday drawdown whatever the evaluation used; the amounts aren't stated. The split is
        // 50/50 up to $4,000 of current profit and 80/20 above it, so it isn't filled in here.
        rows: sizes([25_000, 50_000, 100_000, 150_000], () => ({ drawdown: { method: "intraday_trailing" }, payout: { minPayout: 250, consistency: "none" } })),
      },
      {
        plan: "Fast Pass",
        type: "evaluation",
        source: "https://tradeday.freshdesk.com/en/support/solutions/articles/103000405229-what-is-fast-pass-",
        rows: sizes([25_000, 50_000, 100_000, 150_000], (i) => ({
          profitTarget: [1_500, 3_000, 6_000, 9_000][i],
          minDays: 1,
          position: `${[2, 5, 10, 15][i]} contracts / ${[20, 50, 50, 50][i]} micros`,
          drawdown: { method: "eod_trailing", maxDrawdown: [1_000, 2_000, 3_000, 4_500][i] },
        })),
      },
      {
        plan: "Fast Pass Funded Sim",
        type: "sim_funded",
        source: "https://tradeday.freshdesk.com/en/support/solutions/articles/103000405229-what-is-fast-pass-",
        // Caps and minimum winning day for accounts opened on or after Jul 26, 2026; not stated for 25K.
        rows: sizes([25_000, 50_000, 100_000, 150_000], (i) => ({
          position: `Starts at ${[1, 2, 3, 4][i]} contract${i ? "s" : ""}, +1 per $2,000 profit`,
          drawdown: { method: "eod_trailing", maxDrawdown: [1_000, 2_000, 3_000, 4_500][i] },
          payout: {
            splitBps: 8_000,
            minPayout: 250,
            maxPayout: [undefined, 1_500, 1_850, 2_250][i],
            winningDays: 5,
            minWinningDay: [undefined, 150, 200, 250][i],
            consistencyBps: 4_500,
          },
        })),
      },
    ],
  },
];
