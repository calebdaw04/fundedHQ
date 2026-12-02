/**
 * Published consistency rules by firm, plan and stage, checked 2026-12-01 (firms added later show their own date).
 *
 * Every entry comes from the firm's own help center or website (kind "official").
 * Firms change these often and differ by plan, so the Consistency Tracker shows
 * the source and date next to each one, and a rule saved on the account always
 * wins over this list.
 *
 * Two ways firms measure it:
 * - "period_profit": best day ÷ total profit (for the evaluation, or since the
 *   last payout on a funded account) must be at or below the limit.
 * - "profit_target": best day ÷ the evaluation's profit target must stay below
 *   the limit. Going over doesn't fail the account; the target rises to
 *   best day ÷ limit.
 */

export type ConsistencyStage = "evaluation" | "funded";
export type ConsistencyBasis = "period_profit" | "profit_target";

export type PublishedConsistency =
  | { kind: "none" }
  | {
      kind: "limit";
      bps: number;
      basis: ConsistencyBasis;
      /** Limits that change with the payout number (first payout = 1). */
      byPayout?: { fromPayout: number; bps: number }[];
      /** Other limits the trader can choose at purchase (e.g. a 50% add-on). The first is the standard one. */
      options?: { bps: number; label: string }[];
    };

export interface FirmConsistencyPlan {
  /** Plan name as the firm uses it. */
  plan: string;
  /** Lower-case words that identify this plan in an account's plan name. */
  match: string[];
  evaluation: PublishedConsistency | null;
  funded: PublishedConsistency | null;
  note?: string;
  source: { label: string; url: string };
}

export interface FirmConsistency {
  firm: string;
  plans: FirmConsistencyPlan[];
  checkedOn: string;
}

const none = { kind: "none" } as const;
const pct = (p: number, basis: ConsistencyBasis = "period_profit"): PublishedConsistency => ({ kind: "limit", bps: p * 100, basis });

