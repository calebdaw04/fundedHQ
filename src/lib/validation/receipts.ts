import { z } from "zod";
import { EXPENSE_CATEGORIES, type ExpenseCategory } from "@/lib/demo/model";
import { FIRM_EMAIL_IDENTITIES, TOOL_VENDORS } from "@/lib/inbound/parse";
import { isoDate } from "./account";

const NAMES = [...FIRM_EMAIL_IDENTITIES.map((f) => f.firm), ...TOOL_VENDORS.map((v) => v.name)] as [string, ...string[]];
const VENDORS = new Set(TOOL_VENDORS.map((v) => v.name));

/** One fee or payout read from a past email in the browser. */
export const receiptItemSchema = z
  .object({
    kind: z.enum(["fee", "payout"]),
    firm: z.enum(NAMES),
    vendor: z.boolean().optional(),
    category: z.enum(EXPENSE_CATEGORIES as [ExpenseCategory, ...ExpenseCategory[]]).nullable(),
    amount: z.number().int().min(1).max(10_000_000_00),
    date: isoDate.refine((d) => d >= "2015-01-01", "That date is too far back."),
    subject: z.string().trim().max(200),
  })
  .refine((r) => (r.kind === "fee" ? r.category !== null : r.category === null), "A fee needs a category; a payout doesn’t.")
  .refine((r) => Boolean(r.vendor) === VENDORS.has(r.firm) && !(r.vendor && r.kind === "payout"), "That receipt isn’t valid.");

export const receiptImportSchema = z.array(receiptItemSchema).min(1, "Pick at least one receipt to add.").max(2000, "Add at most 2,000 at a time.");

export type ReceiptItemInput = z.infer<typeof receiptItemSchema>;
