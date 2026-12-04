export const site = {
  name: "FundedHQ",
  slogan: "Manage every account. Master every rule.",
  description:
    "Track funded and evaluation accounts across prop firms, monitor drawdowns, estimate payout eligibility and run your trading business from one dashboard.",
  url: process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
  supportEmail: "support@tryfundedhq.com",
};

export type IntegrationStatus = "not_available" | "planned" | "verified";

export interface FirmListing {
  name: string;
  /** Manual tracking works for any firm today. */
  manualTracking: true;
  /** Rule templates are planned and remain unverified until checked against official sources. */
  ruleTemplate: "planned_unverified";
  automaticIntegration: IntegrationStatus;
}

/**
 * Firms with planned rule templates. FundedHQ has no partnership with any of
 * them and no automatic integration is live yet.
 */
export const firms: FirmListing[] = [
  { name: "Apex Trader Funding", manualTracking: true, ruleTemplate: "planned_unverified", automaticIntegration: "not_available" },
  { name: "Tradeify", manualTracking: true, ruleTemplate: "planned_unverified", automaticIntegration: "not_available" },
  { name: "My Funded Futures", manualTracking: true, ruleTemplate: "planned_unverified", automaticIntegration: "not_available" },
  { name: "Take Profit Trader", manualTracking: true, ruleTemplate: "planned_unverified", automaticIntegration: "not_available" },
  { name: "Topstep", manualTracking: true, ruleTemplate: "planned_unverified", automaticIntegration: "not_available" },
  { name: "Alpha Futures", manualTracking: true, ruleTemplate: "planned_unverified", automaticIntegration: "not_available" },
  { name: "FundedNext Futures", manualTracking: true, ruleTemplate: "planned_unverified", automaticIntegration: "not_available" },
];

/** Firms offered in firm pickers and filters. Users can also type any other firm. */
export const FIRM_OPTIONS: string[] = [
  "Alpha Funded",
  "Alpha Futures",
  "Apex Trader Funding",
  "Bulenox",
  "DayTraders.com",
  "Earn2Trade",
  "Elite Trader Funding",
  "Funded Futures Family",
  "FundedNext Futures",
  "Lucid Trading",
  "My Funded Futures",
  "Phidias Propfirm",
  "Take Profit Trader",
  "Top One Futures",
  "Topstep",
  "TradeDay",
  "Tradeify",
];

import type { AccountType } from "@/lib/engine";

/**
 * Account types a firm offers, when it doesn't offer all three. Firms not listed
 * allow evaluation, simulated funded and live funded.
 */
export const FIRM_ACCOUNT_TYPES: Record<string, AccountType[]> = {
  "My Funded Futures": ["evaluation", "sim_funded"],
};

const ALL_TYPES: AccountType[] = ["evaluation", "sim_funded", "live_funded"];
export function accountTypesForFirm(firm: string): AccountType[] {
  return FIRM_ACCOUNT_TYPES[firm] ?? ALL_TYPES;
}

export interface FirmNote {
  text: string;
  /** Where the rule came from. */
  source: string;
  sourceUrl?: string;
  /** Date the note was last checked against the source (YYYY-MM-DD). */
  verifiedOn?: string;
  /** Pre-select "daily loss limit is a hard breach" for new accounts at this firm. */
  dailyLossHardBreach?: boolean;
}

/** Firm-specific notes shown when adding or reviewing accounts. */
export const FIRM_NOTES: Record<string, FirmNote> = {
  "Alpha Funded": {
    text:
      "Reaching the daily loss limit is a hard breach: the account is blown, not just locked for the day. On a $50K account with a $1,500 limit, a $1,500 loss blows it; a $1,480 loss does not. Applies to futures programs that have a daily loss limit (the Live program has none). Alpha Funded doesn’t say whether it is measured intraday, so FundedHQ checks logged end-of-day P&L.",
    source: "Alpha Funded help center, futures program rules",
    sourceUrl: "https://faq.alphafunded.com/en/articles/17755959-futures-instant-flex",
    verifiedOn: "2026-12-01",
    dailyLossHardBreach: true,
  },
};

export interface Plan {
  id: "free" | "pro" | "elite";
  name: string;
  priceMonthly: number;
  blurb: string;
  accountLimit: string;
  features: string[];
  /** Listed but not yet available — shown as "coming later", never as working. */
  upcoming?: string[];
  highlighted?: boolean;
}

/** Published pricing. Entitlements live in src/lib/billing/plans.ts; keep the two in step. */
export const plans: Plan[] = [
  {
    id: "free",
    name: "Free",
    priceMonthly: 0,
    blurb: "For traders with one or two accounts.",
    accountLimit: "Up to 2 accounts",
    features: ["Basic account dashboard", "Manual account updates", "Basic drawdown tracking"],
  },
  {
    id: "pro",
    name: "Pro",
    priceMonthly: 29.99,
    blurb: "For active traders running a stack of accounts.",
    accountLimit: "Up to 10 accounts",
    features: [
      "Advanced drawdown calculations",
      "Payout calculator",
      "Consistency tracker",
      "Trading calendar",
      "Expense tracking",
      "CSV import and export",
      "Notifications",
    ],
    highlighted: true,
  },
  {
    id: "elite",
    name: "Elite",
    priceMonthly: 59.99,
    blurb: "For traders managing accounts at scale.",
    accountLimit: "Unlimited accounts (fair-use limits apply)",
    features: ["Everything in Pro", "Bulk account management", "Advanced analytics", "Portfolio reporting"],
    upcoming: ["Verified platform integrations, when available"],
  },
];

export const faqs: { q: string; a: string }[] = [
  {
    q: "Does FundedHQ connect to my prop firm or trading platform automatically?",
    a: "Not yet. Today you add accounts manually or import CSV exports from your trading platform. Automatic connections will only be added where an official API, your authorization and the platform's terms allow it. We will never ask for your brokerage password.",
  },
  {
    q: "Are the payout and drawdown numbers official?",
    a: "No. FundedHQ calculates estimates from the rules and data you have on record. Your prop firm's own systems and official rules always decide pass, fail and payout outcomes.",
  },
  {
    q: "Where do the firm rules come from?",
    a: "Each rule version records its official source and the date it was last verified. Until a template has been checked against official documentation it is marked unverified, and you confirm or edit the values for your own accounts.",
  },
  {
    q: "Is FundedHQ affiliated with any prop firm?",
    a: "No. FundedHQ is independent and has no partnership with the firms listed. Firm names are used only to identify the accounts you track.",
  },
  {
    q: "Is my account balance my money?",
    a: "Usually not. Evaluation and simulated funded balances are notional. FundedHQ keeps them separate from the cash payouts you actually receive and the fees you actually pay.",
  },
  {
    q: "Can I cancel any time?",
    a: "Yes. Paid plans are monthly and can be cancelled from the billing portal. Your data can be exported or deleted at any time.",
  },
];
