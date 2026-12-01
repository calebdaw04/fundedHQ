import { z } from "zod";
import { EXPENSE_CATEGORIES, type ExpenseCategory } from "@/lib/demo/model";
import { isoDate } from "./account";

export const expenseInputSchema = z.object({
  date: isoDate,
  category: z.enum(EXPENSE_CATEGORIES as [ExpenseCategory, ...ExpenseCategory[]]),
  description: z.string().trim().max(200, "Use 200 characters or fewer."),
  amount: z.number().int("Must be a whole number of cents.").min(1, "Enter an amount above zero.").max(9e13),
  accountId: z.string().min(1).max(64).nullable(),
});

export type ExpenseInput = z.infer<typeof expenseInputSchema>;