export const FIRM_CONSISTENCY: FirmConsistency[] = [
  {
    firm: "Apex Trader Funding",
    checkedOn: "2026-12-01",
    plans: [
      {
        plan: "Evaluation and Performance Account",
        match: ["eod", "intraday", "pa", "performance", "full", "static"],
        evaluation: none,
        funded: pct(50),
        note: "No consistency rule on the evaluation (it can be passed in one day). On Performance Accounts, no single day may be more than 50% of total profit when you request a payout.",
        source: { label: "Apex help center: 50% consistency requirement", url: "https://apextraderfunding.com/help-center/additional-helpful-items/50-consistency-requirement/" },
      },
    ],
  },
  {
    firm: "Topstep",
    checkedOn: "2026-12-01",
    plans: [
      {
        plan: "Trading Combine / Express Funded (Standard payouts)",
        match: ["combine", "standard", "xfa", "express"],
        evaluation: pct(55, "profit_target"),
        funded: none,
        note: "Combine: your best day must stay below 55% of the profit target; going over raises the target (e.g. a $2,200 best day on a $3,000 target makes it $4,000). Express Funded on the Standard payout path has no consistency target.",
        source: { label: "Topstep help center: Trading Combine parameters", url: "https://help.topstep.com/en/articles/8284197-trading-combine-parameters" },
      },
      {
        plan: "Express Funded, Consistency payout path",
        match: ["consistency"],
        evaluation: pct(55, "profit_target"),
        funded: pct(40),
        note: "The Consistency XFA payout path needs a 40% consistency target and at least 3 trading days.",
        source: { label: "Topstep: Express Funded Account rules", url: "https://topstep.com/express-funded-account-rules" },
      },
    ],
  },
  {
    firm: "Tradeify",
    checkedOn: "2026-12-01",
    plans: [
      {
        plan: "Select",
        match: ["select"],
        evaluation: { kind: "limit", bps: 4_000, basis: "period_profit", options: [{ bps: 3_000, label: "30%" }, { bps: 4_000, label: "40% (standard)" }, { bps: 5_000, label: "50%" }] },
        funded: none,
        note: "Select evaluation: choose 30%, 40% (standard) or 50% consistency at purchase; it's checked when you reach the profit target (e.g. 100K: $6,000 target, so a best day of up to $2,400 at 40%). 100K: $6,000 target, $3,000 trailing max drawdown (EOD), no daily loss limit, no activation fee, $169 reset, 8 minis / 80 micros. Select Flex and Select Daily funded accounts have no consistency rule.",
        source: { label: "Tradeify help center: Select evaluation accounts", url: "https://intercom.help/tradeify/en/articles/12853921-select-evaluation-accounts" },
      },
      {
        plan: "Growth",
        match: ["growth"],
        evaluation: none,
        funded: pct(35),
        note: "No consistency rule on the Growth evaluation; 35% on Growth funded accounts.",
        source: { label: "Tradeify help center: essential trading rules", url: "https://intercom.help/tradeify/en/articles/12268167-essential-trading-rules-overview" },
      },
      {
        plan: "Lightning (bought after Sep 12, 2025)",
        match: ["lightning"],
        evaluation: null,
        funded: { kind: "limit", bps: 2_000, basis: "period_profit", byPayout: [{ fromPayout: 1, bps: 2_000 }, { fromPayout: 2, bps: 2_500 }, { fromPayout: 3, bps: 3_000 }] },
        note: "No evaluation. 20% for the first payout, 25% for the second, 30% from the third.",
        source: { label: "Tradeify help center: essential trading rules", url: "https://intercom.help/tradeify/en/articles/12268167-essential-trading-rules-overview" },
      },
    ],
  },
  {
    firm: "My Funded Futures",
    checkedOn: "2026-12-01",
    plans: [
      {
        plan: "Rapid EOD",
        match: ["rapid eod", "rapid"],
        evaluation: pct(30),
        funded: none,
        note: "30% on the Rapid EOD evaluation (4 trading days minimum); none once sim funded.",
        source: { label: "MFFU help center: Rapid EOD 50K", url: "https://help.myfundedfutures.com/en/articles/16158363" },
      },
      {
        plan: "Rapid Intraday",
        match: ["rapid intraday", "intraday"],
        evaluation: pct(50),
        funded: none,
        source: { label: "MFFU help center: consistency rule", url: "https://help.myfundedfutures.com/en/articles/11994562" },
      },
      {
        plan: "Pro",
        match: ["pro"],
        evaluation: pct(50),
        funded: none,
        note: "50% on the Pro evaluation (2 days minimum). The Pro 50K One Day add-on has no consistency rule but a $4,000 target.",
        source: { label: "MFFU help center: Pro plan", url: "https://help.myfundedfutures.com/en/articles/11802674-pro-plan-sim-funded-and-live-accounts" },
      },
      {
        plan: "Builder",
        match: ["builder"],
        evaluation: none,
        funded: pct(50),
        note: "No consistency rule on the Builder evaluation. In sim funded, your largest day can be at most 50% of total cycle profit when you request a payout; it resets after each payout.",
        source: { label: "MFFU help center: Builder plan 50K", url: "https://help.myfundedfutures.com/en/articles/14290805-builder-plan-50k-a-comprehensive-guide" },
      },
    ],
  },
  {
    firm: "Take Profit Trader",
    checkedOn: "2026-12-01",
    plans: [
      {
        plan: "Test",
        match: ["test"],
        evaluation: pct(50),
        funded: none,
        note: "Test: highest day ÷ net P&L must be below 50% (5 trading days minimum). Going over doesn't fail the Test; the profit goal becomes net P&L × 2.",
        source: { label: "Take Profit Trader help: Be consistent", url: "https://takeprofittraderhelp.zendesk.com/hc/en-us/articles/15170316538013-Rule-5-Be-Consistent" },
      },
      {
        plan: "PRO",
        match: ["pro"],
        evaluation: pct(50),
        funded: none,
        note: "There is no consistency rule on PRO accounts.",
        source: { label: "Take Profit Trader help: PRO account rules", url: "https://takeprofittrader.crunch.help/pro-account/are-the-rules-the-same" },
      },
    ],
  },
  {
    firm: "Alpha Futures",
    checkedOn: "2026-12-01",
    plans: [
      {
        plan: "Zero",
        match: ["zero"],
        evaluation: none,
        funded: pct(40),
        note: "No consistency rule on Zero evaluations; 40% between performance-fee requests on Zero Qualified accounts.",
        source: { label: "Alpha Futures: consistency rule (2026)", url: "https://alpha-futures.com/posts/what-is-the-consistency-rule-2026" },
      },
      {
        plan: "Advanced",
        match: ["advanced"],
        evaluation: pct(50),
        funded: none,
        source: { label: "Alpha Futures: consistency rule (2026)", url: "https://alpha-futures.com/posts/what-is-the-consistency-rule-2026" },
      },
      {
        plan: "Premium",
        match: ["premium"],
        evaluation: pct(50),
        funded: none,
        source: { label: "Alpha Futures: consistency rule (2026)", url: "https://alpha-futures.com/posts/what-is-the-consistency-rule-2026" },
      },
      {
        plan: "Standard (older accounts)",
        match: ["standard"],
        evaluation: pct(50),
        funded: pct(40),
        source: { label: "Alpha Futures help center: Standard account overview", url: "https://help.alpha-futures.com/en/articles/11632512-standard-account-overview" },
      },
    ],
  },
  {
    firm: "FundedNext Futures",
    checkedOn: "2026-12-01",
    plans: [
      {
        plan: "Legacy",
        match: ["legacy"],
        evaluation: pct(40, "profit_target"),
        funded: none,
        note: "Challenge: no single day may exceed 40% of the profit target, or the target is recalculated. None once funded.",
        source: { label: "FundedNext Futures help: consistency rule", url: "https://helpfutures.fundednext.com/en/articles/17230245" },
      },
      {
        plan: "Flex",
        match: ["flex"],
        evaluation: pct(40, "profit_target"),
        funded: none,
        note: "Challenge: daily profit can't exceed 40% of the profit target (e.g. $1,000 on a $2,500 target), or the target is recalculated. None once funded.",
        source: { label: "FundedNext Futures help: Flex challenge", url: "https://helpfutures.fundednext.com/en/articles/14878851" },
      },
      {
        plan: "Rapid Pro",
        match: ["rapid pro"],
        evaluation: none,
        funded: pct(40),
        note: "No rule in the challenge. On the funded account, your highest day must be 40% or less of total profit before a withdrawal.",
        source: { label: "FundedNext Futures help: Rapid Pro", url: "https://helpfutures.fundednext.com/en/articles/15878075-is-there-any-consistency-rule-in-the-fundednext-futures-rapid-pro-challenge-and-fundednext-account" },
      },
      {
        plan: "Rapid Daily",
        match: ["rapid daily", "rapid"],
        evaluation: none,
        funded: none,
        source: { label: "FundedNext Futures help: consistency rule", url: "https://helpfutures.fundednext.com/en/articles/17230245" },
      },
      {
        plan: "Direct",
        match: ["direct"],
        evaluation: null,
        funded: pct(20),
        source: { label: "FundedNext Futures help: consistency rule", url: "https://helpfutures.fundednext.com/en/articles/17230245" },
      },
    ],
  },
  {
    firm: "Lucid Trading",
    checkedOn: "2026-12-01",
    plans: [
      {
        plan: "LucidFlex",
        match: ["flex"],
        evaluation: pct(40),
        funded: none,
        note: "40% to move from evaluation to funded (50% with the paid add-on). None once funded.",
        source: { label: "Lucid help center: LucidFlex consistency", url: "https://intercom.help/lucid-trading/en/articles/12945805-lucidflex-consistency-percentage" },
      },
      {
        plan: "LucidPro",
        match: ["pro"],
        evaluation: none,
        funded: pct(35),
        note: "Lucid's help center lists 35% for LucidPro payouts. Some review sites report 40% for newer accounts, so check your dashboard.",
        source: { label: "Lucid help center: consistency percentage", url: "https://intercom.help/lucid-trading/en/articles/11404703-consistency-percentage" },
      },
      {
        plan: "LucidDirect",
        match: ["direct"],
        evaluation: null,
        funded: pct(20),
        source: { label: "Lucid help center: consistency percentage", url: "https://intercom.help/lucid-trading/en/articles/11404703-consistency-percentage" },
      },
    ],
  },
  {
    firm: "Alpha Funded",
    checkedOn: "2026-12-01",
    plans: [
      {
        plan: "Futures Flex",
        match: ["futures flex", "one step flex", "flex"],
        evaluation: pct(50),
        funded: none,
        note: "Futures Flex 50K (Alpha Funded's futures site): $3,000 target, $1,500 daily loss limit, $2,500 max loss, 50% consistency, 90% split, 4 minis / 40 micros, $2,500 max withdrawal.",
        source: { label: "Alpha Funded help: Futures Flex", url: "https://faq.alphafunded.com/en/articles/15366088-futures-one-step-flex-program" },
      },
      {
        plan: "Futures Daily",
        match: ["futures daily", "one step daily", "daily"],
        evaluation: pct(50),
        funded: none,
        note: "Futures Daily 50K (Alpha Funded's futures site): 4 minis / 40 micros, $3,000 target, $1,500 max drawdown (EOD trailing, not intraday), $1,000 daily loss, 50% consistency.",
        source: { label: "Alpha Funded help: Futures Daily", url: "https://faq.alphafunded.com/en/articles/17446916-futures-one-step-daily-program" },
      },
      {
        plan: "Instant Flex",
        match: ["instant flex"],
        evaluation: null,
        funded: none,
        source: { label: "Alpha Funded help: Instant Flex", url: "https://faq.alphafunded.com/en/articles/17755959-futures-instant-flex" },
      },
      {
        plan: "Instant Zero",
        match: ["instant zero", "zero"],
        evaluation: null,
        funded: {
          kind: "limit",
          bps: 2_000,
          basis: "period_profit",
          byPayout: [{ fromPayout: 1, bps: 2_000 }, { fromPayout: 2, bps: 2_500 }, { fromPayout: 3, bps: 3_000 }, { fromPayout: 4, bps: 3_500 }, { fromPayout: 5, bps: 4_000 }],
        },
        note: "20% for the first payout, rising 5% per payout to 40% from the fifth. Resets after each payout.",
        source: { label: "Alpha Funded help: Instant Zero", url: "https://faq.alphafunded.com/en/articles/15366103-futures-instant-zero" },
      },
    ],
  },
  // Firms added on 2026-12-02 (see scripts/rule-templates/data.mjs, MORE_FIRMS).
  {
    firm: "Bulenox",
    checkedOn: "2026-12-02",
    plans: [
      {
        plan: "Master account",
        match: ["master", "option", "qualification"],
        evaluation: null,
        funded: pct(40),
        note: "Master account: your best profitable day can be at most 40% of total profit when you request a payout. Missing it blocks the payout; it doesn't fail the account. The Qualification page wasn't reachable, so the evaluation isn't on record.",
        source: { label: "Bulenox help: Master Account", url: "https://bulenox.com/help/master-account/" },
      },
    ],
  },
  {
    firm: "DayTraders.com",
    checkedOn: "2026-12-02",
    plans: [
      {
        plan: "EOD evaluation and Pro account",
        match: ["eod", "pro"],
        evaluation: pct(50),
        funded: pct(30),
        note: "Evaluation: 50%; if it isn't met you keep trading until it is. Pro account: 30%.",
        source: { label: "DayTraders help: EOD account rules", url: "https://intercom.help/daytraders/en/articles/14473672-eod-account-rules" },
      },
    ],
  },
  {
    firm: "Earn2Trade",
    checkedOn: "2026-12-02",
    plans: [
      {
        plan: "Trader Career Path",
        match: ["tcp", "career"],
        evaluation: pct(30),
        funded: null,
        note: "30% consistency rule on the evaluation. The page doesn't state one for the LiveSim account.",
        source: { label: "Earn2Trade: Trader Career Path", url: "https://earn2trade.com/trader-career-path" },
      },
      {
        plan: "Gauntlet Mini",
        match: ["gauntlet", "gau"],
        evaluation: pct(30),
        funded: none,
        note: "30% consistency rule on the evaluation; funded accounts have no consistency rule.",
        source: { label: "Earn2Trade: Gauntlet Mini", url: "https://earn2trade.com/gauntlet-mini" },
      },
    ],
  },
  {
    firm: "Funded Futures Family",
    checkedOn: "2026-12-02",
    plans: [
      {
        plan: "Classic",
        match: ["classic"],
        evaluation: pct(50, "profit_target"),
        funded: null,
        note: "Classic evaluation: no more than 50% of the profit target can come from a single day, and the rest must be earned on at least one other day.",
        source: { label: "Funded Futures Family help: how the evaluation works", url: "https://intercom.help/funded-futures-family/en/articles/11174773-how-the-evaluation-works" },
      },
      {
        plan: "Elite and Premiere",
        match: ["elite", "premiere"],
        evaluation: none,
        funded: null,
        note: "No consistency rule on Elite and Premiere evaluations.",
        source: { label: "Funded Futures Family help: how the evaluation works", url: "https://intercom.help/funded-futures-family/en/articles/11174773-how-the-evaluation-works" },
      },
    ],
  },
  {
    firm: "Phidias Propfirm",
    checkedOn: "2026-12-02",
    plans: [
      {
        plan: "Express to Live",
        match: ["express", "e2l", "static"],
        evaluation: none,
        funded: none,
        note: "Express to Live has no profit consistency rule.",
        source: { label: "Phidias Propfirm rules", url: "https://phidiaspropfirm.com/regles" },
      },
      {
        plan: "Fundamental and Premium",
        match: ["fundamental", "premium"],
        evaluation: none,
        funded: pct(30),
        note: "No consistency rule on the evaluation. On the funded CASH account, no single day may be more than 30% of profit.",
        source: { label: "Phidias Propfirm rules", url: "https://phidiaspropfirm.com/regles" },
      },
    ],
  },
  {
    firm: "Top One Futures",
    checkedOn: "2026-12-02",
    plans: [
      {
        plan: "Elite Challenge",
        match: ["elite", "challenge"],
        evaluation: none,
        funded: pct(25),
        note: "No consistency rule during the evaluation. Sim Funded: no single day may be more than 25% of total profit; it resets after a payout.",
        source: { label: "Top One Futures help: Elite Challenge", url: "https://intercom.help/top-one-futures/en/articles/11020730-overview-of-the-elite-challenge" },
      },
    ],
  },
  {
    firm: "TradeDay",
    checkedOn: "2026-12-02",
    plans: [
      {
        plan: "Quick Pay",
        match: ["quick"],
        evaluation: pct(30),
        funded: none,
        note: "Quick Pay evaluation: no single day above 30% of total profit. Funded Sim has no consistency requirement.",
        source: { label: "TradeDay help: What is Quick Pay?", url: "https://tradeday.freshdesk.com/en/support/solutions/articles/103000405228-what-is-quick-pay-" },
      },
      {
        plan: "Fast Pass",
        match: ["fast"],
        evaluation: pct(45),
        funded: pct(45),
        note: "Fast Pass: no single day above 45% of total profit on the evaluation, and of gross profit (profits + payouts) on Funded Sim accounts opened on or after Jul 26, 2026 (none before that).",
        source: { label: "TradeDay help: What is Fast Pass?", url: "https://tradeday.freshdesk.com/en/support/solutions/articles/103000405229-what-is-fast-pass-" },
      },
    ],
  },
];

