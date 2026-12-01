import type { Metadata } from "next";
import { ExpensesView } from "@/components/workspace/expenses";

export const metadata: Metadata = { title: "Expenses" };

export default function Page() {
  return <ExpensesView />;
}
