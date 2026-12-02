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