const norm = (s: string) => s.trim().toLowerCase();

export function consistencyForFirm(firm: string): FirmConsistency | null {
  return FIRM_CONSISTENCY.find((f) => norm(f.firm) === norm(firm)) ?? null;
}

/** The firm's plan whose keywords best match the account's plan name (longest keyword wins). */
export function guessConsistencyPlan(firm: FirmConsistency, planName: string): FirmConsistencyPlan | null {
  const p = norm(planName);
  if (firm.plans.length === 1) return firm.plans[0]!;
  let best: { plan: FirmConsistencyPlan; len: number } | null = null;
  for (const plan of firm.plans) {
    for (const word of plan.match) {
      if (p.includes(word) && (!best || word.length > best.len)) best = { plan, len: word.length };
    }
  }
  return best?.plan ?? null;
}

/** The limit that applies at a stage, for the given payout number (1 = first payout). */
export function limitFor(rule: PublishedConsistency | null, payoutNumber: number): PublishedConsistency | null {
  if (!rule || rule.kind === "none" || !rule.byPayout) return rule;
  const tier = [...rule.byPayout].reverse().find((t) => payoutNumber >= t.fromPayout);
  return { ...rule, bps: tier?.bps ?? rule.bps };
}

/**
 * A funded account's published consistency rule in the engine's shape:
 * a rule set, "none" when the firm has no rule, or null when it isn't published.
 */
