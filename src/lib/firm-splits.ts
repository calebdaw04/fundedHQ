import type { SplitSchedule } from "@/lib/engine";

/**
 * Published profit splits by firm and plan, checked 2026-12-01.
 *
 * "official" = taken from the firm's own help center or site.
 * "third_party" = reported by a review/comparison site because the firm's own
 * page wasn't reachable; confirm in the firm's dashboard before relying on it.
 *
 * Firms change splits often. Every account stores its own split, so updating
 * this file only affects new accounts.
 */
export interface SplitPlan {
  /** Plan or account type as the firm names it. */
  plan: string;
  schedule: SplitSchedule;
  note?: string;
}

export interface FirmSplits {
  firm: string;
  plans: SplitPlan[];
  /** Index into plans used when nothing else is chosen. */
  defaultPlan: number;
  source: { label: string; url: string; kind: "official" | "third_party" };
  /** Extra sources for individual plans. */
  moreSources?: { label: string; url: string; kind: "official" | "third_party" }[];
  checkedOn: string;
  caveat?: string;
}

const flat = (bps: number): SplitSchedule => ({ kind: "flat", bps });
const firstThen = (firstDollars: number, thenBps: number): SplitSchedule => ({
  kind: "first_amount_then",
  firstAmount: firstDollars * 100,
  firstBps: 10_000,
  thenBps,
});

export const FIRM_SPLITS: FirmSplits[] = [
  {
    firm: "Alpha Funded",
    plans: [
      { plan: "Futures Flex / Futures Daily / Instant Flex / Instant Zero", schedule: flat(9_000) },
      { plan: "Futures Live program", schedule: flat(8_000) },
    ],
    defaultPlan: 0,
    source: { label: "Alpha Funded help center — futures programs", url: "https://faq.alphafunded.com/en/articles/17755959-futures-instant-flex", kind: "official" },
    moreSources: [{ label: "Alpha Funded Live program", url: "https://faq.alphafunded.com/en/articles/18358833-futures-live-program", kind: "official" }],
    checkedOn: "2026-12-01",
  },
  {
    firm: "Alpha Futures",
    plans: [
      {
        plan: "Standard",
        schedule: { kind: "by_payout_number", tiers: [{ fromPayout: 1, bps: 7_000 }, { fromPayout: 3, bps: 8_000 }, { fromPayout: 5, bps: 9_000 }] },
      },
      { plan: "Advanced", schedule: flat(9_000) },
      { plan: "Zero", schedule: flat(9_000) },
    ],
    defaultPlan: 1,
    source: { label: "Alpha Futures payout policy", url: "https://help.alpha-futures.com/en/articles/9492051-payout-policy", kind: "official" },
    moreSources: [{ label: "Advanced and Zero splits (Myfxbook)", url: "https://www.myfxbook.com/prop-firms/alphafutures", kind: "third_party" }],
    checkedOn: "2026-12-01",
    caveat: "Some reports say Standard moved to 90% from the first payout. Check your dashboard.",
  },
  {
    firm: "Apex Trader Funding",
    plans: [
      { plan: "Performance account bought on or after Mar 1, 2026", schedule: flat(10_000) },
      { plan: "Performance account bought before Mar 1, 2026", schedule: firstThen(25_000, 9_000) },
    ],
    defaultPlan: 0,
    source: { label: "Apex profit sharing (DamnPropFirms, Jul 2026)", url: "https://damnpropfirms.com/?p=15466", kind: "third_party" },
    checkedOn: "2026-12-01",
    caveat: "Apex's own page wasn't checked; review sites disagree on whether newer accounts get 100% on all payouts.",
  },
  {
    firm: "FundedNext Futures",
    plans: [
      { plan: "Flex", schedule: flat(9_500) },
      { plan: "Rapid", schedule: flat(9_000) },
      { plan: "Direct", schedule: flat(9_000) },
      { plan: "Legacy", schedule: flat(8_000) },
    ],
    defaultPlan: 1,
    source: { label: "FundedNext Futures payouts (QuantVPS, checked Oct 2026)", url: "https://www.quantvps.com/prop-firms/fundednext-futures/payouts", kind: "third_party" },
    checkedOn: "2026-12-01",
  },
  {
    firm: "Lucid Trading",
    plans: [
      { plan: "Funded accounts bought on or after Nov 28, 2025", schedule: flat(9_000) },
      { plan: "Funded accounts bought or reset before Nov 28, 2025", schedule: firstThen(10_000, 9_000) },
      { plan: "LucidLive", schedule: flat(8_000) },
    ],
    defaultPlan: 0,
    source: { label: "Lucid Trading payout policy", url: "https://support.lucidtrading.com/en/articles/12890092", kind: "official" },
    moreSources: [{ label: "LucidLive account payouts", url: "https://intercom.help/lucid-trading/en/articles/11404698-lucidlive-account-payouts", kind: "official" }],
    checkedOn: "2026-12-01",
  },
  {
    firm: "My Funded Futures",
    plans: [
      { plan: "Rapid", schedule: flat(9_000) },
      { plan: "Core / Pro / Builder", schedule: flat(8_000) },
    ],
    defaultPlan: 1,
    source: { label: "MFFU payouts (QuantVPS, checked Oct 31, 2026)", url: "https://www.quantvps.com/prop-firms/my-funded-futures/payouts", kind: "third_party" },
    checkedOn: "2026-12-01",
  },
  {
    firm: "Take Profit Trader",
    plans: [
      { plan: "PRO", schedule: flat(8_000) },
      { plan: "PRO+", schedule: flat(9_000) },
    ],
    defaultPlan: 0,
    source: { label: "Take Profit Trader payouts (QuantVPS)", url: "https://www.quantvps.com/prop-firms/take-profit-trader/payouts", kind: "third_party" },
    moreSources: [{ label: "PRO+ split (TradersPost)", url: "https://blog.traderspost.io/article/take-profit-trader-review", kind: "third_party" }],
    checkedOn: "2026-12-01",
  },
  {
    firm: "Topstep",
    plans: [
      { plan: "Express Funded, joined on or after Jan 12, 2026", schedule: flat(9_000) },
      { plan: "Express Funded, joined before Jan 12, 2026", schedule: firstThen(10_000, 9_000) },
    ],
    defaultPlan: 0,
    source: { label: "Topstep help center", url: "https://intercom.help/topstep-llc/en/articles/8284233", kind: "official" },
    checkedOn: "2026-12-01",
  },
  {
    firm: "Tradeify",
    plans: [
      { plan: "Sim funded", schedule: flat(9_000) },
      { plan: "Live funded", schedule: flat(8_000), note: "90% applies to starting-balance payouts after 20 qualifying days." },
    ],
    defaultPlan: 0,
    source: { label: "Tradeify help center", url: "https://intercom.help/tradeify/en/articles/10468258-welcome-to-tradeify", kind: "official" },
    moreSources: [{ label: "Tradeify live funded payout policy", url: "https://intercom.help/tradeify-test/en/articles/11809346-live-funded-payout-policy", kind: "official" }],
    checkedOn: "2026-12-01",
  },
];

export function splitsForFirm(firm: string): FirmSplits | null {
  return FIRM_SPLITS.find((f) => f.firm === firm) ?? null;
}
