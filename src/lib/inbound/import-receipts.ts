import type { Cents, IsoDate } from "@/lib/engine";
import type { Expense, ExpenseCategory, ReceivedPayout } from "@/lib/demo/model";
import { parseFirmEmail } from "./parse";
import type { RawMessage } from "./mime";

/**
 * Past receipts from a Gmail export: each email is read in the browser and turned
 * into a row the trader can check before anything is saved. Only the firm, date,
 * amount, type and subject ever leave the browser.
 */

export interface ReceiptItem {
  kind: "fee" | "payout";
  firm: string;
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

export const receiptKey = (r: Pick<ReceiptItem, "kind" | "firm" | "category" | "amount" | "date">) => `${r.kind}|${r.firm}|${r.kind === "fee" ? r.category : ""}|${r.amount}|${r.date}`;

/** Keys of what's already recorded, so the same receipt is never added twice. */
export function existingKeys(expenses: readonly Expense[], receivedPayouts: readonly ReceivedPayout[], firmOfAccount: (id: string) => string | undefined): Set<string> {
  const keys = new Set<string>();
  for (const e of expenses) {
    const firm = e.accountId ? firmOfAccount(e.accountId) ?? e.firm : e.firm;
    if (firm) keys.add(receiptKey({ kind: "fee", firm, category: e.category, amount: e.amount, date: e.date }));
  }
  for (const p of receivedPayouts) keys.add(receiptKey({ kind: "payout", firm: p.firm, category: null, amount: p.amount, date: p.date }));
  return keys;
}

/**
 * Sorts emails into rows to add, already recorded, needing review and skipped.
 * Emails with no date, or dated after `today`, aren't added automatically.
 */
export function previewReceipts(messages: readonly RawMessage[], known: ReadonlySet<string>, today: IsoDate): ReceiptPreview {
  const seen = new Set(known);
  const rows: PreviewRow[] = [];
  let otherEmails = 0;
  messages.forEach((m, i) => {
    const p = parseFirmEmail(m);
    if (p.kind === "gmail_confirmation" || !p.firm) {
      otherEmails++;
      return;
    }
    const base = { id: `r${i}`, date: m.date ?? p.originalDate, firm: p.firm, subject: m.subject || "(no subject)", kind: p.kind, category: p.category, amount: p.amount, reason: p.reason, item: null };
    if (p.skipped) return rows.push({ ...base, status: "skipped" });
    if (!p.confident || p.amount === null || p.kind === "unknown" || (p.kind === "fee" && !p.category)) return rows.push({ ...base, status: "review" });
    if (!base.date || base.date > today) return rows.push({ ...base, status: "review", reason: "Couldn’t read the email’s date" });
    const item: ReceiptItem = { kind: p.kind, firm: p.firm, category: p.kind === "fee" ? p.category : null, amount: p.amount, date: base.date, subject: base.subject.slice(0, 200) };
    const key = receiptKey(item);
    if (seen.has(key)) return rows.push({ ...base, status: "duplicate", item });
    seen.add(key);
    rows.push({ ...base, status: "add", item });
  });
  rows.sort((a, b) => ((a.date ?? "") < (b.date ?? "") ? 1 : (a.date ?? "") > (b.date ?? "") ? -1 : 0));
  return { rows, otherEmails };
}