export function publishedFundedConsistency(
  firm: string,
  planName: string,
  payoutNumber = 1,
): { maxLargestDayBps: number; period: "since_last_payout"; qualifyingDayMinimum: number } | "none" | null {
  const f = consistencyForFirm(firm);
  const plan = f ? guessConsistencyPlan(f, planName) : null;
  const rule = plan ? limitFor(plan.funded, payoutNumber) : null;
  if (!rule) return null;
  if (rule.kind === "none") return "none";
  return { maxLargestDayBps: rule.bps, period: "since_last_payout", qualifyingDayMinimum: 0 };
}

/** One consistency setting a trader can pick for an account. */
export interface ConsistencyChoice {
  id: string;
  label: string;
  /** The firm's standard choice, picked by default. */
  isDefault?: boolean;
  value: { maxLargestDayBps: number; period: "since_last_payout" | "all_time"; qualifyingDayMinimum: number; basis?: ConsistencyBasis } | "none";
}

/**
 * The settings a firm publishes for a plan at a stage, ready to save on an account:
 * one entry for "no consistency rule", one per limit (several when the firm sells an
 * add-on), or null when the firm doesn't publish this stage.
 */
export function consistencyChoices(plan: FirmConsistencyPlan, stage: ConsistencyStage, payoutNumber = 1): ConsistencyChoice[] | null {
  const rule = limitFor(plan[stage], payoutNumber);
  if (!rule) return null;
  if (rule.kind === "none") return [{ id: "none", label: "No consistency rule", value: "none" }];
  const period = stage === "evaluation" ? "all_time" : "since_last_payout";
  const of = rule.basis === "profit_target" ? "of the profit target" : "of total profit";
  const opts = rule.options ?? [{ bps: rule.bps, label: `${rule.bps / 100}%` }];
  return opts.map((o) => ({
    id: `limit-${o.bps}`,
    isDefault: o.bps === rule.bps,
    label: `${o.label} ${of}`.replace(/\s+/g, " "),
    value: { maxLargestDayBps: o.bps, period, qualifyingDayMinimum: 0, ...(rule.basis === "profit_target" ? { basis: "profit_target" as const } : {}) },
  }));
}

