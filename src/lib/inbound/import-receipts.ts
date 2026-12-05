import type { Cents, IsoDate } from "@/lib/engine";
import type { Expense, ExpenseCategory, ReceivedPayout } from "@/lib/demo/model";
import { parseFirmEmail, vendorOfDescription } from "./parse";
import type { RawMessage } from "./mime";

/**
 * Past receipts from a Gmail export: each email is read in the browser and turned
 * into a row the trader can check before anything is saved. Only the firm, date,
 * amount, type and subject ever leave the browser.
 */

export interface ReceiptItem {
  kind: "fee" | "payout";
  /** The prop firm, or the trading tool's name when `vendor` is true. */
  firm: string;
  /** True for a trading tool's receipt (TradingView…), which belongs to no prop firm. */
  vendor?: boolean;
  /** Set for fees. */
  category: ExpenseCategory | null;
  amount: Cents;
  date: IsoDate;
  subject: string;
}

export type PreviewStatus = "add" | "duplicate" | "review" | "skipped";

export interface PreviewRow {
  /** Stable within one preview. */
  id: string;
  status: PreviewStatus;
  date: IsoDate | null;
  firm: string | null;
  subject: string;
  kind: "fee" | "payout" | "unknown";
  category: ExpenseCategory | null;
  amount: Cents | null;
  /** Why it needs review or was skipped. */
  reason: string | null;
  /** Present when the row can be saved. */
  item: ReceiptItem | null;
}

export interface ReceiptPreview {
  rows: PreviewRow[];
  /** Emails that aren't from a prop firm or about one (personal mail in the export). */
  otherEmails: number;
}

/** A date moved by whole days (ISO dates, no time zone surprises). */
export const shiftDay = (date: string, days: number): IsoDate => new Date(Date.parse(`${date}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10) as IsoDate;
/**
 * One payout comes with several emails over a day or two ("wants to send you money",
 * "just paid you", "You got paid"), so the same firm and amount within this many days is one payout.
 */
export const PAYOUT_WINDOW_DAYS = 2;
/** The keys a payout of this firm and amount would have on any day within the window. */
export const nearPayoutKeys = (firm: string, amount: number, date: string): string[] =>
  Array.from({ length: PAYOUT_WINDOW_DAYS * 2 + 1 }, (_, i) => receiptKey({ kind: "payout", firm, category: null, amount, date: shiftDay(date, i - PAYOUT_WINDOW_DAYS) }));

export const receiptKey = (r: Pick<ReceiptItem, "kind" | "firm" | "category" | "amount" | "date">) => `${r.kind}|${r.firm}|${r.kind === "fee" ? r.category : ""}|${r.amount}|${r.date}`;

/**
 * How many of each receipt are already recorded. Counts, not a set: two real purchases on
 * the same day for the same amount are two receipts.
 */
export function existingKeys(expenses: readonly Expense[], receivedPayouts: readonly ReceivedPayout[], firmOfAccount: (id: string) => string | undefined): Map<string, number> {
  const keys = new Map<string, number>();
  const bump = (k: string) => keys.set(k, (keys.get(k) ?? 0) + 1);
  for (const e of expenses) {
    const firm = (e.accountId ? firmOfAccount(e.accountId) ?? e.firm : e.firm) ?? vendorOfDescription(e.description);
    if (firm) bump(receiptKey({ kind: "fee", firm, category: e.category, amount: e.amount, date: e.date }));
  }
  for (const p of receivedPayouts) bump(receiptKey({ kind: "payout", firm: p.firm, category: null, amount: p.amount, date: p.date }));
  return keys;
}

/**
 * Sorts emails into rows to add, already recorded, needing review and skipped.
 * Emails with no date, or dated after `today`, aren't added automatically.
 */
export function previewReceipts(messages: readonly RawMessage[], known: ReadonlyMap<string, number>, today: IsoDate): ReceiptPreview {
  const left = new Map(known);
  const seenMessages = new Set<string>();
  const addedPayouts = new Set<string>();
  const rows: PreviewRow[] = [];
  let otherEmails = 0;
  messages.forEach((m, i) => {
    const p = parseFirmEmail(m);
    const name = p.kind === "gmail_confirmation" ? null : p.firm ?? p.vendor;
    if (p.kind === "gmail_confirmation" || !name) {
      otherEmails++;
      return;
    }
    const base = { id: `r${i}`, date: m.date ?? p.originalDate, firm: name, subject: m.subject || "(no subject)", kind: p.kind, category: p.category, amount: p.amount, reason: p.reason, item: null };
    if (p.skipped) return rows.push({ ...base, status: "skipped" });
    if (!p.confident || p.amount === null || p.kind === "unknown" || (p.kind === "fee" && !p.category)) return rows.push({ ...base, status: "review" });
    if (!base.date || base.date > today) return rows.push({ ...base, status: "review", reason: "Couldn’t read the email’s date" });
    const item: ReceiptItem = { kind: p.kind, firm: name, ...(p.firm ? {} : { vendor: true }), category: p.kind === "fee" ? p.category : null, amount: p.amount, date: base.date, subject: base.subject.slice(0, 200) };
    const key = receiptKey(item);
    // The same email twice counts once; an already-recorded receipt isn't added again.
    if (m.messageId && seenMessages.has(m.messageId)) return rows.push({ ...base, status: "duplicate", item });
    if (m.messageId) seenMessages.add(m.messageId);
    if (item.kind === "payout") {
      // A payout is one payment however many emails announced it, so no counting: any near match is the same payout.
      if (nearPayoutKeys(item.firm, item.amount, item.date).some((k) => (known.get(k) ?? 0) > 0 || addedPayouts.has(k))) return rows.push({ ...base, status: "duplicate", item });
      addedPayouts.add(key);
      return rows.push({ ...base, status: "add", item });
    }
    const n = left.get(key) ?? 0;
    if (n > 0) {
      left.set(key, n - 1);
      return rows.push({ ...base, status: "duplicate", item });
    }
    rows.push({ ...base, status: "add", item });
  });
  rows.sort((a, b) => ((a.date ?? "") < (b.date ?? "") ? 1 : (a.date ?? "") > (b.date ?? "") ? -1 : 0));
  return { rows, otherEmails };
}
