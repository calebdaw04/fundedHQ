import type { Metadata } from "next";
import { PayoutsView } from "@/components/workspace/payouts";

export const metadata: Metadata = { title: "Payout Center" };

export default function Page() {
  return <PayoutsView />;
}