/**
 * The consistency rule that applies to an account right now: the one saved on it,
 * otherwise the firm's published rule for its plan, otherwise unknown.
 */
export function effectiveConsistency(account: {
  firm: string;
  plan: string;
  type: "evaluation" | "sim_funded" | "live_funded";
  evaluationConsistency?: { maxLargestDayBps: number } | "none" | null;
  payoutRules: { consistency: { maxLargestDayBps: number } | "none" | null } | null;
  ledger: { payouts: readonly unknown[] };
}): { kind: "limit"; bps: number; from: "account" | "firm" } | { kind: "none"; from: "account" | "firm" } | { kind: "unknown" } {
  const stage: ConsistencyStage = account.type === "evaluation" ? "evaluation" : "funded";
  const saved = stage === "evaluation" ? account.evaluationConsistency ?? null : account.payoutRules?.consistency ?? null;
  if (saved === "none") return { kind: "none", from: "account" };
  if (saved) return { kind: "limit", bps: saved.maxLargestDayBps, from: "account" };
  const f = consistencyForFirm(account.firm);
  const plan = f ? guessConsistencyPlan(f, account.plan) : null;
  const rule = plan ? limitFor(plan[stage], account.ledger.payouts.length + 1) : null;
  if (!rule) return { kind: "unknown" };
  return rule.kind === "none" ? { kind: "none", from: "firm" } : { kind: "limit", bps: rule.bps, from: "firm" };
}
