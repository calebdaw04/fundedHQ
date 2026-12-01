import type { Metadata } from "next";
import { AccountsView } from "@/components/workspace/accounts";

export const metadata: Metadata = { title: "My Accounts" };

export default async function Page({ searchParams }: { searchParams: Promise<{ add?: string }> }) {
  // "Add account" links elsewhere open this page with ?add=1.
  const { add } = await searchParams;
  return <AccountsView initialAdd={add === "1"} />;
}
