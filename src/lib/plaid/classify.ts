import type { ExpenseCategory } from "@/lib/demo/model";
import { FIRM_EMAIL_IDENTITIES, PAYOUT_SERVICES, TOOL_VENDORS } from "@/lib/inbound/parse";

/**
 * Decides which bank transactions are prop firm fees, trading tool costs or payouts.
 * Pure and conservative: anything that doesn't clearly name a prop firm or trading tool
 * is dropped (never stored), and a firm charge whose purpose isn't clear is held for the
 * trader to categorise instead of guessed.
 */

export type BankTransaction = {
  id: string;
  /** Dollars as Plaid reports them: positive = money out of the account, negative = money in. */
  amount: number;
  /** YYYY-MM-DD */
  date: string;
  name: string;
  merchantName: string | null;
  pending: boolean;
  currency: string | null;
};

export type BankFinding =
  | { kind: "fee"; firm: string | null; vendor: string | null; category: ExpenseCategory | null; amountCents: number; date: string; description: string }
  | { kind: "payout"; firm: string | null; amountCents: number; date: string; description: string };

const TOOL_NAMES: Record<string, RegExp> = {
  TradingView: /\btrading ?view\b/i,
  NinjaTrader: /\bninja ?trader\b/i,
  Tradovate: /\btradovate\b/i,
  Rithmic: /\brithmic\b/i,
  TradeSyncer: /\btrade ?syncer\b/i,
};
const SERVICE_NAMES: Record<string, RegExp> = { Rise: /\brise\b|\briseworks\b/i, Wise: /\bwise\b/i, Aeropay: /\baero ?pay\b/i, Deel: /\bdeel\b/i, Plane: /\bplane\b/i };
const REVERSAL = /\b(refund(ed)?|reversal|reversed|chargeback|returned|credit adjustment)\b/i;

/** The firm a bank descriptor names, when exactly one is named. */
function firmIn(text: string): string | null {
  const hits = FIRM_EMAIL_IDENTITIES.filter((f) => f.names.test(text));
  return hits.length === 1 ? hits[0]!.firm : null;
}

function categoryFrom(text: string): ExpenseCategory | null {
  if (/\bactivation\b|\bxfa\b/i.test(text)) return "activation_fee";
  if (/\breset\b/i.test(text)) return "reset_fee";
  if (/\b(evaluation|eval|combine|challenge|assessment|gauntlet|qualification)\b/i.test(text)) return "evaluation_fee";
  if (/\b(monthly|subscription|renewal|recurring)\b/i.test(text)) return "monthly_account_fee";
  return null;
}

export function toCents(dollars: number): number {
  return Math.round(Math.abs(dollars) * 100);
}

/** What a single bank transaction is, or null when it has nothing to do with trading. */
export function classifyTransaction(tx: BankTransaction): BankFinding | null {
  if (tx.pending) return null; // counted once it posts
  if (tx.currency && tx.currency.toUpperCase() !== "USD") return null;
  const text = `${tx.merchantName ?? ""} ${tx.name}`.replace(/\s+/g, " ").trim();
  const cents = toCents(tx.amount);
  if (cents === 0) return null;
  const description = text.slice(0, 160);

  if (tx.amount > 0) {
    // Money out: a prop firm charge or a trading tool.
    const firm = firmIn(text);
    if (firm) return { kind: "fee", firm, vendor: null, category: categoryFrom(text), amountCents: cents, date: tx.date, description };
    const tool = TOOL_VENDORS.find((v) => TOOL_NAMES[v.name]?.test(text));
    if (tool) return { kind: "fee", firm: null, vendor: tool.name, category: tool.category, amountCents: cents, date: tx.date, description };
    return null;
  }

  // Money in: a payout, when the bank line names the firm or comes through a payout service.
  if (REVERSAL.test(text)) return null;
  const firm = firmIn(text);
  if (firm) return { kind: "payout", firm, amountCents: cents, date: tx.date, description };
  const viaService = PAYOUT_SERVICES.some((s) => SERVICE_NAMES[s.name]?.test(text));
  if (viaService) return { kind: "payout", firm: null, amountCents: cents, date: tx.date, description };
  return null;
}

/** Gap in days between two YYYY-MM-DD dates. */
export function daysApart(a: string, b: string): number {
  return Math.abs(Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000));
}

export type KnownRecord = { firm: string | null; vendor?: string | null; amountCents: number; date: string };

/**
 * Index of an already-recorded row (from an email or by hand) that is the same money as
 * this finding, or -1. A fee matches the same firm or tool, the same amount, within 4 days
 * (cards post a day or two after the receipt). A payout matches the same firm within
 * $2 and 4 days (payout services can take a small fee). Each record matches only once.
 */
export function matchKnown(finding: BankFinding, known: readonly KnownRecord[], used: ReadonlySet<number>): number {
  const tolerance = finding.kind === "payout" ? 200 : 0;
  return known.findIndex((k, i) => {
    if (used.has(i)) return false;
    if (daysApart(k.date, finding.date) > 4) return false;
    if (Math.abs(k.amountCents - finding.amountCents) > tolerance) return false;
    if (finding.kind === "fee") return finding.vendor ? k.vendor === finding.vendor : k.firm === finding.firm;
    return finding.firm === null ? true : k.firm === finding.firm;
  });
}
